import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const json = file => JSON.parse(readFileSync(file, 'utf8'))
const { delivery, zone, mail, limit } = json('config.json')
const spheres = json('spheres.json').map(({ id, name, task, prediction, ink }) => ({ id, name, task, prediction, ink }))
const manifest = json('backend/appsscript.json')
manifest.timeZone = zone
mkdirSync('output/apps-script', { recursive: true })
writeFileSync('output/apps-script/appsscript.json', JSON.stringify(manifest, null, 2))
writeFileSync('output/apps-script/Code.gs',
  'const SETTINGS = ' + JSON.stringify({ delivery, zone, mail, limit, spheres }, null, 2) + '\n\n' +
  readFileSync('backend/Code.gs', 'utf8'))
