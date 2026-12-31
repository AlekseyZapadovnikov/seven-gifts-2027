import { useEffect, useRef } from 'react'
import { config, type Sphere } from './data'

type Props = { sphere?: Sphere, stage?: string }

export function Particles({ sphere, stage }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    if (!ctx || reduced.matches) return
    const weak = navigator.hardwareConcurrency <= 4
    const count = sphere ? (weak ? 25 : 55) : (weak ? 42 : 90)
    const dots = Array.from({length: count}, () => ({
      x: Math.random(), y: Math.random(), seed: Math.random() * 6.28, speed: .5 + Math.random()
    }))
    let frame = 0, width = 0, height = 0, time = 0, last = 0
    const size = () => {
      width = canvas.clientWidth
      height = canvas.clientHeight
      const ratio = Math.min(devicePixelRatio, weak ? 1 : 1.6)
      canvas.width = width * ratio
      canvas.height = height * ratio
      ctx.scale(ratio, ratio)
    }
    const observer = new ResizeObserver(size)
    observer.observe(canvas)
    size()

    function draw(now: number) {
      frame = requestAnimationFrame(draw)
      if (now - last < (weak ? 32 : 16)) return
      time += Math.min(60, now - last) / 1000
      last = now
      ctx!.clearRect(0, 0, width, height)
      for (const dot of dots) {
        const {x, y, speed, seed} = dot
        const t = time * speed + seed
        let cx = x * width, cy = ((y + time * .024 * speed) % 1) * height
        let radius = speed, opacity = .25 + .22 * speed
        let trail = 0
        if (sphere) {
          const opening = stage === 'reveal' ? Math.min(time * 1000 / config.animation.reveal, 1) : 0
          let r = .19 + y * .3
          let angle = seed + .2 * t
          switch (sphere.id) {
            case 'wealth': angle += .17 * time; r += .025 * Math.sin(t); break
            case 'love': r *= 1 + .075 * Math.sin(time * 2); break
            case 'luck': angle += .7 * Math.sin(t * 1.7); r += .08 * Math.cos(t); break
            case 'adventure': angle += time * .44; trail = 7; break
            case 'wisdom': angle = seed + time * .17; break
            case 'strength': angle = seed; r = .1 + ((y + time * .13) % 1) * .4; trail = 3; break
            case 'harmony': r += .035 * Math.sin(t * .6); angle = seed + .07 * t; break
          }
          r += opening * .17
          angle += 16 * opening * opening
          cx = width * (.5 + r * Math.cos(angle))
          cy = height * (.5 + r * Math.sin(angle))
          radius *= .85 + opening
          opacity = .6 + .4 * Math.cos(t * 3)
          ctx!.fillStyle = x < .55 ? sphere.light : '#fff9e0'
          ctx!.shadowColor = sphere.color
          ctx!.shadowBlur = 6
        } else {
          cx += Math.sin(t * .4) * 10
          ctx!.fillStyle = '#fff'
        }
        ctx!.globalAlpha = opacity
        ctx!.beginPath()
        ctx!.arc(cx, cy, radius, 0, 6.283)
        ctx!.fill()
        if (trail) ctx!.fillRect(cx, cy, trail, .8)
        if (sphere && x > .88) {
          ctx!.fillRect(cx - 4, cy - .4, 8, .8)
          ctx!.fillRect(cx - .4, cy - 4, .8, 8)
        }
      }
    }
    const visibility = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden && !reduced.matches) frame = requestAnimationFrame(draw)
      else if (reduced.matches) ctx.clearRect(0, 0, width, height)
    }
    visibility()
    document.addEventListener('visibilitychange', visibility)
    reduced.addEventListener('change', visibility)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      reduced.removeEventListener('change', visibility)
    }
  }, [sphere, stage])
  return <canvas className={sphere ? 'sparks' : 'snow'} aria-hidden="true" ref={ref} />
}
