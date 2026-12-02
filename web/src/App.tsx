import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase, rpc, type Me } from './supabase'
import Login from './pages/Login'
import Join from './pages/Join'
import Objects from './pages/Objects'
import ObjectDetail from './pages/ObjectDetail'
import Clients from './pages/Clients'
import Network from './pages/Network'
import Selection from './pages/Selection'
import { APP_NAME, LangSwitch, useI18n } from './i18n'

export default function App() {
  const loc = useLocation()
  const { t } = useI18n()
  const [session, setSession] = useState<Session | null>(null)
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const loadMe = () => rpc<Me | null>('me').then(setMe).catch(() => setMe(null))
  useEffect(() => { if (session) loadMe(); else setMe(undefined) }, [session])

  // Публичная подборка — без входа
  if (loc.pathname.startsWith('/s/')) return <Routes><Route path="/s/:token" element={<Selection />} /></Routes>
  if (!ready) return null
  if (!session) return <Login />
  if (me === undefined) return <div className="page">{t('common.loading')}</div>
  if (me === null) return <Join onJoined={loadMe} />

  return (
    <>
      <header className="top">
        <strong>{APP_NAME}</strong>
        <nav>
          <NavLink to="/objects">{t('nav.objects')}</NavLink>
          <NavLink to="/clients">{t('nav.clients')}</NavLink>
          <NavLink to="/network">{t('nav.network')}</NavLink>
        </nav>
        <span className="muted">{me.full_name} · {me.agency_name}</span>
        <LangSwitch />
        <button className="link" onClick={() => supabase.auth.signOut()}>{t('common.signOut')}</button>
      </header>
      <main className="page">
        <Routes>
          <Route path="/objects" element={<Objects />} />
          <Route path="/objects/:pid" element={<ObjectDetail />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/network" element={<Network />} />
          <Route path="*" element={<Navigate to="/objects" />} />
        </Routes>
      </main>
    </>
  )
}
