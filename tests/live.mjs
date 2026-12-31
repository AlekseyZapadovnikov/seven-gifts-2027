import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const config = JSON.parse(readFileSync('config.json'))
const spheres = JSON.parse(readFileSync('spheres.json'))
const base = process.env.VITE_SITE_URL || config.site
const browser = await chromium.launch()
try {
  for (const sphere of [null, ...spheres]) {
    const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true})
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('response', r => { if (!r.ok() && r.status() !== 304) errors.push(r.status() + ' ' + r.url()) })
    page.on('requestfailed', r => errors.push(r.url()))
    const url = sphere ? new URL('#/' + sphere.id, base).href : base
    const response = await page.goto(url)
    assert.equal(response.status(), 200)
    await page.waitForSelector(sphere ? '.touch' : '.home')
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map(image => image.decode()))
    })
    if (sphere) {
      const images = await page.locator('.glass > img').evaluateAll(imgs => imgs.map(el => el.src))
      assert.deepEqual(images, [new URL('art/' + sphere.id + '.webp', base).href])
      await page.reload()
      await page.locator('.touch').tap()
      await page.locator('.reading').waitFor()
      assert.equal(await page.locator('.reading h1').innerText(), sphere.name)
    }
    assert.deepEqual(errors, [])
    console.log(url, 'OK')
    await page.close()
  }
} finally {
  await browser.close()
}
