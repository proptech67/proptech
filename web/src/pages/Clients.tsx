import { useEffect, useState } from 'react'
import { supabase, rpc, usd, DISTRICTS, type Me } from '../supabase'

type Client = { id: string; name: string; phone: string | null; budget_max_usd: number | null
  rooms: number[] | null; districts: string[] | null; attached_until: string }
type Match = { kind: 'own' | 'network'; id: string; district: string; street: string; house: string | null
  rooms: number; area_m2: number; floor: number | null; price_usd: number; agency_name: string | null }

export default function Clients() {
  const [me, setMe] = useState<Me | null>(null)
  const [list, setList] = useState<Client[]>([])
  const [f, setF] = useState({ name: '', phone: '', budget: '', rooms: '2', district: DISTRICTS[0] })
  const [active, setActive] = useState<Client | null>(null)
  const [matches, setMatches] = useState<Match[]>([])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [link, setLink] = useState('')
  const [err, setErr] = useState('')

  // Таблица clients читается напрямую — изоляцию обеспечивает RLS в базе
  const load = () => supabase.from('clients').select('*').order('created_at', { ascending: false })
    .then(({ data, error }) => error ? setErr(error.message) : setList(data as Client[]))
  useEffect(() => { rpc<Me>('me').then(setMe); load() }, [])

  async function add(e: React.FormEvent) {
    e.preventDefault(); if (!me) return
    const { error } = await supabase.from('clients').insert({
      agency_id: me.agency_id, created_by: me.user_id, name: f.name, phone: f.phone || null,
      budget_max_usd: f.budget ? Number(f.budget) : null, rooms: [Number(f.rooms)], districts: [f.district] })
    if (error) setErr(error.message); else { setF({ ...f, name: '', phone: '', budget: '' }); load() }
  }

  async function match(c: Client) {
    setActive(c); setLink(''); setPicked(new Set()); setErr('')
    try { setMatches(await rpc<Match[]>('match_client', { p_client_id: c.id })) } catch (e) { setErr((e as Error).message) }
  }

  async function send() {
    if (!active) return
    const own = matches.filter(m => m.kind === 'own' && picked.has(m.id)).map(m => m.id)
    const net = matches.filter(m => m.kind === 'network' && picked.has(m.id)).map(m => m.id)
    try {
      const token = await rpc<string>('create_selection', { p_client_id: active.id, p_own: own, p_network: net })
      setLink(`${location.origin}/s/${token}`)
    } catch (e) { setErr((e as Error).message) }
  }

  const tog = (id: string) => { const s = new Set(picked); s.has(id) ? s.delete(id) : s.add(id); setPicked(s) }

  return (
    <div className="grid2">
      <section className="card">
        <h2>Новый клиент</h2>
        <form className="form" onSubmit={add}>
          <input placeholder="Имя" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required />
          <input placeholder="Телефон" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
          <div className="row">
            <select value={f.rooms} onChange={e => setF({ ...f, rooms: e.target.value })}>
              {[1, 2, 3, 4].map(r => <option key={r} value={r}>{r}-к</option>)}
            </select>
            <select value={f.district} onChange={e => setF({ ...f, district: e.target.value })}>
              {DISTRICTS.map(d => <option key={d}>{d}</option>)}
            </select>
            <input placeholder="Бюджет до, $" value={f.budget} onChange={e => setF({ ...f, budget: e.target.value })} />
          </div>
          <button>Добавить клиента</button>
          <p className="muted small">Клиент закрепляется за агентом на 90 дней.</p>
        </form>
        <h2>Клиенты ({list.length})</h2>
        <ul className="plain">
          {list.map(c => (
            <li key={c.id} className={active?.id === c.id ? 'sel' : ''}>
              <b>{c.name}</b> · {c.rooms?.join(',')}-к · {c.districts?.join(', ')} · до {usd(c.budget_max_usd)}
              <button className="small" onClick={() => match(c)}>Подобрать</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>{active ? `Подбор: ${active.name}` : 'Подбор'}</h2>
        {!active && <p className="muted">Выберите клиента слева.</p>}
        {active && matches.length === 0 && <p className="muted">Ничего не подходит в вашей базе и в экслюзивах сети.</p>}
        {matches.length > 0 && (
          <table>
            <thead><tr><th></th><th>Объект</th><th>Цена</th><th>Источник</th></tr></thead>
            <tbody>
              {matches.map(m => (
                <tr key={m.kind + m.id}>
                  <td><input type="checkbox" checked={picked.has(m.id)} onChange={() => tog(m.id)} /></td>
                  <td>{m.street}{m.house ? `, ${m.house}` : ''} · {m.rooms}-к · {m.area_m2} м²<div className="muted small">{m.district}</div></td>
                  <td>{usd(m.price_usd)}</td>
                  <td>{m.kind === 'own' ? 'моя база' : <span className="tag">сеть: {m.agency_name}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {picked.size > 0 && <button onClick={send}>Создать подборку ({picked.size})</button>}
        {link && <div className="result ok">Ссылка для клиента (14 дней): <a href={link} target="_blank">{link}</a>
          <button className="small" onClick={() => navigator.clipboard.writeText(link)}>Копировать</button></div>}
        {err && <p className="msg err">{err}</p>}
      </section>
    </div>
  )
}
