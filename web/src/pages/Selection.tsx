import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { rpc } from '../supabase'
import { LangSwitch, useI18n } from '../i18n'

type Sel = { agency: string; agent: string; expires_at: string; items: { district: string; street: string
  house: string | null; rooms: number; area_m2: number; floor: number | null; floors_total: number | null; price_usd: number }[] }

export default function Selection() {
  const { token } = useParams()
  const { t, usd, date, district, num } = useI18n()
  const [s, setS] = useState<Sel | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { rpc<Sel>('get_selection', { p_token: token }).then(setS).catch(e => setErr(e.message)) }, [token])

  if (err) return <div className="center"><div><div className="langbar"><LangSwitch /></div><p className="msg err">{err}</p></div></div>
  if (!s) return <div className="center">{t('common.loading')}</div>
  return (
    <div className="page narrowpage">
      <div className="langbar"><LangSwitch /></div>
      <h1>{t('selection.title')}</h1>
      <p className="muted">{t('selection.agent')} <b>{s.agent}</b>, {s.agency} · {t('selection.validUntil', { d: date(s.expires_at) })}</p>
      {s.items.map((i, k) => (
        <div className="card" key={k}>
          <h3>{t('selection.item', { rooms: i.rooms, area: num(i.area_m2), price: usd(i.price_usd) })}</h3>
          <p>{i.street}{i.house ? `, ${i.house}` : ''} · {district(i.district)} · {t('selection.floor', { f: i.floor ?? '?', t: i.floors_total ?? '?' })}</p>
        </div>
      ))}
      <p className="muted small watermark">{t('selection.watermark', { agent: s.agent, agency: s.agency })}</p>
    </div>
  )
}
