import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { runInNewContext } from 'node:vm'

const src = readFileSync('output/apps-script/Code.gs', 'utf8')
const config = JSON.parse(readFileSync('config.json'))
const spheres = JSON.parse(readFileSync('spheres.json'))
const entry = { id: randomUUID(), name: '', email: 'test@example.org', sphere: 'love',
  letter: '=1+1\nПривет, я из прошлого... ✨\n\n<em>Текст</em> & "ёлка"', website: '' }

function setup() {
  const values = []
  const formulas = []
  const mails = []
  const properties = new Map([['SHEET_ID', 'test']])
  let now = Date.parse(config.delivery) - 1
  let locked = false
  let quota = 10
  let reject = false
  const sheet = {
    getLastRow: () => values.length,
    getRange(row, column, height = 1, width = 1) {
      return {
        getValues: () => values.slice(row-1, row-1+height).map(r => r.slice(column-1, column-1+width)),
        getValue: () => values[row-1][column-1],
        getFormulas: () => [formulas[row-1]],
        setValues([data]) {
          assert.ok(locked)
          values[row-1] ??= []
          formulas[row-1] ??= []
          data.forEach((v, i) => {
            formulas[row-1][column-1+i] = typeof v === 'string' && v.startsWith('=') ? v : ''
            values[row-1][column-1+i] = typeof v === 'string' ? v.replace(/^'/, '') : v
          })
        },
        setValue(v) { this.setValues([[v]]) }
      }
    }
  }
  const api = runInNewContext(src + '\n;({doPost, sendTest, deliverDue, COLUMNS})', {
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])) } },
    SpreadsheetApp: {openById: () => ({getSheetByName: () => sheet}), flush() {}},
    LockService: {getScriptLock: () => ({
      waitLock() { assert.equal(locked, false); locked = true },
      releaseLock() { locked = false }
    })},
    PropertiesService: {getScriptProperties: () => ({getProperty: k => properties.get(k)})},
    Utilities: {DigestAlgorithm:{}, Charset:{}, computeDigest: (_, text) => createHash('sha256').update(text).digest(),
      base64EncodeWebSafe: data => data.toString('base64url')},
    ContentService: {MimeType:{}, createTextOutput: text => ({setMimeType: () => JSON.parse(text)})},
    MailApp: { getRemainingDailyQuota: () => quota, sendEmail: mail => {
      if (reject) throw Error('failed')
      mails.push(mail)
    }},
    Session: {getActiveUser: () => ({getEmail: () => 'owner@example.org'}),
      getEffectiveUser: () => ({getEmail: () => 'owner@example.org'})}
  })
  values.push(api.COLUMNS)
  const post = (item, type = 'text/plain') => {
    const contents = JSON.stringify(item)
    return api.doPost({contentLength:Buffer.byteLength(contents), postData:{contents, type}})
  }
  return {api, post, values, mails, properties, due() { now++ }, quota(n) { quota = n }, reject(v) { reject = v }}
}

test('Валидация, ограничение размера, закрытый приём после срока', () => {
  const {post, values, due} = setup()
  for (const change of [{id: 'foo'}, {sphere:'other'}, {email:'x@x'}, {name:'a'.repeat(81)}, {letter:' '},
    {website:'robot'}, {letter:'я'.repeat(config.limit+1)}, {letter:'\u0000'}, {letter:'a', other:'b'.repeat(64000)}]) {
    assert.equal(post({...entry, ...change}).code, 'invalid')
  }
  assert.equal(post(entry, 'application/json').code, 'invalid')
  assert.equal(values.length, 1)
  assert.ok(post({...entry, letter:'я'.repeat(config.limit)}).ok)
  due()
  assert.equal(post({...entry,id:randomUUID()}).code, 'closed')
})

test('Одна запись на повтор, проверка содержимого и защита от формул', () => {
  const {post, values} = setup()
  const item = {...entry, name:'=1+1'}
  assert.equal(post(item).id, entry.id)
  assert.ok(post(item).ok)
  assert.equal(post({...item, letter:'другое'}).code, 'conflict')
  assert.equal(values.length, 2)
  assert.equal(values[1][2], '=1+1')
  assert.equal(values[1][6], entry.letter)
  assert.equal(values[1][8], 'pending')
})

test('Дата, доставка каждому отдельно, экранирование и отсутствие повтора', () => {
  const {post, api, values, mails, due} = setup()
  for (const [i, s] of spheres.entries()) assert.ok(post({...entry,sphere:s.id, id:randomUUID(),email:i+'@example.org'}).ok)
  api.deliverDue()
  assert.equal(mails.length, 0)
  due()
  api.deliverDue()
  api.deliverDue()
  assert.equal(mails.length, 7)
  for (const [i, mail] of mails.entries()) {
    assert.equal(mail.to,i+'@example.org')
    assert.ok(mail.body.includes(entry.letter))
    assert.ok(mail.htmlBody.includes('&lt;em&gt;Текст&lt;/em&gt; &amp; &quot;ёлка&quot;'))
    assert.ok(mail.htmlBody.includes('<br><br>'))
    assert.ok(mail.body.includes(spheres[i].task))
    assert.ok(mail.body.includes(spheres[i].prediction.join('\n\n')))
    assert.equal(values[i+1][8],'sent')
    assert.ok(values[i+1][9])
  }
})

test('Квота, ошибка, ручной повтор, изоляция теста', () => {
  const {post, api, values, mails, properties, due, quota, reject} = setup()
  assert.ok(post(entry).ok)
  assert.throws(api.sendTest)
  properties.set('TEST_EMAIL',entry.email)
  assert.throws(api.sendTest)
  properties.set('TEST_EMAIL','owner@example.org')
  api.sendTest()
  assert.equal(mails[0].to,'owner@example.org')
  assert.equal(values[1][8],'pending')
  due()
  quota(0)
  api.deliverDue()
  assert.equal(values[1][8],'pending')
  quota(1)
  reject(true)
  api.deliverDue()
  assert.equal(values[1][8],'error')
  reject(false)
  api.deliverDue()
  assert.equal(mails.length,1)
  values[1][8] = 'pending'
  api.deliverDue()
  assert.equal(mails.length,2)
  assert.equal(values[1][8],'sent')
})
