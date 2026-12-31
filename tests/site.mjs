import { chromium, webkit } from 'playwright'
import { preview } from 'vite'
import { readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const config = JSON.parse(readFileSync('config.json'))
const spheres = JSON.parse(readFileSync('spheres.json'))
const sizes = [[320,568],[360,800],[375,812],[390,844],[393,852],[430,932]]
const dir = 'output/screenshots'
mkdirSync(dir, {recursive:true})
const server = await preview({preview:{host:'127.0.0.1',port:4173,strictPort:true}})
const base = 'http://127.0.0.1:4173' + new URL(config.site).pathname

async function pageFor(browser, width, height, reducedMotion = 'reduce') {
  const page = await browser.newPage({viewport:{width,height}, isMobile:width < 500,
    hasTouch:width < 500, reducedMotion, locale:'ru-RU', timezoneId:config.zone})
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => {if (!r.ok() && r.status() !== 304) errors.push(r.url())})
  const requests = []
  let mode = 'ok'
  await page.route('https://script.google.com/**', async route => {
    const data = route.request().postDataJSON()
    requests.push(data)
    if (mode === 'fail') return route.abort('failed')
    if (mode === 'slow') await new Promise(resolve=>setTimeout(resolve,300))
    await route.fulfill({json:{ok:true,id:mode === 'mismatch' ? 'unknown' : data.id},
      headers:{'Access-Control-Allow-Origin':'*'}})
  })
  async function check(name, fullPage = true) {
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map(img=>img.decode()))
    })
    const size = await page.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth,document.body.scrollHeight])
    assert.equal(size[0], size[1], name+' horizontal overflow '+size)
    assert.deepEqual(errors, [])
    if (name) await page.screenshot({path:dir+'/'+name+'.png',fullPage})
    return size
  }
  return {page, check, requests, mode(value) { mode = value }}
}

async function start(page, sphere) {
  await page.goto(base+'#/'+sphere.id)
  await page.waitForSelector('.touch')
  await page.evaluate(()=>document.fonts.ready)
  const assets = await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name))
  assert.equal(assets.filter(url => spheres.some(s => url.endsWith('/'+s.id+'.webp'))).length, 1)
  assert.equal(await page.locator('.sound').getAttribute('aria-pressed'),'false')
}

async function toForm(page) {
  await page.locator('.touch').tap()
  await page.locator('.reading .action').tap()
  await page.locator('.introduction .action').tap()
  await page.locator('textarea').waitFor()
}

async function allSpheres(browser, engine) {
  for (const [i,sphere] of spheres.entries()) {
    const [width,height] = sizes[i%6]
    const {page, check, requests} = await pageFor(browser,width,height)
    await start(page,sphere)
    const prefix = engine + '-' + sphere.id
    assert.ok((await check(prefix+'-welcome'))[2] <= height, prefix+' too tall')
    await page.locator('.touch').tap()
    await page.waitForSelector('.reading')
    assert.equal(await page.locator('.reading h1').innerText(), sphere.name)
    assert.deepEqual(await page.locator('.reading > p').allTextContents(), sphere.prediction)
    assert.equal(await page.locator('.reading section p').innerText(), sphere.task)
    await check(prefix+'-prediction')
    await page.locator('.reading .action').tap()
    await page.waitForSelector('.introduction')
    assert.equal(await page.locator('.introduction h1').innerText(), config.intro[0])
    if (i===0) await check(prefix+'-intro')
    await page.locator('.introduction .action').tap()
    await page.locator('summary').tap()
    assert.deepEqual(await page.locator('.letter li').allTextContents(),[sphere.question,...config.prompts])
    await check(i===0 ? prefix+'-prompts' : '')
    await page.locator('summary').tap()
    if (i===0) await check(prefix+'-form')
    await page.fill('input[type=email]', 'test@example.org')
    await page.fill('textarea', 'Привет из прошлого! 🎄\n\nЖелаю тебе счастья.')
    await page.locator('.letter .action').tap()
    await page.waitForSelector('.farewell')
    assert.equal(requests.length, 1)
    assert.equal(requests[0].sphere,sphere.id)
    assert.equal(requests[0].letter, 'Привет из прошлого! 🎄\n\nЖелаю тебе счастья.')
    assert.equal(await page.evaluate(()=>localStorage.length), 0)
    await check(i===0 ? prefix+'-done' : '')
    console.log(engine, sphere.id, width, height, 'OK')
    await page.close()
  }
}

async function formChecks(browser, engine) {
  const { page, check, requests, mode } = await pageFor(browser, 320, 568)
  await start(page,spheres[0])
  await toForm(page)
  const submit = page.locator('.letter .action')
  const email = page.locator('input[type=email]')
  const field = page.locator('textarea')
  await submit.tap()
  await page.waitForSelector('.error')
  await email.fill('не-почта')
  await submit.tap()
  assert.match(await page.locator('.error').innerText(),/почту/)
  await email.fill('test@example.org')
  await submit.tap()
  assert.match(await page.locator('.error').innerText(),/слов/)
  assert.equal(requests.length, 0)
  const text = 'Привет, я из прошлого... ✨\n\n'.padEnd(config.limit, 'я')
  await field.fill(text)
  await page.setViewportSize({width:320,height:340})
  await field.evaluate(el => el.setSelectionRange(el.value.length,el.value.length))
  assert.ok(await field.evaluate(el=>el.offsetHeight>1200 && el.scrollHeight<=el.clientHeight+1))
  await page.setViewportSize({width:390,height:340})
  await page.waitForTimeout(100)
  assert.ok(await field.evaluate(el=>el.scrollHeight<=el.clientHeight+1))
  assert.ok((await check('',false))[2] > 1200)
  await page.setViewportSize({width:320,height:568})
  await page.reload()
  await toForm(page)
  assert.equal(await field.inputValue(), text)
  await page.locator('.draft button').first().tap()
  await page.getByText('Да, удалить').tap()
  assert.equal(await field.inputValue(),'')
  assert.equal(await page.evaluate(()=>localStorage.length),0)
  await email.fill('test@example.org')
  await field.fill('Проверка\n\n✨')
  mode('fail')
  await submit.tap()
  await page.waitForSelector('.error')
  assert.equal(await field.inputValue(),'Проверка\n\n✨')
  await check(engine+'-failed')
  await page.reload()
  await toForm(page)
  mode('mismatch')
  await submit.tap()
  await page.waitForSelector('.error')
  assert.equal(await page.locator('.farewell').count(),0)
  mode('slow')
  await submit.evaluate(el=>{el.click();el.click()})
  await page.waitForSelector('.farewell')
  assert.equal(requests.length,3)
  assert.equal(new Set(requests.map(r=>r.id)).size,1)
  assert.equal(await page.evaluate(()=>localStorage.length),0)
  console.log(engine,'Валидация, черновик, длинный текст, ошибка, повтор и двойное нажатие OK')
  await page.close()
}

async function animation(browser, engine) {
  const {page, check} = await pageFor(browser,390,844,'no-preference')
  const shot = async (stage, delay) => {
    await page.waitForTimeout(delay)
    await check(engine+'-motion-'+stage)
  }
  await start(page,spheres[3])
  await page.locator('.sound').tap()
  assert.equal(await page.locator('.sound').getAttribute('aria-pressed'),'true')
  await page.locator('.touch').tap()
  await shot('reveal',1350)
  await page.locator('.reading .action').tap()
  await shot('closed',450)
  await shot('open',1050)
  await page.locator('.introduction .action').tap()
  await page.fill('input[type=email]','test@example.org')
  await page.fill('textarea','Проверка ✨')
  await page.locator('.letter .action').tap()
  await page.waitForSelector('.seal')
  await shot('fold',650)
  await shot('stamp',2200)
  await shot('fly',900)
  await page.waitForSelector('.farewell')
  await shot('done',1200)
  await page.locator('.sound').tap()
  assert.equal(await page.locator('.sound').getAttribute('aria-pressed'),'false')
  console.log(engine,'Анимации и звуковая кнопка OK')
  await page.close()
}

try {
  for (const engine of ['chromium','webkit']) {
    const browser = engine === 'chromium' ? await chromium.launch() :
      await webkit.launch({executablePath:process.env.WEBKIT_BIN})
    try {
      const {page, check} = await pageFor(browser,390,844)
      await page.goto(base)
      await page.waitForSelector('.home')
      await check(engine+'-home')
      await page.setViewportSize({width:1440,height:900})
      await check(engine+'-desktop')
      await page.close()
      await allSpheres(browser,engine)
      await formChecks(browser,engine)
      await animation(browser,engine)
    } finally { await browser.close() }
  }
} finally { server.httpServer.close() }
