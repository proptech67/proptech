import { useEffect, useState } from 'react'
import { supabase, rpc, DISTRICTS, type Me } from '../supabase'
import { useI18n } from '../i18n'
import { ListingCard, freshBadge } from '../ui'

type Client = { id: string; name: string; phone: string | null; budget_max_usd: number | null
  rooms: number[] | null; districts: string[] | null; attached_until: string }
type Match = { kind: 'own' | 'network'; id: string; district: string; street: string; house: string | null
  rooms: number; area_m2: number; floor: number | null; price_usd: number; agency_name: string | null; photo: string | null; freshness: string; property_id: string | null }

export default function Clients() {
  const { t, usd, district, rooms } = useI18n()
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
    <div className="split">
      <aside>
        <section className="panel">
          <h2>{t('clients.newTitle')}</h2>
          <form className="form" onSubmit={add}>
            <input placeholder={t('clients.name')} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required />
            <input placeholder={t('clients.phone')} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
            <div className="row">
              <select value={f.rooms} onChange={e => setF({ ...f, rooms: e.target.value })}>
                {[1, 2, 3, 4].map(r => <option key={r} value={r}>{rooms(r)}</option>)}
              </select>
              <select value={f.district} onChange={e => setF({ ...f, district: e.target.value })}>
                {DISTRICTS.map(d => <option key={d} value={d}>{district(d)}</option>)}
              </select>
            </div>
            <input placeholder={t('clients.budget')} value={f.budget} onChange={e => setF({ ...f, budget: e.target.value })} />
            <button className="primary">{t('clients.add')}</button>
            <p className="muted small">{t('clients.attached')}</p>
          </form>
        </section>
        <section className="panel">
          <h2>{t('clients.listTitle', { n: list.length })}</h2>
          <ul className="clientlist">
            {list.map(c => (
              <li key={c.id} className={active?.id === c.id ? 'sel' : ''} onClick={() => match(c)}>
                <div><b>{c.name}</b>
                  <div className="muted small">{rooms(c.rooms?.join(',') ?? '')} · {c.districts?.map(district).join(', ')} · {t('clients.upTo', { p: usd(c.budget_max_usd) })}</div>
                </div>
                <button className="ghost small" onClick={e => { e.stopPropagation(); match(c) }}>{t('clients.match')}</button>
              </li>
            ))}
          </ul>
        </section>
      </aside>

      <section>
        <div className="pagehead">
          <h1>{active ? t('clients.matchFor', { name: active.name }) : t('clients.matchTitle')}</h1>
          {picked.size > 0 && <div className="actions">
            <span className="muted">{t('clients.selected', { n: picked.size })}</span>
            <button className="primary" onClick={send}>{t('clients.createSelection', { n: picked.size })}</button>
          </div>}
        </div>
        {link && <div className="result ok">{t('clients.link')} <a href={link} target="_blank">{link}</a>
          <button className="ghost small" onClick={() => navigator.clipboard.writeText(link)}>{t('clients.copy')}</button></div>}
        {err && <p className="msg err">{err}</p>}
        {!active && <p className="empty">{t('clients.pickClient')}</p>}
        {active && matches.length === 0 && <p className="empty">{t('clients.noMatches')}</p>}
        <div className="cards">
          {matches.map(m => (
            <ListingCard key={m.kind + m.id} selected={picked.has(m.id)} onClick={() => tog(m.id)}
              d={{ photos: m.photo ? [m.photo] : [], price: m.price_usd, rooms: m.rooms, area: m.area_m2, floor: m.floor, floorsTotal: null,
                district: m.district, street: m.street, house: m.house,
                badges: [...(m.kind === 'own' ? [{ text: t('clients.own'), kind: 'mine' as const }] : [{ text: t('clients.network', { a: m.agency_name ?? '' }), kind: 'net' as const }]),
                  ...freshBadge(t, m.freshness)] }}
              top={<label className="lc-check" onClick={e => e.stopPropagation()}>
                <input type="checkbox" checked={picked.has(m.id)} onChange={() => tog(m.id)} /></label>} />
          ))}
        </div>
      </section>
    </div>
  )
}
