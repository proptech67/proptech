import { useState } from 'react'
import { supabase, authErrorMessage } from '../supabase'
import { APP_NAME, LangSwitch, useI18n } from '../i18n'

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
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <div className="langbar"><LangSwitch /></div>
        <h1>{APP_NAME}</h1>
        <p className="muted">{t('login.subtitle')}</p>
        <input type="email" placeholder={t('login.email')} value={email} onChange={e => setEmail(e.target.value)} required />
        <input type="password" placeholder={t('login.password')} value={password} onChange={e => setPassword(e.target.value)} required />
        <button>{mode === 'in' ? t('login.signIn') : t('login.signUp')}</button>
        <button type="button" className="link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? t('login.toSignUp') : t('login.toSignIn')}
        </button>
        {msg && <p className="msg">{msg}</p>}
      </form>
    </div>
  )
}
