import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { rpc } from '../supabase'
import { useI18n } from '../i18n'
import { Gallery, freshBadge, statusBadge } from '../ui'
import type { Key } from '../i18n'
import { parsePhotos } from './Objects'

type Hist = { price_usd: number; at: string }
type Listing = { source: string; url: string; price_usd: number; status: string; first_seen: string
  last_seen: string; removed_at: string | null; history: Hist[] }
type MyObj = { id: string; price_usd: number; exclusive: boolean; published: boolean; owner_name: string | null
  owner_phone: string | null; notes: string | null; photos: string[] | null; created_at: string }
type Details = { property: { district: string; street: string; house: string; floor: number; floors_total: number
  rooms: number; area_m2: number }; my_object: MyObj | null; listings: Listing[]; portal_contacts_available: number
  reveals_left_today: number; owner_status: string; freshness: string; verified_at: string | null
  i_requested: boolean; can_reveal: boolean; i_revealed: boolean }
type Outbox = { token: string; created_at: string; answered: boolean }

export default function ObjectDetail() {
  const { pid } = useParams()
  const { t, usd, date: d, district, source, num } = useI18n()
  const [x, setX] = useState<Details | null>(null)
  const [phones, setPhones] = useState<{ phone: string; source: string }[] | null>(null)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(false)
  const [photoText, setPhotoText] = useState('')
  const [outbox, setOutbox] = useState<Outbox[]>([])
  const [callMsg, setCallMsg] = useState('')

  const load = () => rpc<Details>('object_details', { p_property_id: pid }).then(v => {
    setX(v)
    if (v.i_requested) rpc<Outbox[]>('demo_outbox', { p_property_id: pid }).then(setOutbox).catch(() => setOutbox([]))
  }).catch(e => setErr(e.message))
  useEffect(() => { load() }, [pid])

  async function reveal() {
    setErr('')
    try {
      const r = await rpc<{ phones: { phone: string; source: string }[] }>('reveal_phone', { p_property_id: pid })
      setPhones(r.phones); load()
    } catch (e) { setErr((e as Error).message) }
  }
  async function requestContact() {
    setErr('')
    try { await rpc('request_contact', { p_property_id: pid }); load() } catch (e) { setErr((e as Error).message) }
  }
  async function call(outcome: 'actual' | 'sold' | 'price_changed') {
    setErr(''); setCallMsg('')
    let price: number | null = null
    if (outcome === 'price_changed') {
      const v = prompt(t('owner.pricePrompt'))
      if (!v || !Number(v.replace(/\D/g, ''))) return
      price = Number(v.replace(/\D/g, ''))
    }
    try { await rpc('report_call', { p_property_id: pid, p_outcome: outcome, p_price: price }); setCallMsg(t('owner.callSaved')); load() }
    catch (e) { setErr((e as Error).message) }
  }
  async function savePhotos() {
    if (!x?.my_object) return
    try { await rpc('set_object_photos', { p_object_id: x.my_object.id, p_photos: parsePhotos(photoText) }); setEditing(false); load() }
    catch (e) { setErr((e as Error).message) }
  }
  async function togglePublish() {
    if (!x?.my_object) return
    try { await rpc('publish_object', { p_object_id: x.my_object.id, p_published: !x.my_object.published }); load() }
    catch (e) { setErr((e as Error).message) }
  }

  if (err && !x) return <div className="panel"><p className="msg err">{err}</p><Link to="/objects">{t('detail.back')}</Link></div>
  if (!x) return <p className="loading">{t('common.loading')}</p>
  const p = x.property, o = x.my_object
  const price = o?.price_usd ?? x.listings.find(l => l.status === 'active')?.price_usd ?? null
  const photos = o?.photos ?? []
  return (
    <div className="detail">
      <Link to="/objects" className="crumb">{t('detail.back')}</Link>
      <div className="detail-head">
        <div>
          <h1>{t('detail.titleFlat', { rooms: p.rooms, area: num(p.area_m2) })}</h1>
          <p className="addr">{p.street}, {p.house} · {district(p.district)}</p>
        </div>
        <div className="detail-badges">
          {o?.exclusive && <span className="badge excl">{t('badge.exclusive')}</span>}
          {o?.published && <span className="badge net">{t('badge.network')}</span>}
          {[...freshBadge(t, x.freshness), ...statusBadge(t, x.owner_status)].map((b, i) => <span key={i} className={'badge ' + b.kind}>{b.text}</span>)}
        </div>
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <Gallery photos={photos} alt={`${p.street}, ${p.house}`} />
          {o && (editing
            ? <div className="panel">
                <textarea rows={4} placeholder={t('objects.photos')} value={photoText} onChange={e => setPhotoText(e.target.value)} />
                <div className="row-end">
                  <button className="ghost" onClick={() => setEditing(false)}>{t('common.cancel')}</button>
                  <button className="primary" onClick={savePhotos}>{t('common.save')}</button>
                </div>
              </div>
            : <button className="link" onClick={() => { setPhotoText(photos.join('\n')); setEditing(true) }}>{t('detail.editPhotos')}</button>)}

          <section className="panel">
            <h2>{t('facts.title')}</h2>
            <dl className="facts">
              <dt>{t('facts.rooms')}</dt><dd>{p.rooms}</dd>
              <dt>{t('facts.area')}</dt><dd>{t('unit.area', { n: num(p.area_m2) })}</dd>
              <dt>{t('facts.floor')}</dt><dd>{p.floor ?? '?'} / {p.floors_total ?? '?'}</dd>
              <dt>{t('facts.district')}</dt><dd>{district(p.district)}</dd>
              <dt>{t('facts.address')}</dt><dd>{p.street}, {p.house}</dd>
              {price != null && <><dt>{t('facts.pricePerM2')}</dt><dd>{usd(price / Number(p.area_m2))}</dd></>}
              {o && <><dt>{t('facts.added')}</dt><dd>{d(o.created_at)}</dd></>}
            </dl>
            {o?.notes && <p><b>{t('detail.notes')}:</b> {o.notes}</p>}
          </section>

          <section className="panel">
            <h2>{t('detail.onPortals', { n: x.listings.length })}</h2>
            {x.listings.length > 1 && <p><Link to={`/duplicates/${pid}`}>{t('detail.duplicates')}</Link></p>}
            {x.listings.length === 0 && <p className="muted">{t('detail.notOnPortals')}</p>}
            {x.listings.length > 0 && (
              <div className="tablewrap"><table>
                <thead><tr><th>{t('detail.thPortal')}</th><th>{t('detail.thPriceNow')}</th><th>{t('detail.thHistory')}</th><th>{t('detail.thStatus')}</th><th>{t('detail.thFirstSeen')}</th></tr></thead>
                <tbody>
                  {x.listings.map((l, i) => (
                    <tr key={i}>
                      <td><b>{source(l.source)}</b></td>
                      <td>{usd(l.price_usd)}</td>
                      <td className="small">{l.history.map(h => `${usd(h.price_usd)} (${d(h.at)})`).join(' → ')}</td>
                      <td>{l.status === 'active' ? <span className="pill ok">{t('detail.active')}</span> : <span className="pill">{t('detail.removed', { d: l.removed_at ? d(l.removed_at) : '' }).trim()}</span>}</td>
                      <td>{d(l.first_seen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </section>
        </div>

        <aside className="detail-side">
          <div className="pricebox">
            {o && <div className="muted small">{t('detail.yourPrice')}</div>}
            <div className="bigprice">{usd(price)}</div>
            {price != null && <div className="muted">{t('card.perM2', { p: usd(price / Number(p.area_m2)) })}</div>}
            {o?.exclusive && <button className={o.published ? 'ghost full' : 'primary full'} onClick={togglePublish}>
              {o.published ? t('objects.unpublish') : t('objects.publish')}</button>}
          </div>
          {o?.owner_name || o?.owner_phone ? (
            <div className="sidebox">
              <h3>{t('detail.owner')}</h3>
              <p><b>{o.owner_name}</b><br />{o.owner_phone}</p>
            </div>
          ) : null}
          {(x.listings.length > 0 || x.portal_contacts_available > 0 || phones || x.owner_status !== 'unverified') && <div className="sidebox">
            <h3>{t('owner.title')}</h3>
            <p><span className={'pill st-' + x.owner_status}>{t(('status.' + x.owner_status) as Key)}</span>
              {x.verified_at && <span className="muted small"> · {t('owner.checkedAt', { d: d(x.verified_at) })}</span>}</p>
            {phones
              ? <ul className="plain">{phones.map((ph, i) => <li key={i}><b className="phone">{ph.phone}</b> <span className="muted">({source(ph.source)})</span></li>)}</ul>
              : x.owner_status === 'confirmed'
                ? (x.can_reveal
                    ? <button className="primary full" onClick={reveal}>{t('detail.reveal', { n: x.reveals_left_today })}</button>
                    : <p className="muted">{t('owner.confirmedNoConsent')}</p>)
                : x.owner_status === 'checking'
                  ? <p className="muted">{t('owner.checkingHint')}</p>
                  : x.owner_status === 'sold' ? <p className="muted">{t('owner.soldHint')}</p>
                  : x.owner_status === 'do_not_contact' ? <p className="muted">{t('owner.dncHint')}</p>
                  : x.owner_status === 'no_answer'
                    ? <><p className="muted">{t('owner.noAnswerHint')}</p>
                        <ul className="plain">{x.listings.filter(l => l.status === 'active').map((l, i) =>
                          <li key={i}><a href={l.url} target="_blank" rel="noreferrer">{source(l.source)} ↗</a></li>)}</ul></>
                    : x.portal_contacts_available > 0
                      ? <><button className="primary full" onClick={requestContact}>{t('owner.request')}</button>
                          <p className="muted small">{t('owner.requestHint')}</p></>
                      : <p className="muted">{t('detail.noContacts')}</p>}
            {outbox.slice(0, 1).map(m => (
              <div key={m.token} className="demo-sms">
                <a href={`/o/${m.token}`} target="_blank" rel="noreferrer">{t('owner.simulate')}</a>
                <div className="muted small">{t('owner.simulateNote')}</div>
              </div>
            ))}
            {(phones || x.i_revealed) && x.owner_status !== 'sold' && x.owner_status !== 'do_not_contact' && (
              <div className="calltap">
                <div className="small">{t('owner.callTitle')}</div>
                <div className="row">
                  <button className="ghost small" onClick={() => call('actual')}>{t('owner.callActual')}</button>
                  <button className="ghost small" onClick={() => call('sold')}>{t('owner.callSold')}</button>
                  <button className="ghost small" onClick={() => call('price_changed')}>{t('owner.callPrice')}</button>
                </div>
                {callMsg && <div className="muted small">{callMsg}</div>}
              </div>
            )}
            <p className="muted small">{t('detail.revealLogged')}</p>
          </div>}
          {err && <p className="msg err">{err}</p>}
        </aside>
      </div>
    </div>
  )
}
