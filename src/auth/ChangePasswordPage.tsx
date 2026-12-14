import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { buttonClass, fieldClass } from '../components/ui'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthProvider'

const MIN_LENGTH = 8

export default function ChangePasswordPage() {
  const { mustChangePassword, refresh } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  if (done && !mustChangePassword) return <Navigate to="/planning" replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (password.length < MIN_LENGTH) {
      setError(`Le mot de passe doit contenir au moins ${MIN_LENGTH} caractères`)
      return
    }
    if (password !== confirm) {
      setError('Les deux mots de passe ne correspondent pas')
      return
    }
    setBusy(true)
    setError(null)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    const { error: markError } = updateError
      ? { error: null }
      : await supabase.rpc('mark_password_changed')
    if (updateError || markError) {
      setError('Impossible de changer le mot de passe pour le moment. Réessayez.')
      setBusy(false)
      return
    }
    await refresh()
    setDone(true)
    setBusy(false)
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-3xl font-semibold">Nouveau mot de passe</h1>
      <p className="text-[var(--color-text-muted)]">
        Pour votre sécurité, choisissez un mot de passe personnel.
      </p>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm text-[var(--color-text-muted)]">
          Nouveau mot de passe
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-[var(--color-text-muted)]">
          Confirmer le mot de passe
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
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={buttonClass}>
          Enregistrer
        </button>
      </form>
    </main>
  )
}
