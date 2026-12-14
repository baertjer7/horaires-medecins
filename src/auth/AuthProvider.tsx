import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Doctor } from '../domain/types'
import { getMyDoctor } from '../lib/api/doctors'
import { supabase } from '../lib/supabase'

interface AuthValue {
  doctor: Doctor | null
  isAdmin: boolean
  mustChangePassword: boolean
  loading: boolean
  signIn(email: string, password: string): Promise<string | null>
  signOut(): Promise<void>
  /** Relit le profil du médecin connecté (après changement de mot de passe). */
  refresh(): Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [doctor, setDoctor] = useState<Doctor | null>(null)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) {
      setDoctor(null)
      setMustChangePassword(false)
      return
    }
    try {
      const me = await getMyDoctor()
      if (me) {
        const { mustChangePassword: must, ...rest } = me
        setDoctor(rest)
        setMustChangePassword(must)
      } else {
        setDoctor(null)
        setMustChangePassword(false)
      }
    } catch {
      setDoctor(null)
      setMustChangePassword(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    refresh().finally(() => {
      if (active) setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setDoctor(null)
        setMustChangePassword(false)
      }
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [refresh])

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        return error.message === 'Invalid login credentials'
          ? 'E-mail ou mot de passe incorrect'
          : `Connexion impossible pour le moment. Réessayez dans un instant. (détail : ${error.message})`
      }
      await refresh()
      return null
    },
    [refresh],
  )

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setDoctor(null)
    setMustChangePassword(false)
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      doctor,
      isAdmin: doctor?.role === 'admin1' || doctor?.role === 'admin2',
      mustChangePassword,
      loading,
      signIn,
      signOut,
      refresh,
    }),
    [doctor, mustChangePassword, loading, signIn, signOut, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return ctx
}
