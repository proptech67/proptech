import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { APP_NAME, useI18n, type I18n, type Key } from './i18n'
import { DISTRICTS } from './supabase'

export function Logo({ size = 30, withName = true }: { size?: number; withName?: boolean }) {
  return (
    <span className="logo">
      <img src="/logo.svg" width={size} height={size} alt="" />
      {withName && <span className="logo-name">{APP_NAME}</span>}
    </span>
  )
}

/** Responsive image from an Unsplash-style URL (falls back to the URL as is) */
export function sized(url: string, w: number) {
  return url.includes('images.unsplash.com') ? url.replace(/([?&])w=\d+/, `$1w=${w}`) : url
}

export function Photo({ src, alt, w = 800 }: { src?: string | null; alt: string; w?: number }) {
  const { t } = useI18n()
  const [broken, setBroken] = useState(false)
  if (!src || broken) return <div className="photo-ph"><img src="/logo.svg" alt="" /><span>{t('card.noPhoto')}</span></div>
  return <img className="photo" src={sized(src, w)} alt={alt} loading="lazy" onError={() => setBroken(true)} />
}

export type Badge = { text: string; kind?: 'excl' | 'net' | 'mine' | 'agency' | 'fresh' | 'needs_check' | 'stale' | 'status' | 'gone' | 'new' }
export type Freshness = 'fresh' | 'needs_check' | 'stale'
export type OwnerStatus = 'unverified' | 'checking' | 'confirmed' | 'sold' | 'do_not_contact' | 'no_answer'

/** Freshness badge (fresh / needs check / stale) */
export function freshBadge(t: I18n['t'], f?: string | null): Badge[] {
  if (!f) return []
  return [{ text: t(('fresh.' + f) as Key), kind: f as Badge['kind'] }]
}
/** Owner status badge; nothing for the default "not checked" state */
export function statusBadge(t: I18n['t'], s?: string | null): Badge[] {
  if (!s || s === 'unverified') return []
  return [{ text: t(('status.' + s) as Key), kind: s === 'sold' || s === 'do_not_contact' ? 'gone' : 'status' }]
}

export type CardData = {
  photos?: string[] | null; price: number; rooms: number; area: number
  floor: number | null; floorsTotal: number | null; district: string; street: string; house?: string | null
  badges?: Badge[]
}

export function ListingCard({ d, to, footer, top, selected, onClick }: {
  d: CardData; to?: string; footer?: ReactNode; top?: ReactNode; selected?: boolean; onClick?: () => void
}) {
  const { t, usd, district, roomsLong, area } = useI18n()
  const title = `${d.street}${d.house ? `, ${d.house}` : ''}`
  const img = (
    <div className="lc-media">
      <Photo src={d.photos?.[0]} alt={title} w={640} />
      <div className="lc-badges">
        {d.badges?.map((b, i) => <span key={i} className={'badge ' + (b.kind ?? '')}>{b.text}</span>)}
      </div>
      {d.photos && d.photos.length > 1 && <span className="lc-count">{t('card.photos', { n: d.photos.length })}</span>}
      {top}
    </div>
  )
  const body = (
    <div className="lc-body">
      <div className="lc-price">{usd(d.price)}</div>
      <div className="lc-ppm">{d.area ? t('card.perM2', { p: usd(d.price / Number(d.area)) }) : ''}</div>
      <div className="lc-meta">
        {roomsLong(d.rooms)} · {area(d.area)}
        {d.floor != null && <> · {d.floorsTotal != null ? t('card.floor', { f: d.floor, t: d.floorsTotal }) : t('card.floorOnly', { f: d.floor })}</>}
      </div>
      <div className="lc-addr">{title}</div>
      <div className="lc-district">{district(d.district)}</div>
    </div>
  )
  return (
    <article className={'lcard' + (selected ? ' selected' : '')} onClick={onClick}>
      {to ? <Link to={to} className="lc-link">{img}{body}</Link> : <>{img}{body}</>}
      {footer && <div className="lc-foot" onClick={e => e.stopPropagation()}>{footer}</div>}
    </article>
  )
}

export function Gallery({ photos, alt }: { photos: string[]; alt: string }) {
  const { t } = useI18n()
  const [i, setI] = useState(0)
  if (!photos.length) return <div className="gallery"><div className="g-main"><Photo src={null} alt={alt} /></div></div>
  const k = Math.min(i, photos.length - 1)
  const go = (d: number) => setI((k + d + photos.length) % photos.length)
  return (
    <div className="gallery">
      <div className="g-main">
        <Photo src={photos[k]} alt={alt} w={1400} />
        {photos.length > 1 && <>
          <button className="g-nav prev" aria-label={t('detail.prevPhoto')} onClick={() => go(-1)}>‹</button>
          <button className="g-nav next" aria-label={t('detail.nextPhoto')} onClick={() => go(1)}>›</button>
          <span className="g-idx">{k + 1} / {photos.length}</span>
        </>}
      </div>
      {photos.length > 1 && (
        <div className="g-thumbs">
          {photos.map((p, j) => (
            <button key={j} className={'g-thumb' + (j === k ? ' on' : '')} onClick={() => setI(j)}>
              <img src={sized(p, 200)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export type Filters = { district: string; rooms: string; min: string; max: string; q: string }
export const emptyFilters: Filters = { district: '', rooms: '', min: '', max: '', q: '' }

export function applyFilters<T>(items: T[], f: Filters, pick: (x: T) => { district: string; rooms: number; price: number; text: string }) {
  const q = f.q.trim().toLowerCase()
  return items.filter(x => {
    const v = pick(x)
    if (f.district && v.district !== f.district) return false
    if (f.rooms && (f.rooms === '4' ? v.rooms < 4 : v.rooms !== Number(f.rooms))) return false
    if (f.min && v.price < Number(f.min)) return false
    if (f.max && v.price > Number(f.max)) return false
    if (q && !v.text.toLowerCase().includes(q)) return false
    return true
  })
}

export function FilterBar({ f, set, count }: { f: Filters; set: (f: Filters) => void; count: number }) {
  const { t, district } = useI18n()
  const dirty = JSON.stringify(f) !== JSON.stringify(emptyFilters)
  return (
    <div className="filterbar">
      <input className="fb-q" placeholder={t('filter.search')} value={f.q} onChange={e => set({ ...f, q: e.target.value })} />
      <select value={f.district} onChange={e => set({ ...f, district: e.target.value })}>
        <option value="">{t('filter.allDistricts')}</option>
        {DISTRICTS.map(d => <option key={d} value={d}>{district(d)}</option>)}
      </select>
      <div className="fb-rooms" role="group" aria-label={t('filter.rooms')}>
        {['', '1', '2', '3', '4'].map(r => (
          <button key={r} type="button" className={'chip' + (f.rooms === r ? ' on' : '')} onClick={() => set({ ...f, rooms: r })}>
            {r === '' ? t('filter.anyRooms') : r === '4' ? '4+' : r}
          </button>
        ))}
      </div>
      <input className="fb-price" inputMode="numeric" placeholder={t('filter.priceFrom')} value={f.min} onChange={e => set({ ...f, min: e.target.value.replace(/\D/g, '') })} />
      <input className="fb-price" inputMode="numeric" placeholder={t('filter.priceTo')} value={f.max} onChange={e => set({ ...f, max: e.target.value.replace(/\D/g, '') })} />
      <span className="fb-count">{t('filter.found', { n: count })}</span>
      {dirty && <button type="button" className="link" onClick={() => set(emptyFilters)}>{t('filter.reset')}</button>}
    </div>
  )
}
