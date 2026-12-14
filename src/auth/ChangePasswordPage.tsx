import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { buttonClass, fieldClass } from '../components/ui'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n'
import type { Message } from '../i18n'
import { useAuth } from './AuthProvider'

const MIN_LENGTH = 8

export default function ChangePasswordPage() {
  const { mustChangePassword, refresh } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<Message | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const t = useT()

  if (done && !mustChangePassword) return <Navigate to="/planning" replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (password.length < MIN_LENGTH) {
      setError({ key: 'password.tooShort', params: { n: MIN_LENGTH } })
      return
    }
    if (password !== confirm) {
      setError({ key: 'password.mismatch' })
      return
    }
    setBusy(true)
    setError(null)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    const { error: markError } = updateError
      ? { error: null }
      : await supabase.rpc('mark_password_changed')
    if (updateError || markError) {
      setError({ key: 'password.failed' })
      setBusy(false)
      return
    }
    await refresh()
    setDone(true)
    setBusy(false)
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-3xl font-semibold">{t('password.title')}</h1>
      <p className="text-[var(--color-text-muted)]">
        {t('password.intro')}
      </p>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm text-[var(--color-text-muted)]">
          {t('password.new')}
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-[var(--color-text-muted)]">
          {t('password.confirm')}
          <input
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={fieldClass}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-[var(--color-danger)]">
            {t(error.key, error.params)}
          </p>
        )}
        <button type="submit" disabled={busy} className={buttonClass}>
          {t('common.save')}
        </button>
      </form>
    </main>
  )
}
