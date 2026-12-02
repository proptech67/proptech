import { useState } from 'react'
import { supabase } from '../supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [msg, setMsg] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setMsg('')
    const { error } = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password })
    if (error) setMsg(error.message)
    else if (mode === 'up') setMsg('Аккаунт создан. Если включено подтверждение email — проверьте почту.')
  }

  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <h1>Estate Network</h1>
        <p className="muted">Прототип для агентств Киева</p>
        <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
        <input type="password" placeholder="Пароль (от 6 символов)" value={password} onChange={e => setPassword(e.target.value)} required />
        <button>{mode === 'in' ? 'Войти' : 'Создать аккаунт'}</button>
        <button type="button" className="link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'Нет аккаунта? Регистрация' : 'Уже есть аккаунт? Войти'}
        </button>
        {msg && <p className="msg">{msg}</p>}
      </form>
    </div>
  )
}
