import { useState } from 'react'
import Field from '../components/Field.jsx'
import { backend } from '../lib/backend.js'

// The admin's login. Accounts are made in AWS CloudShell, never here (store-guide/going-live.md,
// step 4). Once this works the session changes, and AdminApp shows the admin.
export default function LoginForm() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    const { email, password } = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setError('')
    const { error } = await backend.auth.signIn.email({ email: email.trim().toLowerCase(), password })
    if (!error) return
    setBusy(false)
    if (error.code === 'INVALID_EMAIL_OR_PASSWORD') return setError('Wrong email or password.')
    console.error('Login failed.', error)
    setError(error.status === 429 ? 'Too many tries. Please wait a few minutes and try again.' : 'Login isn’t working right now. Please try again.')
  }

  return (
    <form className="form" onSubmit={submit}>
      <Field label="Email" type="email" name="email" autoComplete="username" required />
      <Field label="Password" type="password" name="password" autoComplete="current-password" required />
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn--wide" disabled={busy}>
        {busy ? 'Logging in…' : 'Log in'}
      </button>
    </form>
  )
}
