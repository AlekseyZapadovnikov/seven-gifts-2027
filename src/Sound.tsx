import { useRef, useState, useEffect, useImperativeHandle, type Ref } from 'react'
import { config } from './data'

function music() {
  const ctx = new AudioContext()
  const master = ctx.createGain()
  master.gain.value = config.sound.volume
  master.connect(ctx.destination)
  const wind = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
  const samples = wind.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const noise = (at: number, length: number, cutoff: number, volume: number) => {
    const tone = ctx.createBufferSource()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    tone.buffer = wind
    filter.frequency.value = cutoff
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume, at + length * .15)
    gain.gain.linearRampToValueAtTime(0, at + length)
    tone.connect(filter).connect(gain).connect(master)
    tone.start(at)
    tone.stop(at + length)
  }
  function bell(at: number, hz: number, length: number, volume: number) {
    for (const harmonic of [1, 2.01, 3.94]) {
      const note = ctx.createOscillator()
      const gain = ctx.createGain()
      note.frequency.value = hz * harmonic
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(volume / (harmonic * harmonic), at + .055)
      gain.gain.exponentialRampToValueAtTime(.0001, at + length)
      note.connect(gain).connect(master)
      note.start(at)
      note.stop(at + length)
    }
  }
  const melody = [294, 440, 587, 659, 392, 330, 494, 587, 370, 440, 659, 587, 330, 392, 494, 440]
  let index = 0, beat = ctx.currentTime
  const interval = window.setInterval(() => {
    if (ctx.state !== 'running' || ctx.currentTime < beat) return
    const now = ctx.currentTime
    if (index % 4 === 0) {
      noise(now, 3.9, 490, .12)
      bell(now, melody[index] / 2, 5, .15)
    }
    bell(now, melody[index], 3.6, .13)
    index = (index + 1) % melody.length
    beat = now + 60 / config.sound.tempo
  }, 100)
  return {
    ctx,
    stop() { clearInterval(interval); void ctx.close() },
    play(stage: string) {
      const now = ctx.currentTime
      if (stage === 'reveal') [587, 740, 880, 1174, 1480].forEach((hz, i) => bell(now + i * .15, hz, 3, .28))
      if (stage === 'open') noise(now + .6, .88, 2450, .28)
      if (stage === 'seal') {
        noise(now + .6, 1.14, 2200, .22)
        noise(now + 2.7, .18, 320, .8)
        bell(now + 2.7, 147, .25, .6)
        bell(now + 3.6, 880, 2.1, .32)
      }
    }
  }
}

export type Sound = {play: (stage: string) => void}

export function Sound({ref}: {ref: Ref<Sound>}) {
  const [enabled, setEnabled] = useState(false)
  const track = useRef<ReturnType<typeof music> | null>(null)
  useImperativeHandle(ref, () => ({play: stage => { if (enabled) track.current?.play(stage) }}), [enabled])
  useEffect(() => {
    const visibility = () => {
      if (!track.current || !enabled) return
      if (document.hidden) void track.current.ctx.suspend()
      else void track.current.ctx.resume()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [enabled])
  useEffect(() => () => track.current?.stop(), [])
  const toggle = () => {
    if (enabled) {
      track.current?.stop()
      track.current = null
      setEnabled(false)
    } else {
      if (!window.AudioContext) return
      track.current = music()
      void track.current.ctx.resume()
      setEnabled(true)
    }
  }
  return <button className="sound" onClick={toggle} aria-pressed={enabled}
    aria-label={enabled ? 'Выключить звук' : 'Включить звук'}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9H7L12 5V19L7 15H3Z"/>
      <path d={enabled ? 'M15 9Q18 12 15 15M18 6Q24 12 18 18' : 'M16 10L21 15M21 10L16 15'}/>
    </svg>
  </button>
}
