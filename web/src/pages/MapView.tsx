import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { rpc } from '../supabase'
import { useI18n, type Key } from '../i18n'

type Pt = { property_id: string; lat: number | null; lng: number | null; district: string; street: string; house: string
  rooms: number; area_m2: number; price_usd: number | null; exclusive: boolean; photo: string | null
  owner_status: string; freshness: string }

const COLOR: Record<string, string> = { fresh: '#0f9d76', needs_check: '#e5a50a', stale: '#d64545' }
const colorOf = (p: Pt) => (p.owner_status === 'sold' || p.owner_status === 'do_not_contact' ? '#8a94a0' : COLOR[p.freshness] ?? '#8a94a0')

export default function MapView() {
  const { t, usd, district, roomsLong, area, lang } = useI18n()
  const nav = useNavigate()
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const [pts, setPts] = useState<Pt[]>([])
  const [err, setErr] = useState('')

  useEffect(() => { rpc<Pt[]>('map_objects').then(setPts).catch(e => setErr(e.message)) }, [])

  useEffect(() => {
    if (!el.current || map.current) return
    map.current = L.map(el.current, { zoomControl: true }).setView([50.45, 30.52], 11)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map.current)
    layer.current = L.layerGroup().addTo(map.current)
    return () => { map.current?.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const g = layer.current, m = map.current
    if (!g || !m) return
    g.clearLayers()
    const ok = pts.filter(p => p.lat != null && p.lng != null)
    ok.forEach(p => {
      const mk = L.circleMarker([p.lat!, p.lng!], { radius: p.exclusive ? 10 : 8, color: '#fff', weight: 2,
        fillColor: colorOf(p), fillOpacity: 0.95 })
      const div = document.createElement('div')
      div.className = 'map-pop'
      const title = document.createElement('b'); title.textContent = usd(p.price_usd); div.appendChild(title)
      const l1 = document.createElement('div'); l1.textContent = `${roomsLong(p.rooms)} · ${area(p.area_m2)}`; div.appendChild(l1)
      const l2 = document.createElement('div'); l2.textContent = `${p.street}, ${p.house} · ${district(p.district)}`; div.appendChild(l2)
      const l3 = document.createElement('div'); l3.className = 'muted'
      l3.textContent = `${t(('fresh.' + p.freshness) as Key)}${p.owner_status !== 'unverified' ? ' · ' + t(('status.' + p.owner_status) as Key) : ''}`
      div.appendChild(l3)
      const a = document.createElement('a'); a.href = `/objects/${p.property_id}`; a.textContent = t('map.open')
      a.onclick = e => { e.preventDefault(); nav(`/objects/${p.property_id}`) }
      div.appendChild(a)
      mk.bindPopup(div)
      mk.bindTooltip(usd(p.price_usd))
      mk.addTo(g)
    })
    if (ok.length) m.fitBounds(L.latLngBounds(ok.map(p => [p.lat!, p.lng!] as [number, number])).pad(0.15))
  }, [pts, lang])

  return (
    <>
      <div className="pagehead">
        <div>
          <h1>{t('map.title')}</h1>
          <p className="muted">{t('map.hint')}</p>
        </div>
        <div className="map-legend">
          {(['fresh', 'needs_check', 'stale'] as const).map(f => <span key={f}><i style={{ background: COLOR[f] }} />{t(('fresh.' + f) as Key)}</span>)}
          <span><i style={{ background: '#8a94a0' }} />{t('status.sold')} / {t('status.do_not_contact')}</span>
        </div>
      </div>
      {err && <p className="msg err">{err}</p>}
      <div ref={el} className="mapbox" />
    </>
  )
}
