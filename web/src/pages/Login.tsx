import { useState } from 'react'
import { supabase, authErrorMessage } from '../supabase'
import { LangSwitch, useI18n } from '../i18n'
import { Logo } from '../ui'

export const HERO = 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=1400&q=80&auto=format&fit=crop'

export function AuthShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n()
  return (
    <div className="auth">
      <div className="auth-hero" style={{ backgroundImage: `url(${HERO})` }}>
        <div className="auth-hero-in">
          <h2>{t('login.heroTitle')}</h2>
          <p>{t('login.heroText')}</p>
        </div>
      </div>
      <div className="auth-side">
        <div className="auth-top"><Logo size={36} /><LangSwitch /></div>
        {children}
      </div>
    </div>
  )
}

export default function Login() {
  const { t } = useI18n()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [msg, setMsg] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setMsg('')
    const { error } = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password })
    if (error) setMsg(authErrorMessage(error))
    else if (mode === 'up') setMsg(t('login.created'))
  }

  return (
    <AuthShell>
      <form className="auth-form" onSubmit={submit}>
        <h1>{mode === 'in' ? t('login.signIn') : t('login.signUp')}</h1>
        <p className="muted">{t('login.subtitle')}</p>
        <input type="email" placeholder={t('login.email')} value={email} onChange={e => setEmail(e.target.value)} required />
        <input type="password" placeholder={t('login.password')} value={password} onChange={e => setPassword(e.target.value)} required />
        <button className="primary big">{mode === 'in' ? t('login.signIn') : t('login.signUp')}</button>
        <button type="button" className="link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? t('login.toSignUp') : t('login.toSignIn')}
        </button>
        {msg && <p className="msg">{msg}</p>}
      </form>
    </AuthShell>
  )
}
