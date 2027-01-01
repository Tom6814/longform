import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BookOpen, LockKeyhole } from 'lucide-react'
import { Button, Glass, Input } from 'glisse'
import 'glisse/styles.css'
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import './login.css'

function preferredDark() {
  const saved = localStorage.getItem('longform-theme')
  if (saved) return saved === 'dark'
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false
}

function safeNext() {
  const next = new URLSearchParams(location.search).get('next') || '/library'
  return next.startsWith('/') && !next.startsWith('//') ? next : '/library'
}

function Login() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const dark = preferredDark()
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.documentElement.dataset.palette = localStorage.getItem('longform-dark-palette') || 'slate'

  async function submit(e) {
    e.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ password, next: safeNext() }),
      })
      if (res.ok) {
        const data = await res.json()
        location.assign(data.next || '/library')
        return
      }
      setError(res.status === 401 ? 'Incorrect password.' : 'Could not sign in. Please try again.')
    } catch {
      setError('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="login-shell">
    <div className="login-aurora one" />
    <div className="login-aurora two" />
    <div className="login-aurora three" />
    <Glass className="login-card">
      <div className="login-mark"><BookOpen size={19} strokeWidth={1.7} /></div>
      <h1>Longform</h1>
      <p className="login-subtitle">Private reading library</p>
      <form onSubmit={submit}>
        <label htmlFor="password">Password</label>
        <Input id="password" type="password" value={password} onValueChange={value => { setPassword(value); setError('') }} icon={<LockKeyhole size={15} />} placeholder="Password" autoFocus autoComplete="current-password" />
        <div className="login-error" aria-live="polite">{error}</div>
        <Button className="login-submit" tint type="submit" loading={busy} disabled={!password}>Unlock library</Button>
      </form>
      <p className="login-foot">Quiet reading, kept personal.</p>
    </Glass>
  </main>
}

createRoot(document.getElementById('root')).render(<Login />)
