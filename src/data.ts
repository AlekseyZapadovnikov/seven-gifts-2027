import config from '../config.json'
import spheres from '../spheres.json'

export { spheres, config }
export type Sphere = typeof spheres[number]
export const artwork = (name: string) => import.meta.env.BASE_URL + 'art/' + name + '.webp'
export const symbol = (name: string) => import.meta.env.BASE_URL + 'symbols/' + name + '.svg'
export const deadline = new Intl.DateTimeFormat('ru-RU', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: config.zone
}).format(new Date(config.delivery)).replace(/ г\.$/, ' года')
