import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { buttonClass, fieldClass } from '../components/ui'
import { useT } from '../i18n'
import type { Message } from '../i18n'
import LanguageSwitch from '../i18n/LanguageSwitch'
import { useAuth } from './AuthProvider'

export default function LoginPage() {
  const { doctor, loading, mustChangePassword, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<Message | null>(null)
  const [busy, setBusy] = useState(false)
  const t = useT()

  if (!loading && doctor) {
    return <Navigate to={mustChangePassword ? '/mot-de-passe' : '/planning'} replace />
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(await signIn(email.trim(), password))
    setBusy(false)
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">{t('login.title')}</h1>
        <LanguageSwitch />
      </div>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm text-[var(--color-text-muted)]">
          {t('login.email')}
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-[var(--color-text-muted)]">
          {t('login.password')}
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={fieldClass}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-[var(--color-danger)]">
            {t(error.key, error.params)}
          </p>
        )}
        <button type="submit" disabled={busy} className={buttonClass}>
          {t('login.submit')}
        </button>
        <p className="text-center text-sm text-[var(--color-text-muted)]">
          {t('login.forgot')}
        </p>
      </form>
    </main>
  )
}
