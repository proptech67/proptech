import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { rpc, usd, DISTRICTS } from '../supabase'

type Obj = {
  object_id: string; property_id: string; district: string; street: string; house: string
  floor: number | null; floors_total: number | null; rooms: number; area_m2: number; my_price: number
  exclusive: boolean; published: boolean; owner_name: string | null; owner_phone: string | null
  portal_listings: number; active_listings: number; portal_min_price: number | null
  portal_max_price: number | null; days_on_market: number | null
}
type AddResult = { matched: boolean; confidence: number | null; already_in_my_base: boolean
  portal_listings: number; active_listings: number; property_id: string }

const empty = { district: DISTRICTS[0], street: '', house: '', floor: '', floors_total: '', rooms: '2',
  area: '', price: '', exclusive: false, owner_name: '', owner_phone: '', notes: '' }

export default function Objects() {
  const [list, setList] = useState<Obj[]>([])
  const [f, setF] = useState(empty)
  const [res, setRes] = useState<AddResult | null>(null)
  const [err, setErr] = useState('')
  const [csv, setCsv] = useState('')
  const [showCsv, setShowCsv] = useState(false)

  const load = () => rpc<Obj[]>('my_objects').then(setList).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])

  const num = (s: string) => (s === '' ? null : Number(s))
  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setRes(null)
    try {
      const r = await rpc<AddResult>('add_object', {
        p_district: f.district, p_street: f.street, p_house: f.house, p_floor: num(f.floor),
        p_floors_total: num(f.floors_total), p_rooms: Number(f.rooms), p_area: Number(f.area),
        p_price: Number(f.price), p_exclusive: f.exclusive, p_owner_name: f.owner_name || null,
        p_owner_phone: f.owner_phone || null, p_notes: f.notes || null })
      setRes(r); setF(empty); load()
    } catch (e) { setErr((e as Error).message) }
  }

  // CSV: район;улица;дом;этаж;этажность;комнат;площадь;цена;эксклюзив(1/0)
  async function importCsv() {
    setErr(''); let ok = 0
    for (const line of csv.split('\n').map(l => l.trim()).filter(Boolean)) {
      const c = line.split(';')
      try {
        await rpc('add_object', { p_district: c[0], p_street: c[1], p_house: c[2], p_floor: num(c[3]),
          p_floors_total: num(c[4]), p_rooms: Number(c[5]), p_area: Number(c[6]), p_price: Number(c[7]),
          p_exclusive: c[8] === '1', p_source: 'import' }); ok++
      } catch (e) { setErr(`Строка «${line}»: ${(e as Error).message}`); break }
    }
    setCsv(''); load(); if (ok) setRes(null); alert(`Импортировано: ${ok}`)
  }

  async function toggle(o: Obj) {
    try { await rpc('publish_object', { p_object_id: o.object_id, p_published: !o.published }); load() }
    catch (e) { setErr((e as Error).message) }
  }

  return (
    <div className="grid2">
      <section className="card">
        <h2>Добавить объект</h2>
        <form onSubmit={add} className="form">
          <select value={f.district} onChange={e => setF({ ...f, district: e.target.value })}>
            {DISTRICTS.map(d => <option key={d}>{d}</option>)}
          </select>
          <input placeholder="Улица (вул. …)" value={f.street} onChange={e => setF({ ...f, street: e.target.value })} required />
          <div className="row">
            <input placeholder="Дом" value={f.house} onChange={e => setF({ ...f, house: e.target.value })} required />
            <input placeholder="Этаж" value={f.floor} onChange={e => setF({ ...f, floor: e.target.value })} />
            <input placeholder="Этажность" value={f.floors_total} onChange={e => setF({ ...f, floors_total: e.target.value })} />
          </div>
          <div className="row">
            <select value={f.rooms} onChange={e => setF({ ...f, rooms: e.target.value })}>
              {[1, 2, 3, 4, 5].map(r => <option key={r} value={r}>{r}-к</option>)}
            </select>
            <input placeholder="Площадь, м²" value={f.area} onChange={e => setF({ ...f, area: e.target.value })} required />
            <input placeholder="Цена, $" value={f.price} onChange={e => setF({ ...f, price: e.target.value })} required />
          </div>
          <div className="row">
            <input placeholder="Собственник" value={f.owner_name} onChange={e => setF({ ...f, owner_name: e.target.value })} />
            <input placeholder="Телефон собственника" value={f.owner_phone} onChange={e => setF({ ...f, owner_phone: e.target.value })} />
          </div>
          <input placeholder="Заметки" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
          <label className="check"><input type="checkbox" checked={f.exclusive} onChange={e => setF({ ...f, exclusive: e.target.checked })} /> Эксклюзив</label>
          <button>Добавить</button>
          <p className="muted small">Контакт собственника остаётся только в вашем агентстве.</p>
        </form>
        {res && (
          <div className={'result ' + (res.matched ? 'ok' : '')}>
            {res.already_in_my_base ? 'Этот объект уже есть в вашей базе.'
              : res.matched
                ? <>Найден на порталах: {res.portal_listings} объявл. ({res.active_listings} активн.), уверенность {Math.round((res.confidence ?? 0) * 100)}%. <Link to={`/objects/${res.property_id}`}>История цен →</Link></>
                : 'На порталах не найден — новый объект.'}
          </div>
        )}
        <button className="link" onClick={() => setShowCsv(!showCsv)}>Импорт из Excel/CSV</button>
        {showCsv && (
          <div className="form">
            <p className="muted small">Формат строки: район;улица;дом;этаж;этажность;комнат;площадь;цена;эксклюзив(1/0)</p>
            <textarea rows={5} value={csv} onChange={e => setCsv(e.target.value)} />
            <button onClick={importCsv} type="button">Импортировать</button>
          </div>
        )}
        {err && <p className="msg err">{err}</p>}
      </section>

      <section className="card">
        <h2>Мои объекты ({list.length})</h2>
        <table>
          <thead><tr><th>Адрес</th><th>Параметры</th><th>Моя цена</th><th>Порталы</th><th>В продаже</th><th>Сеть</th></tr></thead>
          <tbody>
            {list.map(o => (
              <tr key={o.object_id}>
                <td><Link to={`/objects/${o.property_id}`}>{o.street}, {o.house}</Link><div className="muted small">{o.district}</div></td>
                <td>{o.rooms}-к, {o.area_m2} м², {o.floor ?? '?'}/{o.floors_total ?? '?'}</td>
                <td>{usd(o.my_price)}{o.exclusive && <span className="tag">экскл.</span>}</td>
                <td>{o.portal_listings ? <>{o.active_listings}/{o.portal_listings}<div className="muted small">{usd(o.portal_min_price)}–{usd(o.portal_max_price)}</div></> : '—'}</td>
                <td>{o.days_on_market != null ? `${o.days_on_market} дн.` : '—'}</td>
                <td>{o.exclusive ? <button className="small" onClick={() => toggle(o)}>{o.published ? 'Снять' : 'В сеть'}</button> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
