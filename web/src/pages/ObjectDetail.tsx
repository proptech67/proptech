import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { rpc } from '../supabase'
import { useI18n } from '../i18n'

type Hist = { price_usd: number; at: string }
type Listing = { source: string; url: string; price_usd: number; status: string; first_seen: string
  last_seen: string; removed_at: string | null; history: Hist[] }
type Details = { property: { district: string; street: string; house: string; floor: number; floors_total: number
  rooms: number; area_m2: number }; listings: Listing[]; portal_contacts_available: number; reveals_left_today: number }

export default function ObjectDetail() {
  const { pid } = useParams()
  const { t, usd, date: d, district, source, rooms, area } = useI18n()
  const [x, setX] = useState<Details | null>(null)
  const [phones, setPhones] = useState<{ phone: string; source: string }[] | null>(null)
  const [err, setErr] = useState('')

  const load = () => rpc<Details>('object_details', { p_property_id: pid }).then(setX).catch(e => setErr(e.message))
  useEffect(() => { load() }, [pid])

  async function reveal() {
    setErr('')
    try {
      const r = await rpc<{ phones: { phone: string; source: string }[] }>('reveal_phone', { p_property_id: pid })
      setPhones(r.phones); load()
    } catch (e) { setErr((e as Error).message) }
  }

  if (err && !x) return <p className="msg err">{err} <Link to="/objects">{t('common.back')}</Link></p>
  if (!x) return <p>{t('common.loading')}</p>
  const p = x.property
  return (
    <div className="card">
      <Link to="/objects">{t('detail.back')}</Link>
      <h2>{p.street}, {p.house}</h2>
      <p className="muted">{district(p.district)} · {rooms(p.rooms)} · {area(p.area_m2)} · {t('detail.floor', { f: p.floor ?? '?', t: p.floors_total ?? '?' })}</p>

      <h3>{t('detail.onPortals', { n: x.listings.length })}</h3>
      {x.listings.length === 0 && <p className="muted">{t('detail.notOnPortals')}</p>}
      <table>
        <thead><tr><th>{t('detail.thPortal')}</th><th>{t('detail.thPriceNow')}</th><th>{t('detail.thHistory')}</th><th>{t('detail.thStatus')}</th><th>{t('detail.thFirstSeen')}</th></tr></thead>
        <tbody>
          {x.listings.map((l, i) => (
            <tr key={i}>
              <td>{source(l.source)}</td>
              <td>{usd(l.price_usd)}</td>
              <td className="small">{l.history.map(h => `${usd(h.price_usd)} (${d(h.at)})`).join(' → ')}</td>
              <td>{l.status === 'active' ? t('detail.active') : t('detail.removed', { d: l.removed_at ? d(l.removed_at) : '' }).trim()}</td>
              <td>{d(l.first_seen)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>{t('detail.contactTitle')}</h3>
      {phones
        ? <ul>{phones.map((ph, i) => <li key={i}><b>{ph.phone}</b> <span className="muted">({source(ph.source)})</span></li>)}</ul>
        : x.portal_contacts_available > 0
          ? <button onClick={reveal}>{t('detail.reveal', { n: x.reveals_left_today })}</button>
          : <p className="muted">{t('detail.noContacts')}</p>}
      <p className="muted small">{t('detail.revealLogged')}</p>
      {err && <p className="msg err">{err}</p>}
    </div>
  )
}
