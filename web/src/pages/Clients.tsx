import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, rpc, DISTRICTS, type Me } from '../supabase'
import { useI18n } from '../i18n'

export type ClientRow = { id: string; name: string; phone: string | null; budget_max_usd: number | null
  rooms: number[] | null; districts: string[] | null; attached_until: string; created_at: string
  matches: number; new_matches: number; offered: number; interested: number; viewing: number; rejected: number }

/** Agent's main screen: clients, each with the number of new matching properties */
export default function Clients() {
  const { t, usd, district, rooms } = useI18n()
  const [me, setMe] = useState<Me | null>(null)
  const [list, setList] = useState<ClientRow[] | null>(null)
  const [f, setF] = useState({ name: '', phone: '', budget: '', rooms: '2', district: DISTRICTS[0] })
  const [showAdd, setShowAdd] = useState(false)
  const [err, setErr] = useState('')

  const load = () => rpc<ClientRow[]>('clients_overview').then(setList).catch(e => setErr(e.message))
  useEffect(() => { rpc<Me>('me').then(setMe); load() }, [])

  async function add(e: React.FormEvent) {
    e.preventDefault(); if (!me) return
    // Inserted straight into the table: isolation is enforced by RLS in the database
    const { error } = await supabase.from('clients').insert({
      agency_id: me.agency_id, created_by: me.user_id, name: f.name, phone: f.phone || null,
      budget_max_usd: f.budget ? Number(f.budget) : null, rooms: [Number(f.rooms)], districts: [f.district] })
    if (error) setErr(error.message); else { setF({ ...f, name: '', phone: '', budget: '' }); setShowAdd(false); load() }
  }

  return (
    <>
      <div className="pagehead">
        <h1>{t('clients.title')}{list ? ` (${list.length})` : ''}</h1>
        <div className="actions"><button className="primary" onClick={() => setShowAdd(!showAdd)}>{t('clients.addToggle')}</button></div>
      </div>
      {showAdd && (
        <section className="panel">
          <h2>{t('clients.newTitle')}</h2>
          <form className="formgrid" onSubmit={add}>
            <input className="span2" placeholder={t('clients.name')} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required />
            <input placeholder={t('clients.phone')} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
            <input inputMode="numeric" placeholder={t('clients.budget')} value={f.budget} onChange={e => setF({ ...f, budget: e.target.value.replace(/\D/g, '') })} />
            <select value={f.rooms} onChange={e => setF({ ...f, rooms: e.target.value })}>
              {[1, 2, 3, 4].map(r => <option key={r} value={r}>{rooms(r)}</option>)}
            </select>
            <select value={f.district} onChange={e => setF({ ...f, district: e.target.value })}>
              {DISTRICTS.map(d => <option key={d} value={d}>{district(d)}</option>)}
            </select>
            <button className="primary span2">{t('clients.add')}</button>
          </form>
          <p className="muted small">{t('clients.attached')}</p>
        </section>
      )}
      {err && <p className="msg err">{err}</p>}
      {list && list.length === 0 && <p className="empty">{t('clients.empty')}</p>}
      {!list && !err && <p className="loading">{t('common.loading')}</p>}
      <div className="clientgrid">
        {list?.map(c => (
          <Link key={c.id} to={`/clients/${c.id}`} className="clientcard">
            <div className="cc-top">
              <b>{c.name}</b>
              {c.new_matches > 0 ? <span className="badge new">{t('clients.newCount', { n: c.new_matches })}</span>
                : <span className="muted small">{t('clients.noNew')}</span>}
            </div>
            <div className="muted small">{rooms(c.rooms?.join(',') ?? '')} · {c.districts?.map(district).join(', ')} · {t('clients.upTo', { p: usd(c.budget_max_usd) })}</div>
            <div className="cc-stats small">
              <span>{t('clients.matchCount', { n: c.matches })}</span>
              {(['offered', 'interested', 'viewing', 'rejected'] as const).filter(s => c[s] > 0).map(s =>
                <span key={s} className={'cst cst-' + s}>{t(`cstatus.${s}`)}: {c[s]}</span>)}
            </div>
          </Link>
        ))}
      </div>
    </>
  )
}
