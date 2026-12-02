import { Suspense, lazy, useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase, rpc, type Me } from './supabase'
import Login from './pages/Login'
import Join from './pages/Join'
import Objects from './pages/Objects'
import ObjectDetail from './pages/ObjectDetail'
import Clients from './pages/Clients'
import Network from './pages/Network'
import Selection from './pages/Selection'
import OwnerConfirm from './pages/OwnerConfirm'
import Admin from './pages/Admin'
import Duplicates, { DuplicatesList } from './pages/Duplicates'
import { LangSwitch, useI18n } from './i18n'
import { Logo } from './ui'

const MapView = lazy(() => import('./pages/MapView'))   // Leaflet loads only on the map screen

export default function App() {
  const loc = useLocation()
  const { t } = useI18n()
  const [session, setSession] = useState<Session | null>(null)
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  const [ready, setReady] = useState(false)
  const [meErr, setMeErr] = useState('')
  const [admin, setAdmin] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const loadMe = () => {
    setMeErr('')
    return Promise.all([rpc<Me | null>('me'), rpc<boolean>('is_platform_admin').catch(() => false)])
      .then(([m, a]) => { setAdmin(!!a); setMe(m) }).catch(e => setMeErr((e as Error).message))
  }
  useEffect(() => { if (session) loadMe(); else setMe(undefined) }, [session])

  // Публичные страницы — без входа: подборка клиенту и ответ собственника
  if (loc.pathname.startsWith('/s/')) return <Routes><Route path="/s/:token" element={<Selection />} /></Routes>
  if (loc.pathname.startsWith('/o/')) return <Routes><Route path="/o/:token" element={<OwnerConfirm />} /></Routes>
  if (!ready) return null
  if (!session) return <Login />
  if (meErr) return <div className="page loading"><p className="msg err">{meErr}</p><button className="primary" onClick={loadMe}>↻</button></div>
  if (me === undefined) return <div className="page loading">{t('common.loading')}</div>
  // Команда платформы: отдельный флаг, не роль в агентстве
  if (admin && (me === null || loc.pathname.startsWith('/admin'))) return (
    <>
      <header className="top">
        <div className="top-in">
          <Link to="/admin" className="brand"><Logo /></Link>
          <nav><NavLink to="/admin">{t('admin.title')}</NavLink>{me && <NavLink to="/objects">{t('nav.objects')}</NavLink>}</nav>
          <div className="top-right">
            <LangSwitch />
            <button className="link" onClick={() => supabase.auth.signOut()}>{t('common.signOut')}</button>
          </div>
        </div>
      </header>
      <main className="page"><Routes><Route path="*" element={<Admin />} /></Routes></main>
      {loc.pathname.startsWith('/admin') ? null : <Navigate to="/admin" />}
    </>
  )
  if (me === null) return <Join onJoined={loadMe} />

  return (
    <>
      <header className="top">
        <div className="top-in">
          <Link to="/objects" className="brand"><Logo /></Link>
          <nav>
            <NavLink to="/objects" end>{t('nav.objects')}</NavLink>
            <NavLink to="/map">{t('nav.map')}</NavLink>
            <NavLink to="/duplicates">{t('nav.duplicates')}</NavLink>
            <NavLink to="/clients">{t('nav.clients')}</NavLink>
            <NavLink to="/network">{t('nav.network')}</NavLink>
          </nav>
          <div className="top-right">
            <span className="who"><b>{me.full_name}</b><span>{me.agency_name}</span></span>
            <LangSwitch />
            <button className="link" onClick={() => supabase.auth.signOut()}>{t('common.signOut')}</button>
          </div>
        </div>
      </header>
      <main className="page">
        <Routes>
          <Route path="/objects" element={<Objects />} />
          <Route path="/objects/:pid" element={<ObjectDetail />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/network" element={<Network />} />
          <Route path="/map" element={<Suspense fallback={<p className="loading">{t('common.loading')}</p>}><MapView /></Suspense>} />
          <Route path="/duplicates" element={<DuplicatesList />} />
          <Route path="/duplicates/:pid" element={<Duplicates />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<Navigate to="/objects" />} />
        </Routes>
      </main>
    </>
  )
}
