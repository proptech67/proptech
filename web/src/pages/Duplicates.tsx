import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { rpc } from '../supabase'
import { useI18n } from '../i18n'

type Obj = { property_id: string; district: string; street: string; house: string; rooms: number; area_m2: number
  portal_listings: number; active_listings: number; portal_min_price: number | null; portal_max_price: number | null }
type Dup = { property: { id: string; district: string; street: string; house: string; rooms: number; area_m2: number
  floor: number | null; floors_total: number | null }; my_price: number | null
  listings: { source: string; url: string; price_usd: number; status: string; first_seen: string; last_seen: string; first_price: number | null }[]
  min_price: number | null; max_price: number | null }

const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 1000) / 10 : 0)

/** List of my properties that are listed on more than one portal */
export function DuplicatesList() {
  const { t, usd, district, roomsLong, area } = useI18n()
  const [list, setList] = useState<Obj[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { rpc<Obj[]>('my_objects').then(setList).catch(e => setErr(e.message)) }, [])
  const rows = useMemo(() => (list ?? []).filter(o => o.portal_listings > 1)
    .sort((a, b) => ((b.portal_max_price ?? 0) - (b.portal_min_price ?? 0)) - ((a.portal_max_price ?? 0) - (a.portal_min_price ?? 0))), [list])
  return (
    <>
      <div className="pagehead"><div><h1>{t('dup.title')}</h1><p className="muted">{t('dup.hint')}</p></div></div>
      {err && <p className="msg err">{err}</p>}
      {list && rows.length === 0 && <p className="empty">{t('dup.empty')}</p>}
      <div className="duplist">
        {rows.map(o => {
          const gap = (o.portal_max_price ?? 0) - (o.portal_min_price ?? 0)
          return (
            <Link key={o.property_id} to={`/duplicates/${o.property_id}`} className="dupcard">
              <div><b>{o.street}, {o.house}</b><div className="muted small">{district(o.district)} · {roomsLong(o.rooms)} · {area(o.area_m2)}</div></div>
              <div className="dupnums">
                <span className="pill">{t('dup.listings', { n: o.portal_listings })}</span>
                <span>{usd(o.portal_min_price)}–{usd(o.portal_max_price)}</span>
                {gap > 0 && <span className="gap">+{usd(gap)}</span>}
              </div>
            </Link>
          )
        })}
      </div>
    </>
  )
}

/** One property: its listings across portals with price differences */
export default function Duplicates() {
  const { pid } = useParams()
  const { t, usd, date, district, source, roomsLong, area } = useI18n()
  const [x, setX] = useState<Dup | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { rpc<Dup>('object_duplicates', { p_property_id: pid }).then(setX).catch(e => setErr(e.message)) }, [pid])
  if (err) return <div className="panel"><p className="msg err">{err}</p><Link to="/duplicates">{t('dup.back')}</Link></div>
  if (!x) return <p className="loading">{t('common.loading')}</p>
  const p = x.property
  const min = Math.min(...x.listings.map(l => l.price_usd))
  const max = Math.max(...x.listings.map(l => l.price_usd))
  return (
    <div className="detail">
      <Link to="/duplicates" className="crumb">{t('dup.back')}</Link>
      <div className="detail-head">
        <div>
          <h1>{p.street}, {p.house}</h1>
          <p className="addr">{district(p.district)} · {roomsLong(p.rooms)} · {area(p.area_m2)}{p.floor != null ? ` · ${p.floor}/${p.floors_total ?? '?'}` : ''}</p>
        </div>
        <div className="dupsummary">
          <span className="pill">{t('dup.listings', { n: x.listings.length })}</span>
          {max > min && <span className="pill warn">{t('dup.spread', { p: usd(max - min), pc: pct(max, min) })}</span>}
          {x.my_price != null && <span className="pill ok">{t('dup.myPrice', { p: usd(x.my_price) })}</span>}
        </div>
      </div>
      <section className="panel">
        <div className="dupbars">
          {x.listings.map((l, i) => (
            <div key={i} className="dupbar">
              <span className="dupbar-l">{source(l.source)}</span>
              <span className="dupbar-t"><span style={{ width: `${Math.max(8, (l.price_usd / max) * 100)}%` }} className={l.price_usd === min ? 'min' : ''} /></span>
              <span className="dupbar-v">{usd(l.price_usd)}</span>
            </div>
          ))}
        </div>
        <div className="tablewrap"><table>
          <thead><tr><th>{t('dup.thPortal')}</th><th>{t('dup.thPrice')}</th><th>{t('dup.thDiff')}</th><th>{t('dup.thStart')}</th>
            <th>{t('dup.thFirst')}</th><th>{t('dup.thLast')}</th><th>{t('dup.thLink')}</th></tr></thead>
          <tbody>
            {x.listings.map((l, i) => (
              <tr key={i}>
                <td><b>{source(l.source)}</b>{l.status !== 'active' && <span className="muted small"> · {t('detail.removed', { d: '' }).trim()}</span>}</td>
                <td>{usd(l.price_usd)}</td>
                <td>{l.price_usd === min ? <span className="pill ok">{t('dup.min')}</span> : `+${usd(l.price_usd - min)} (+${pct(l.price_usd, min)}%)`}</td>
                <td className="small">{l.first_price != null && l.first_price !== l.price_usd ? `${usd(l.first_price)} → ${usd(l.price_usd)}` : usd(l.first_price)}</td>
                <td>{date(l.first_seen)}</td>
                <td>{date(l.last_seen)}</td>
                <td><a href={l.url} target="_blank" rel="noreferrer">{t('dup.open')}</a></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <p><Link to={`/objects/${p.id}`}>{t('map.open')}</Link></p>
      </section>
    </div>
  )
}
