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

export default function App() {
  const loc = useLocation()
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
  if (me === undefined) return <div className="page">Загрузка…</div>
  if (me === null) return <Join onJoined={loadMe} />

  return (
    <>
      <header className="top">
        <strong>Estate Network</strong>
        <nav>
          <NavLink to="/objects">Мои объекты</NavLink>
          <NavLink to="/clients">Клиенты</NavLink>
          <NavLink to="/network">Сеть</NavLink>
        </nav>
        <span className="muted">{me.full_name} · {me.agency_name}</span>
        <button className="link" onClick={() => supabase.auth.signOut()}>Выйти</button>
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
