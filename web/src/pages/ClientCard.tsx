import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { rpc } from '../supabase'
import { useI18n, type Key } from '../i18n'
import { ListingCard, freshBadge } from '../ui'
import type { ClientRow } from './Clients'

export const STATUSES = ['offered', 'interested', 'viewing', 'rejected'] as const
export type LinkStatus = typeof STATUSES[number]

type Match = { kind: 'own' | 'network'; id: string; district: string; street: string; house: string | null
  rooms: number; area_m2: number; floor: number | null; price_usd: number; agency_name: string | null; photo: string | null
  freshness: string; property_id: string | null; link_status: LinkStatus | null; matches: boolean; linked_at: string | null }

type Tab = 'all' | 'new' | LinkStatus

/** Client card: criteria on one side, matching properties with a status per client on the other */
export default function ClientCard() {
  const { cid } = useParams()
  const { t, usd, district, rooms, date } = useI18n()
  const [c, setC] = useState<ClientRow | null>(null)
  const [items, setItems] = useState<Match[] | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [tab, setTab] = useState<Tab>('all')
  const [link, setLink] = useState('')
  const [err, setErr] = useState('')

  const load = () => Promise.all([
    rpc<ClientRow[]>('clients_overview').then(l => { const x = l.find(r => r.id === cid); if (x) setC(x); else setErr(t('E_CLIENT_NOT_FOUND')) }),
    rpc<Match[]>('match_client', { p_client_id: cid }).then(setItems),
  ]).catch(e => setErr((e as Error).message))
  useEffect(() => { setPicked(new Set()); setLink(''); setTab('all'); load() }, [cid])

  const count = (k: Tab) => (items ?? []).filter(m => k === 'all' || (k === 'new' ? !m.link_status : m.link_status === k)).length
  const shown = useMemo(() => (items ?? []).filter(m => tab === 'all' || (tab === 'new' ? !m.link_status : m.link_status === tab)), [items, tab])

  const tog = (id: string) => { const s = new Set(picked); s.has(id) ? s.delete(id) : s.add(id); setPicked(s) }

  async function send() {
    if (!items) return
    setErr('')
    const own = items.filter(m => m.kind === 'own' && picked.has(m.id)).map(m => m.id)
    const net = items.filter(m => m.kind === 'network' && picked.has(m.id)).map(m => m.id)
    try {
      const token = await rpc<string>('create_selection', { p_client_id: cid, p_own: own, p_network: net })
      setLink(`${location.origin}/s/${token}`); setPicked(new Set()); load()
    } catch (e) { setErr((e as Error).message) }
  }
  async function setStatus(m: Match, st: string) {
    setErr('')
    try { await rpc('set_client_object', { p_client_id: cid, p_object_id: m.id, p_status: st }); load() }
    catch (e) { setErr((e as Error).message) }
  }

  if (err && !c) return <div className="panel"><p className="msg err">{err}</p><Link to="/clients">{t('clients.back')}</Link></div>
  if (!c || !items) return <p className="loading">{t('common.loading')}</p>
  return (
    <div className="split client-split">
      <aside>
        <Link to="/clients" className="crumb">{t('clients.back')}</Link>
        <section className="panel">
          <h1 className="h-client">{c.name}</h1>
          <h3>{t('clients.criteria')}</h3>
          <dl className="facts">
            <dt>{t('clients.budgetL')}</dt><dd>{t('clients.upTo', { p: usd(c.budget_max_usd) })}</dd>
            <dt>{t('clients.roomsL')}</dt><dd>{rooms(c.rooms?.join(', ') ?? '—')}</dd>
            <dt>{t('clients.districtsL')}</dt><dd>{c.districts?.map(district).join(', ') || '—'}</dd>
            {c.phone && <><dt>{t('clients.phoneL')}</dt><dd>{c.phone}</dd></>}
          </dl>
          <p className="muted small">{t('clients.attachedUntil', { d: date(c.attached_until) })}</p>
        </section>
      </aside>

      <section>
        <div className="pagehead">
          <div>
            <h2>{t('clients.objects', { n: items.length })}</h2>
            <p className="muted small">{t('clients.objectsHint')}</p>
          </div>
        </div>
        <div className="tabs" role="tablist">
          {(['all', 'new', ...STATUSES] as Tab[]).map(k => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={'chip' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              {k === 'all' ? t('clients.tabAll') : t(('cstatus.' + k) as Key)} <span className="n">{count(k)}</span>
            </button>
          ))}
        </div>
        {link && <div className="result ok">{t('clients.sent')} <a href={link} target="_blank" rel="noreferrer">{link}</a>
          <button className="ghost small" onClick={() => navigator.clipboard.writeText(link)}>{t('clients.copy')}</button></div>}
        {err && <p className="msg err">{err}</p>}
        {items.length === 0 && <p className="empty">{t('clients.noMatches')}</p>}
        <div className="cards">
          {shown.map(m => (
            <ListingCard key={m.kind + m.id} selected={picked.has(m.id)} onClick={() => tog(m.id)}
              d={{ photos: m.photo ? [m.photo] : [], price: m.price_usd, rooms: m.rooms, area: m.area_m2, floor: m.floor, floorsTotal: null,
                district: m.district, street: m.street, house: m.house,
                badges: [...(m.kind === 'own' ? [{ text: t('clients.own'), kind: 'mine' as const }] : [{ text: t('clients.network', { a: m.agency_name ?? '' }), kind: 'net' as const }]),
                  ...freshBadge(t, m.freshness)] }}
              top={<label className="lc-check" onClick={e => e.stopPropagation()}>
                <input type="checkbox" aria-label={m.street} checked={picked.has(m.id)} onChange={() => tog(m.id)} /></label>}
              footer={<>
                <select className={'cst cst-' + (m.link_status ?? 'new')} aria-label={t('clients.statusFor')} value={m.link_status ?? ''}
                  onChange={e => setStatus(m, e.target.value || 'none')}>
                  <option value="">{t('cstatus.new')}</option>
                  {STATUSES.map(s => <option key={s} value={s}>{t(('cstatus.' + s) as Key)}</option>)}
                </select>
                <span className="muted small">{!m.matches && t('clients.manual')}</span>
                {m.property_id && <Link className="small" to={`/objects/${m.property_id}`}>{t('clients.openCard')}</Link>}
              </>} />
          ))}
        </div>
        {picked.size > 0 && (
          <div className="sendbar">
            <span>{t('clients.selected', { n: picked.size })}</span>
            <button className="primary" onClick={send}>{t('clients.send', { n: picked.size })}</button>
          </div>
        )}
      </section>
    </div>
  )
}
