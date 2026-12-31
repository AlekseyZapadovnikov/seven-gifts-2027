const COLUMNS = ['id', 'created_at', 'name', 'email', 'sphere_id', 'sphere_name',
  'letter', 'delivery_date', 'status', 'sent_at', 'error_message', 'digest']

function locked_(work) {
  const lock = LockService.getScriptLock()
  lock.waitLock(12000)
  try {
    return work()
  } finally {
    try { SpreadsheetApp.flush() } finally { lock.releaseLock() }
  }
}

function props_() {
  return PropertiesService.getScriptProperties()
}

function owner_() {
  const user = Session.getActiveUser().getEmail()
  if (!user || user !== Session.getEffectiveUser().getEmail()) throw Error('Только для владельца')
  return user
}

function setup() {
  owner_()
  locked_(() => {
    const props = props_()
    let book
    if (props.getProperty('SHEET_ID')) {
      book = SpreadsheetApp.openById(props.getProperty('SHEET_ID'))
    } else {
      book = SpreadsheetApp.create('Семь даров Козы — письма 2027')
      book.setSpreadsheetTimeZone(SETTINGS.zone)
      const sheet = book.getSheets()[0].setName('Письма')
      sheet.appendRow(COLUMNS)
      sheet.setFrozenRows(1)
      sheet.getRange(1, 1, 1, COLUMNS.length).setBackground('#10182e').setFontColor('#f3deae')
      sheet.setColumnWidth(7, 420)
      sheet.setColumnWidth(4, 240)
      sheet.setColumnWidth(2, 170)
      sheet.setColumnWidth(8, 170)
      sheet.setColumnWidth(10, 170)
      sheet.getRange('B:B').setNumberFormat('dd.MM.yyyy HH:mm:ss')
      sheet.getRange('H:H').setNumberFormat('dd.MM.yyyy HH:mm:ss')
      sheet.getRange('J:J').setNumberFormat('dd.MM.yyyy HH:mm:ss')
      sheet.getRange('C:G').setNumberFormat('@')
      SpreadsheetApp.flush()
      props.setProperty('SHEET_ID', book.getId())
    }
    console.log(book.getUrl())
  })
  installTrigger()
}

function installTrigger() {
  owner_()
  locked_(() => {
    const old = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'deliverDue')
    ScriptApp.newTrigger('deliverDue').timeBased().inTimezone(SETTINGS.zone)
      .everyDays(1).atHour(18).nearMinute(15).create()
    old.forEach(t => ScriptApp.deleteTrigger(t))
  })
}

function sheet_() {
  const sheet = SpreadsheetApp.openById(props_().getProperty('SHEET_ID')).getSheetByName('Письма')
  if (sheet.getRange(1, 1, 1, COLUMNS.length).getValues()[0].join() !== COLUMNS.join()) {
    throw Error('Проверьте заголовки таблицы')
  }
  return sheet
}

function validEmail_(address) {
  return typeof address === 'string' && address.length <= 254 &&
    address.indexOf('@') <= 64 && !address.includes('..') &&
    /^[a-z0-9_+%-](?:[a-z0-9_+%.-]*[a-z0-9_+%-])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(address)
}

function validate_(entry) {
  if (!entry || typeof entry !== 'object' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(entry.id) ||
      typeof entry.name !== 'string' || entry.name.length > 80 ||
      !validEmail_(entry.email) || typeof entry.letter !== 'string' ||
      !entry.letter.trim() || entry.letter.length > SETTINGS.limit ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(entry.letter + entry.name) ||
      entry.website !== '') return null
  return SETTINGS.spheres.find(s => s.id === entry.sphere) || null
}

function fingerprint_(entry) {
  const fields = [entry.id, entry.sphere, entry.email, entry.name, entry.letter]
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, JSON.stringify(fields), Utilities.Charset.UTF_8))
}

function save_(entry, sphere) {
  const sheet = sheet_()
  const digest = fingerprint_(entry)
  const count = sheet.getLastRow() - 1
  const rows = count ? sheet.getRange(2, 1, count, COLUMNS.length).getValues() : []
  const previous = rows.find(row => row[0] === entry.id)
  if (previous) return previous[11] === digest ? 'saved' : 'conflict'
  const now = new Date()
  if (now >= new Date(SETTINGS.delivery)) return 'closed'
  if (count >= 250 || rows.filter(row => now - row[1] < 60000).length >= 12 ||
      rows.filter(row => String(row[3]).toLowerCase() === entry.email.toLowerCase()).length >= 5) {
    return 'limit'
  }
  // The leading apostrophe forces a literal even for formulas and leading apostrophes.
  const literal = text => text ? "'" + text : ''
  const range = sheet.getRange(count + 2, 1, 1, COLUMNS.length)
  range.setValues([[entry.id, now, literal(entry.name), literal(entry.email), sphere.id,
    sphere.name, literal(entry.letter), new Date(SETTINGS.delivery), 'pending', '', '', digest]])
  SpreadsheetApp.flush()
  const stored = range.getValues()[0]
  if (stored[2] !== entry.name || stored[3] !== entry.email || stored[6] !== entry.letter ||
      stored[11] !== digest || range.getFormulas()[0].some(Boolean)) {
    range.clearContent()
    throw Error('Ошибка проверки записи')
  }
  return 'saved'
}

function doPost(e) {
  let result = { ok: false, code: 'invalid' }
  try {
    if (e && e.postData && e.contentLength > 0 && e.contentLength <= 64000 &&
        /^text\/plain(?:;|$)/i.test(e.postData.type)) {
      let entry
      try { entry = JSON.parse(e.postData.contents) } catch (_) { entry = null }
      const sphere = validate_(entry)
      if (sphere) {
        const code = locked_(() => save_(entry, sphere))
        result = code === 'saved' ? { ok: true, id: entry.id } : { ok: false, code }
      }
    }
  } catch (_) {
    result = { ok: false, code: 'retry' }
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON)
}

function html_(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/\r\n?|\n/g, '<br>')
}

function message_(email, sphere, letter, photo) {
  const intro = SETTINGS.mail.intro.replace('{sphere}', sphere.name.toLowerCase())
  const prediction = sphere.prediction.join('\n\n')
  const end = SETTINGS.mail.end
  const body = [intro, sphere.name, prediction, 'Задание от Козы', sphere.task,
    'Твоё письмо', letter, end].join('\n\n')
  const image = photo ? '<img src="cid:friends" alt="Наш новогодний вечер" style="width:100%;height:auto;margin:20px auto">' : ''
  const htmlBody = '<div style="background:#10182e;padding:22px 10px;color:#f5ecdd;font:18px/1.48 Georgia,serif">' +
    '<div style="margin:auto;max-width:580px;padding:12px 18px;border:1px solid #d8b875">' +
    '<div style="color:#f3deae;text-align:center;letter-spacing:4px">✧ 2027 ✧</div>' +
    '<p>' + html_(intro) + '</p>' + image +
    '<h2 style="color:#f3deae;text-align:center">' + html_(sphere.name) + '</h2>' +
    '<p>' + html_(prediction) + '</p><h3 style="color:#f3deae">Задание от Козы</h3>' +
    '<p>' + html_(sphere.task) + '</p>' +
    '<div style="background:#f5ecdd;color:#302217;padding:16px;overflow-wrap:anywhere">' +
    '<h3 style="color:' + sphere.ink + '">Твоё письмо</h3>' +
    '<div style="white-space:pre-wrap;word-break:break-word">' + html_(letter) + '</div></div>' +
    '<p style="color:#f3deae">' + html_(end) + '</p></div></div>'
  const mail = { to: email, subject: SETTINGS.mail.subject, body, htmlBody, name: 'Семь даров Козы' }
  if (photo) mail.inlineImages = { friends: photo }
  return mail
}

function photo_() {
  const id = props_().getProperty('PHOTO_ID')
  if (!id) return null
  try {
    const file = DriveApp.getFileById(id)
    if (file.getSize() <= 4000000 && /^image\/(png|jpeg)$/.test(file.getMimeType())) return file.getBlob()
  } catch (_) { console.warn('Фото недоступно') }
  return null
}

function sendTest() {
  const address = props_().getProperty('TEST_EMAIL')
  if (!address || address !== owner_()) throw Error('Укажите адрес владельца в TEST_EMAIL')
  const test = message_(address, SETTINGS.spheres[0], 'Привет, я из прошлого...\n\nПроверка письма ✨', photo_())
  test.subject = '[Тест] ' + test.subject
  MailApp.sendEmail(test)
}

function deliverDue() {
  const due = new Date(SETTINGS.delivery)
  if (new Date() < due) return
  const sheet = sheet_()
  const photo = photo_()
  const last = sheet.getLastRow()
  for (let i = 2; i <= last; i++) {
    const mail = locked_(() => {
      const row = sheet.getRange(i, 1, 1, COLUMNS.length).getValues()[0]
      if (row[8] !== 'pending' || !(row[7] instanceof Date) || row[7] > new Date()) return null
      const entry = { id: row[0], name: row[2], email: row[3], sphere: row[4], letter: row[6], website: '' }
      const sphere = validate_(entry)
      if (!sphere || fingerprint_(entry) !== row[11]) {
        sheet.getRange(i, 9, 1, 3).setValues([['error', '', 'Проверьте данные в строке']])
        return null
      }
      if (MailApp.getRemainingDailyQuota() < 1) {
        sheet.getRange(i, 11).setValue('Лимит почты. Повтор при следующем запуске')
        return null
      }
      const mail = message_(entry.email, sphere, entry.letter, photo)
      // Reserve before sending. An interrupted attempt needs owner review, not an automatic resend.
      sheet.getRange(i, 9, 1, 3).setValues([['sending', '', 'Проверьте отправленные перед повтором']])
      return mail
    })
    if (!mail) continue
    let status
    try {
      MailApp.sendEmail(mail)
      status = ['sent', new Date(), '']
    } catch (_) {
      status = ['error', '', 'Проверьте отправленные перед повтором']
    }
    locked_(() => {
      if (sheet.getRange(i, 9).getValue() === 'sending') sheet.getRange(i, 9, 1, 3).setValues([status])
    })
  }
}
