import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { rpc } from '../supabase'
import { LangSwitch, useI18n } from '../i18n'
import { Gallery, Logo } from '../ui'

type Sel = { agency: string; agent: string; expires_at: string; items: { district: string; street: string
  house: string | null; rooms: number; area_m2: number; floor: number | null; floors_total: number | null
  price_usd: number; photos: string[] | null }[] }

export default function Selection() {
  const { token } = useParams()
  const { t, usd, date, district, num, roomsLong } = useI18n()
  const [s, setS] = useState<Sel | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { rpc<Sel>('get_selection', { p_token: token }).then(setS).catch(e => setErr(e.message)) }, [token])

  return (
    <>
      <header className="top public">
        <div className="top-in">
          <span className="brand"><Logo /></span>
          {s && <span className="muted who-public">{t('selection.preparedBy', { agency: s.agency })}</span>}
          <div className="top-right"><LangSwitch /></div>
        </div>
      </header>
      <main className="page narrowpage">
        {err && <p className="msg err center-msg">{err}</p>}
        {!err && !s && <p className="loading">{t('common.loading')}</p>}
        {s && <>
          <div className="pagehead">
            <div>
              <h1>{t('selection.title')}</h1>
              <p className="muted">{t('selection.agent')} <b>{s.agent}</b>, {s.agency} · {t('selection.validUntil', { d: date(s.expires_at) })}</p>
            </div>
          </div>
          {s.items.length === 0 && <p className="empty">{t('selection.empty')}</p>}
          {s.items.map((i, k) => (
            <article className="sel-item" key={k}>
              <Gallery photos={i.photos ?? []} alt={i.street} />
              <div className="sel-body">
                <div className="bigprice">{usd(i.price_usd)}</div>
                <h3>{t('detail.titleFlat', { rooms: i.rooms, area: num(i.area_m2) })}</h3>
                <p className="lc-meta">{roomsLong(i.rooms)} · {t('unit.area', { n: num(i.area_m2) })} · {t('selection.floor', { f: i.floor ?? '?', t: i.floors_total ?? '?' })}</p>
                <p className="addr">{i.street}{i.house ? `, ${i.house}` : ''} · {district(i.district)}</p>
                <p className="muted small">{t('card.perM2', { p: usd(i.price_usd / Number(i.area_m2)) })}</p>
              </div>
            </article>
          ))}
          <p className="muted small watermark">{t('selection.watermark', { agent: s.agent, agency: s.agency })}</p>
        </>}
      </main>
    </>
  )
}
