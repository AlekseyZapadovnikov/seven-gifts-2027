import { artwork, symbol, type Sphere } from './data'

export function Envelope({stage, sphere}: {stage: 'open' | 'seal', sphere: Sphere}) {
  return <div className="post" role="status" aria-label={stage === 'open' ? 'Конверт раскрывается' : 'Письмо запечатывается'}>
    <div className="envelope" aria-hidden="true">
      <div className="back" />
      <div className="flap" />
      <div className="sheet">
        <img src={symbol(sphere.symbol)} alt="" />
        <span>Письмо себе</span>
        <div className="lines" />
      </div>
      <div className="pocket" />
      <div className="wax"><img src={artwork('seal')} alt="" /></div>
      <div className="dust">{Array.from({ length: 44 }, (_, i) =>
        <i key={i} style={{transform: 'rotate(' + i * 137.5 + 'deg)', animationDelay: i * 13 + 'ms'}} />)}</div>
    </div>
  </div>
}
