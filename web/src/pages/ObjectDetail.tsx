import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { rpc, usd } from '../supabase'

type Hist = { price_usd: number; at: string }
type Listing = { source: string; url: string; price_usd: number; status: string; first_seen: string
  last_seen: string; removed_at: string | null; history: Hist[] }
type Details = { property: { district: string; street: string; house: string; floor: number; floors_total: number
  rooms: number; area_m2: number }; listings: Listing[]; portal_contacts_available: number; reveals_left_today: number }

const SRC: Record<string, string> = { olx: 'OLX', domria: 'DOM.RIA', lun: 'ЛУН', rieltor: 'Rieltor.ua' }
const d = (s: string) => new Date(s).toLocaleDateString('uk-UA')

export default function ObjectDetail() {
  const { pid } = useParams()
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

  if (err && !x) return <p className="msg err">{err} <Link to="/objects">Назад</Link></p>
  if (!x) return <p>Загрузка…</p>
  const p = x.property
  return (
    <div className="card">
      <Link to="/objects">← Мои объекты</Link>
      <h2>{p.street}, {p.house}</h2>
      <p className="muted">{p.district} · {p.rooms}-к · {p.area_m2} м² · этаж {p.floor}/{p.floors_total}</p>

      <h3>На порталах ({x.listings.length})</h3>
      {x.listings.length === 0 && <p className="muted">Не найден ни на одном портале.</p>}
      <table>
        <thead><tr><th>Портал</th><th>Цена сейчас</th><th>История цены</th><th>Статус</th><th>Впервые</th></tr></thead>
        <tbody>
          {x.listings.map((l, i) => (
            <tr key={i}>
              <td>{SRC[l.source] ?? l.source}</td>
              <td>{usd(l.price_usd)}</td>
              <td className="small">{l.history.map(h => `${usd(h.price_usd)} (${d(h.at)})`).join(' → ')}</td>
              <td>{l.status === 'active' ? 'активно' : `снято ${l.removed_at ? d(l.removed_at) : ''}`}</td>
              <td>{d(l.first_seen)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Контакт с портала</h3>
      {phones
        ? <ul>{phones.map((ph, i) => <li key={i}><b>{ph.phone}</b> <span className="muted">({SRC[ph.source] ?? ph.source})</span></li>)}</ul>
        : x.portal_contacts_available > 0
          ? <button onClick={reveal}>Показать номер (осталось сегодня: {x.reveals_left_today})</button>
          : <p className="muted">Нет сохранённых контактов (или истёк срок хранения).</p>}
      <p className="muted small">Каждое открытие номера записывается в журнал и видно руководителю агентства.</p>
      {err && <p className="msg err">{err}</p>}
    </div>
  )
}
