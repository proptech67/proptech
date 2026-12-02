import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { rpc, DISTRICTS } from '../supabase'
import { useI18n } from '../i18n'
import { ListingCard, FilterBar, applyFilters, emptyFilters, freshBadge, statusBadge } from '../ui'
import type { Pt } from './MapView'

const MapView = lazy(() => import('./MapView'))   // Leaflet loads only when the Map view is opened

type Obj = {
  object_id: string; property_id: string; district: string; street: string; house: string
  floor: number | null; floors_total: number | null; rooms: number; area_m2: number; my_price: number
  exclusive: boolean; published: boolean; owner_name: string | null; owner_phone: string | null
  portal_listings: number; active_listings: number; portal_min_price: number | null
  portal_max_price: number | null; days_on_market: number | null; photos: string[] | null
  owner_status: string; freshness: string; portal_sources: number
}
type AddResult = { object_id: string; matched: boolean; confidence: number | null; already_in_my_base: boolean
  portal_listings: number; active_listings: number; property_id: string }

const empty = { district: DISTRICTS[0], street: '', house: '', floor: '', floors_total: '', rooms: '2',
  area: '', price: '', exclusive: false, owner_name: '', owner_phone: '', notes: '', photos: '' }

export const parsePhotos = (s: string) => s.split(/\s+/).map(x => x.trim()).filter(x => /^https:\/\//.test(x))

export default function Objects() {
  const { t, usd, usdRange, district, rooms } = useI18n()
  const [sp, setSp] = useSearchParams()
  const view = sp.get('view') === 'map' ? 'map' : 'list'
  const setView = (v: 'list' | 'map') => setSp(v === 'map' ? { view: 'map' } : {}, { replace: true })
  const [pts, setPts] = useState<Pt[] | null>(null)
  const [mapErr, setMapErr] = useState('')
  const [list, setList] = useState<Obj[]>([])
  const [f, setF] = useState(empty)
  const [res, setRes] = useState<AddResult | null>(null)
  const [err, setErr] = useState('')
  const [csv, setCsv] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [showCsv, setShowCsv] = useState(false)
  const [flt, setFlt] = useState(emptyFilters)
  const [loaded, setLoaded] = useState(false)

  const load = () => rpc<Obj[]>('my_objects').then(l => { setList(l); setLoaded(true) }).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])
  useEffect(() => { if (view === 'map' && !pts) rpc<Pt[]>('map_objects').then(setPts).catch(e => setMapErr(e.message)) }, [view])
  const dupText = (o: Obj) => t('dup.badge', { n: o.portal_sources, r: usdRange(o.portal_min_price, o.portal_max_price) })

  const shown = useMemo(() => applyFilters(list, flt, o => ({ district: o.district, rooms: o.rooms, price: o.my_price,
    text: `${o.street} ${o.house} ${o.district} ${district(o.district)}` })), [list, flt, district])
  // Map view = the same filtered list, placed by coordinates
  const shownPts = useMemo(() => {
    const byId = new Map((pts ?? []).map(p => [p.property_id, p]))
    return shown.flatMap(o => { const p = byId.get(o.property_id); return p ? [{ ...p, price_usd: o.my_price }] : [] })
  }, [pts, shown])
  // Same object on several portals: badge "on 3 portals · $210–225k"

  const num = (s: string) => (s === '' ? null : Number(s))
  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setRes(null)
    try {
      const r = await rpc<AddResult>('add_object', {
        p_district: f.district, p_street: f.street, p_house: f.house, p_floor: num(f.floor),
        p_floors_total: num(f.floors_total), p_rooms: Number(f.rooms), p_area: Number(f.area),
        p_price: Number(f.price), p_exclusive: f.exclusive, p_owner_name: f.owner_name || null,
        p_owner_phone: f.owner_phone || null, p_notes: f.notes || null })
      const photos = parsePhotos(f.photos)
      if (photos.length) await rpc('set_object_photos', { p_object_id: r.object_id, p_photos: photos })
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
      } catch (e) { setErr(t('objects.csvRowError', { line, msg: (e as Error).message })); break }
    }
    setCsv(''); load(); if (ok) setRes(null); alert(t('objects.csvDone', { n: ok }))
  }

  async function toggle(o: Obj) {
    try { await rpc('publish_object', { p_object_id: o.object_id, p_published: !o.published }); load() }
    catch (e) { setErr((e as Error).message) }
  }

  return (
    <>
      <div className="pagehead">
        <h1>{t('objects.listTitle', { n: list.length })}</h1>
        <div className="actions">
          <button className="ghost" onClick={() => setShowCsv(!showCsv)}>{t('objects.csvToggle')}</button>
          <button className="primary" onClick={() => setShowAdd(!showAdd)}>{t('objects.addToggle')}</button>
        </div>
      </div>

      {showAdd && (
        <section className="panel">
          <h2>{t('objects.addTitle')}</h2>
          <form onSubmit={add} className="formgrid">
            <select value={f.district} onChange={e => setF({ ...f, district: e.target.value })}>
              {DISTRICTS.map(d => <option key={d} value={d}>{district(d)}</option>)}
            </select>
            <input className="span2" placeholder={t('objects.street')} value={f.street} onChange={e => setF({ ...f, street: e.target.value })} required />
            <input placeholder={t('objects.house')} value={f.house} onChange={e => setF({ ...f, house: e.target.value })} required />
            <input placeholder={t('objects.floor')} value={f.floor} onChange={e => setF({ ...f, floor: e.target.value })} />
            <input placeholder={t('objects.floorsTotal')} value={f.floors_total} onChange={e => setF({ ...f, floors_total: e.target.value })} />
            <select value={f.rooms} onChange={e => setF({ ...f, rooms: e.target.value })}>
              {[1, 2, 3, 4, 5].map(r => <option key={r} value={r}>{rooms(r)}</option>)}
            </select>
            <input placeholder={t('objects.area')} value={f.area} onChange={e => setF({ ...f, area: e.target.value })} required />
            <input placeholder={t('objects.price')} value={f.price} onChange={e => setF({ ...f, price: e.target.value })} required />
            <input placeholder={t('objects.owner')} value={f.owner_name} onChange={e => setF({ ...f, owner_name: e.target.value })} />
            <input placeholder={t('objects.ownerPhone')} value={f.owner_phone} onChange={e => setF({ ...f, owner_phone: e.target.value })} />
            <input placeholder={t('objects.notes')} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
            <textarea className="span4" rows={2} placeholder={t('objects.photos')} value={f.photos} onChange={e => setF({ ...f, photos: e.target.value })} />
            <label className="check span2"><input type="checkbox" checked={f.exclusive} onChange={e => setF({ ...f, exclusive: e.target.checked })} /> {t('objects.exclusive')}</label>
            <button className="primary span2">{t('objects.add')}</button>
          </form>
          <p className="muted small">{t('objects.ownerPrivate')}</p>
          {res && (
            <div className={'result ' + (res.matched ? 'ok' : '')}>
              {res.already_in_my_base ? t('objects.already')
                : res.matched
                  ? <>{t('objects.matched', { n: res.portal_listings, a: res.active_listings, c: Math.round((res.confidence ?? 0) * 100) })} <Link to={`/objects/${res.property_id}`}>{t('objects.history')}</Link></>
                  : t('objects.new')}
            </div>
          )}
        </section>
      )}
      {showCsv && (
        <section className="panel">
          <p className="muted small">{t('objects.csvFormat')}</p>
          <textarea rows={4} value={csv} onChange={e => setCsv(e.target.value)} />
          <button className="primary" onClick={importCsv} type="button">{t('objects.csvImport')}</button>
        </section>
      )}
      {err && <p className="msg err">{err}</p>}

      <div className="listbar">
        <FilterBar f={flt} set={setFlt} count={shown.length} />
        <div className="seg" role="group" aria-label={t('view.label')}>
          <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>☰ {t('view.list')}</button>
          <button type="button" className={view === 'map' ? 'on' : ''} aria-pressed={view === 'map'} onClick={() => setView('map')}>⌖ {t('view.map')}</button>
        </div>
      </div>
      {loaded && list.length === 0 && <p className="empty">{t('objects.empty')}</p>}
      {list.length > 0 && shown.length === 0 && <p className="empty">{t('objects.noResults')}</p>}
      {view === 'map' && (pts
        ? <Suspense fallback={<p className="loading">{t('common.loading')}</p>}><MapView points={shownPts} err={mapErr} /></Suspense>
        : mapErr ? <p className="msg err">{mapErr}</p> : <p className="loading">{t('common.loading')}</p>)}
      {view === 'list' && <div className="cards">
        {shown.map(o => (
          <ListingCard key={o.object_id} to={`/objects/${o.property_id}`}
            d={{ photos: o.photos, price: o.my_price, rooms: o.rooms, area: o.area_m2, floor: o.floor, floorsTotal: o.floors_total,
              district: o.district, street: o.street, house: o.house,
              badges: [...(o.exclusive ? [{ text: t('badge.exclusive'), kind: 'excl' as const }] : []),
                ...(o.published ? [{ text: t('badge.network'), kind: 'net' as const }] : []),
                ...freshBadge(t, o.freshness), ...statusBadge(t, o.owner_status)] }}
            footer={<>
              <span className="muted small">
                {o.portal_sources > 1
                  ? <span className="pill dup" title={t('detail.onPortals', { n: o.portal_listings })}>{dupText(o)}</span>
                  : o.portal_listings ? <>{t('objects.portalsShort', { a: o.active_listings, n: o.portal_listings })}
                    {o.portal_min_price != null && <> · {usd(o.portal_min_price)}</>}</> : t('objects.notOnPortals')}
                {o.days_on_market != null && <> · {t('objects.daysOnMarket', { n: o.days_on_market })}</>}
              </span>
              {o.exclusive && <button className={o.published ? 'ghost small' : 'primary small'} onClick={() => toggle(o)}>
                {o.published ? t('objects.unpublish') : t('objects.publish')}</button>}
            </>} />
        ))}
      </div>}
    </>
  )
}
