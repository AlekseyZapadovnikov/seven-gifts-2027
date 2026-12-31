import { useState, useLayoutEffect, useRef, type FormEvent, type RefObject } from 'react'
import { config, deadline, symbol, type Sphere } from './data'

const initial = { name: '', email: '', letter: '', id: '' }
const endpoint = import.meta.env.VITE_BACKEND_URL || config.backend
const messages: Record<string, string> = {
  closed: 'Срок приёма писем истёк.',
  invalid: 'Проверь адрес почты и текст письма.',
  conflict: 'Это письмо уже сохранено в другой версии. Проверь запись у ведущего.',
  limit: 'Слишком много писем. Подожди минуту и попробуй снова.',
  retry: 'Не удалось подтвердить сохранение. Попробуй ещё раз.'
}

function restore(key: string) {
  try {
    const draft = JSON.parse(localStorage.getItem(key) || 'null')
    if (draft && Object.keys(initial).every(k => typeof draft[k] === 'string')) return draft as typeof initial
  } catch { /* Storage may be disabled in the camera browser. */ }
  return initial
}

function save(key: string, value: typeof initial) {
  try {
    if (value.name || value.email || value.letter) localStorage.setItem(key, JSON.stringify(value))
    else localStorage.removeItem(key)
    return true
  } catch { return false }
}

export function Letter({sphere, heading, saved}: {
  sphere: Sphere, heading: RefObject<HTMLHeadingElement | null>, saved: () => void
}) {
  const key = 'letter-2027-' + sphere.id
  const [draft, setDraft] = useState(() => restore(key))
  const [restored, setRestored] = useState(draft !== initial)
  const [storage, setStorage] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const sending = useRef(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const email = useRef<HTMLInputElement>(null)
  const active = useRef<AbortController | null>(null)
  const hasDraft = !!(draft.email || draft.name || draft.letter)

  useLayoutEffect(() => {
    const field = input.current!
    const resize = () => {
      const scroll = window.scrollY
      field.style.height = 'auto'
      field.style.height = field.scrollHeight + 2 + 'px'
      if (scroll !== window.scrollY) window.scrollTo(0, scroll)
    }
    let width = field.clientWidth
    let frame = 0
    const observer = new ResizeObserver(() => {
      if (width === field.clientWidth) return
      width = field.clientWidth
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(resize)
    })
    observer.observe(field)
    resize()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [draft.letter])
  useLayoutEffect(() => () => active.current?.abort(), [])

  function update(value: typeof initial) {
    setDraft(value)
    setRestored(false)
    setConfirm(false)
    setStorage(save(key, value))
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current) return
    const address = draft.email.trim()
    if (!address || !email.current?.validity.valid || address.includes('..') ||
        address.indexOf('@') > 64 || !/^[a-z0-9_+%-](?:[a-z0-9_+%.-]*[a-z0-9_+%-])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(address)) {
      setError('Укажи свою почту, например name@example.com.')
      email.current?.focus()
      return
    }
    if (!draft.letter.trim() || draft.letter.length > config.limit) {
      setError('Напиши хотя бы несколько слов. Максимум ' + config.limit + ' знаков.')
      input.current?.focus()
      return
    }
    if (!endpoint) {
      setError('Приём писем пока не настроен. Обратись к ведущему.')
      return
    }
    sending.current = true
    setBusy(true)
    const entry = {...draft, email: address, id: draft.id || crypto.randomUUID()}
    update(entry)
    const controller = new AbortController()
    active.current = controller
    const timeout = setTimeout(() => controller.abort(), 30000)
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'omit', redirect: 'follow',
        headers: {'Content-Type': 'text/plain;charset=UTF-8'},
        body: JSON.stringify({...entry, sphere: sphere.id, website: new FormData(event.currentTarget).get('website')}),
        signal: controller.signal
      })
      const result = await response.json()
      if (response.ok && result.ok === true && result.id === entry.id) {
        save(key, initial)
        saved()
      } else setError(messages[result.code] || messages.retry)
    } catch { setError(messages.retry) }
    finally {
      clearTimeout(timeout)
      sending.current = false
      setBusy(false)
    }
  }

  return <form className="paper letter" onSubmit={submit} noValidate>
    <img className="mark" src={symbol(sphere.symbol)} alt="" />
    <h1 ref={heading} tabIndex={-1}>Письмо себе</h1>
    <time>{new Intl.DateTimeFormat('ru-RU', {dateStyle:'long', timeZone: config.zone}).format(new Date())}</time>
    <details>
      <summary>Не знаешь, о чём написать?</summary>
      <ul>{[sphere.question, ...config.prompts].map(q => <li key={q}>{q}</li>)}</ul>
    </details>
    <fieldset disabled={busy}>
      <label>Имя <span>по желанию</span>
        <input autoComplete="given-name" maxLength={80} value={draft.name}
          onChange={e => update({...draft, name:e.target.value, id:''})} />
      </label>
      <label>Электронная почта
        <input type="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          required maxLength={254} ref={email} value={draft.email}
          onChange={e => update({...draft, email:e.target.value, id:''})} />
      </label>
      <input className="trap" aria-hidden="true" tabIndex={-1} autoComplete="off" name="website" />
      <label>Твоё письмо
        <textarea required ref={input} placeholder="Привет, я из прошлого..." maxLength={config.limit}
          value={draft.letter} onChange={e => update({...draft, letter:e.target.value, id:''})} />
      </label>
      <div className="draft">
        <span>{draft.letter.length} / {config.limit}</span>
        {hasDraft && <button type="button" onClick={() => confirm ? update(initial) : setConfirm(true)}>
          {confirm ? 'Да, удалить' : 'Удалить черновик'}
        </button>}
        {confirm && <button type="button" onClick={() => setConfirm(false)}>Отмена</button>}
      </div>
    </fieldset>
    {hasDraft && <p className="local">{!storage ? 'Браузер не сохраняет черновики. Не закрывай страницу.' :
      restored ? 'Черновик восстановлен с этого устройства.' : 'Черновик сохранён на этом устройстве.'}</p>}
    <p className="return">Твоё письмо вернётся к тебе <strong>{deadline}</strong>.</p>
    <p className="privacy">Письмо хранится в закрытой таблице Google. Организатор может его прочитать.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="action" disabled={busy} type="submit">{busy ? 'Сохраняем письмо…' :
      error === messages.retry ? 'Повторить отправку' : 'Запечатать письмо'}</button>
  </form>
}
