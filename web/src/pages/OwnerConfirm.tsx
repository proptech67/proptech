import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { rpc } from '../supabase'
import { APP_NAME, LangSwitch, useI18n, type Key } from '../i18n'
import { Logo } from '../ui'

type Page = { notice_version: string; sent_at: string | null
  property: { district: string; street: string; house: string; rooms: number; area_m2: number; floor: number | null; floors_total: number | null }
  sources: string[]; agencies: { id: string; name: string }[]
  answer: { choice: string; agency_id: string | null; at: string } | null }
type Choice = 'allow_all' | 'allow_one' | 'allow_none' | 'sold' | 'do_not_contact'

const CHOICE_KEY: Record<Choice, Key> = { allow_all: 'op.allowAll', allow_one: 'op.allowOne', allow_none: 'op.allowNone',
  sold: 'op.sold', do_not_contact: 'op.dnc' }

/** Public owner page /o/:token — no login, mobile-first */
export default function OwnerConfirm() {
  const { token } = useParams()
  const { t, num, district, source, lang } = useI18n()
  const [p, setP] = useState<Page | null>(null)
  const [err, setErr] = useState('')
  const [choice, setChoice] = useState<Choice | ''>('')
  const [agency, setAgency] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = () => rpc<Page>('owner_page', { p_token: token }).then(v => {
    setP(v)
    if (v.answer) { setChoice(v.answer.choice as Choice); setAgency(v.answer.agency_id ?? '') }
    if (!agency && v.agencies.length) setAgency(v.answer?.agency_id ?? v.agencies[0].id)
  }).catch(e => setErr(e.message))
  useEffect(() => { load() }, [token])

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!choice) return
    setBusy(true); setErr('')
    try {
      await rpc('owner_answer', { p_token: token, p_choice: choice, p_agency_id: choice === 'allow_one' ? agency : null, p_lang: lang })
      setDone(true); load()
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  const sources = p ? p.sources.map(source).join(', ') : ''
  const opt = (c: Choice, extra?: React.ReactNode) => (
    <label className={'op-opt' + (choice === c ? ' on' : '')}>
      <input type="radio" name="choice" checked={choice === c} onChange={() => setChoice(c)} />
      <span>{t(CHOICE_KEY[c])}{extra}</span>
    </label>
  )
  return (
    <div className="op">
      <header className="op-top"><Logo size={26} /><LangSwitch /></header>
      <main className="op-main">
        {err && !p && <p className="msg err center-msg">{err}</p>}
        {!err && !p && <p className="loading">{t('common.loading')}</p>}
        {p && <>
          <h1>{t('op.title')}</h1>
          <div className="op-flat">
            <b>{t('op.flat', { rooms: p.property.rooms, area: num(p.property.area_m2) })}</b>
            <div>{p.property.street}, {p.property.house} · {district(p.property.district)}</div>
          </div>
          <p>{t('op.intro', { sources: sources || '—', app: APP_NAME })}</p>

          {done || p.answer ? (
            <div className="result ok">
              {done && <div><b>{t('op.done')}</b></div>}
              {p.answer && <div>{t('op.current', { c: t(CHOICE_KEY[p.answer.choice as Choice]) +
                (p.answer.choice === 'allow_one' ? ' ' + (p.agencies.find(a => a.id === p.answer!.agency_id)?.name ?? '') : '') })}</div>}
              <div className="small">{t('op.change')}</div>
            </div>
          ) : null}

          <form onSubmit={submit} className="op-form">
            <h2>{t('op.q')}</h2>
            <fieldset>
              <legend>{t('op.sellingTitle')}</legend>
              {opt('allow_all')}
              {p.agencies.length > 0 && opt('allow_one',
                <select value={agency} onChange={e => { setAgency(e.target.value); setChoice('allow_one') }} onClick={e => e.stopPropagation()}>
                  {p.agencies.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>)}
              {opt('allow_none')}
            </fieldset>
            {opt('sold')}
            {opt('do_not_contact')}
            <button className="primary big" disabled={!choice || busy}>{t('op.submit')}</button>
            {err && <p className="msg err">{err}</p>}
          </form>

          <section className="op-notice">
            <h3>{t('op.noticeTitle')}</h3>
            <ul>
              <li>{t('op.nSource', { sources: sources || '—' })}</li>
              <li>{t('op.nPurpose')}</li>
              <li>{t('op.nRetention')}</li>
              <li>{t('op.nRights')}</li>
              <li>{t('op.nContact')}</li>
            </ul>
            <p className="muted small">{t('op.version', { v: p.notice_version })}</p>
          </section>
        </>}
      </main>
    </div>
  )
}
