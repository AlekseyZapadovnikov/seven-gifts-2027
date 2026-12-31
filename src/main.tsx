import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { artwork, config, deadline, spheres, symbol, type Sphere } from './data'
import { Particles } from './Particles'
import { Sound } from './Sound'
import { Letter } from './Letter'
import { Envelope } from './Envelope'
import '@fontsource/cormorant-garamond/cyrillic-600.css'
import '@fontsource/cormorant-garamond/latin-600.css'
import '@fontsource/eb-garamond/cyrillic-400.css'
import '@fontsource/eb-garamond/latin-400.css'
import '@fontsource/eb-garamond/cyrillic-400-italic.css'
import '@fontsource/manrope/cyrillic-500.css'
import '@fontsource/manrope/latin-500.css'
import './style.css'

type Stage = 'welcome' | 'reveal' | 'prediction' | 'open' | 'intro' | 'write' | 'seal' | 'done'

function Header() {
  return <header>
    <div className="crest" aria-hidden="true"><img src={symbol('goat')} alt="" /></div>
    <h1>{config.title}</h1>
    <div className="year">{config.year}</div>
  </header>
}

function Home() {
  return <main className="home">
    <Header />
    <div className="constellation" aria-label="Семь волшебных сфер">
      <svg viewBox="0 0 360 300" aria-hidden="true">
        <path d="M104 63L256 63L306 153L256 243L104 243L54 153Z" />
        <path d="M104 63L256 243M256 63L104 243M54 153H306" />
        <ellipse cx="180" cy="153" rx="125" ry="115" />
      </svg>
      {spheres.map(s => <img key={s.id} src={artwork(s.id)} alt={s.name}
        style={{'--color': s.color} as CSSProperties} />)}
    </div>
    <p>{config.legend}</p>
    <div className="flourish" aria-hidden="true">✦</div>
  </main>
}

function Orb({ sphere, stage, reveal }: {sphere: Sphere, stage: Stage, reveal: () => void}) {
  const [failed, setFailed] = useState(false)
  const interactive = stage === 'welcome' || stage === 'reveal'
  const art = <span className="glass">
    {failed ? <span className="fallback"><img src={symbol(sphere.symbol)} alt="" /></span> :
      <img src={artwork(sphere.id)} alt="" fetchPriority="high" onError={() => setFailed(true)} />}
    <span className="reflection" />
    {stage === 'reveal' && <img className="sigil" src={symbol(sphere.symbol)} alt="" />}
    <Particles sphere={sphere} stage={stage} />
  </span>
  return <div className="orb">
    {interactive ? <button className="touch" disabled={stage === 'reveal'} onClick={reveal}
      aria-label={config.touch}>{art}</button> : art}
  </div>
}

function Story({ sphere }: {sphere: Sphere}) {
  const [stage, setStage] = useState<Stage>('welcome')
  const heading = useRef<HTMLHeadingElement>(null)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const durations = config.animation
  const sound = useRef<Sound>(null)
  useEffect(() => {
    const next = {reveal: 'prediction', open: 'intro', seal: 'done'} as const
    window.scrollTo(0, 0)
    heading.current?.focus({preventScroll:true})
    if (stage === 'reveal' || stage === 'open' || stage === 'seal') {
      sound.current?.play(stage)
      const timer = window.setTimeout(() => setStage(next[stage]), reduced ? 80 : durations[stage])
      return () => clearTimeout(timer)
    }
  }, [stage, durations, reduced])
  const theme = {
    '--color': sphere.color, '--light': sphere.light, '--ink': sphere.ink,
    '--reveal': durations.reveal + 'ms', '--open': durations.open + 'ms', '--seal': durations.seal + 'ms'
  } as CSSProperties
  const first = stage === 'welcome' || stage === 'reveal'
  return <main style={theme} className={stage}>
    <Sound ref={sound} />
    {(first || stage === 'prediction') && <>
      {first && <Header />}
      <Orb sphere={sphere} stage={stage} reveal={() => setStage('reveal')} />
      {first ? <div className="invitation">
        <p>{config.invitation}</p>
        <div className="hint"><span aria-hidden="true">✦</span>{config.touch}</div>
      </div> : <article className="reading">
        <h1 ref={heading} tabIndex={-1}>{sphere.name}</h1>
        <div className="flourish" aria-hidden="true">✦</div>
        {sphere.prediction.map(text => <p key={text}>{text}</p>)}
        <section>
          <h2>Задание от Козы</h2>
          <p>{sphere.task}</p>
        </section>
        <button className="action" onClick={() => setStage('open')}>{config.gift}</button>
      </article>}
    </>}
    {(stage === 'open' || stage === 'seal') && <Envelope stage={stage} sphere={sphere} />}
    {stage === 'intro' && <article className="paper introduction">
      <h1 ref={heading} tabIndex={-1}>{config.intro[0]}</h1>
      {config.intro.slice(1).map(text => <p key={text}>{text}</p>)}
      <button className="action" onClick={() => setStage('write')}>Написать письмо</button>
    </article>}
    {stage === 'write' && <Letter sphere={sphere} heading={heading} saved={() => setStage('seal')} />}
    {stage === 'done' && <article className="farewell">
      <img src={artwork('seal')} width="108" height="108" alt="" />
      <h1 ref={heading} tabIndex={-1}>Письмо запечатано.</h1>
      <p>Оно вернётся к тебе<br />{deadline}.</p>
      <div className="flourish" aria-hidden="true">✦</div>
      <p>А пока иди и проживи этот год так, чтобы тебе было что рассказать.</p>
      <h2>С Новым годом!</h2>
    </article>}
  </main>
}

function App() {
  const [hash, setHash] = useState(location.hash)
  const sphere = spheres.find(s => hash === '#/' + s.id)
  useEffect(() => {
    const change = () => setHash(location.hash)
    const pause = () => document.documentElement.classList.toggle('paused', document.hidden)
    window.addEventListener('hashchange', change)
    document.addEventListener('visibilitychange', pause)
    return () => {
      window.removeEventListener('hashchange', change)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [])
  useEffect(() => {
    document.title = (sphere ? sphere.name + ' · ' : '') + config.title + ' — ' + config.year
  }, [sphere])
  return <>
    <picture className="forest">
      <source media="(min-aspect-ratio: 4/5)" srcSet={artwork('valley')} />
      <img src={artwork('forest')} alt="" fetchPriority="high" />
    </picture>
    <Particles />
    {sphere ? <Story key={sphere.id} sphere={sphere} /> : <Home />}
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
