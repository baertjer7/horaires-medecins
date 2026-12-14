import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'

/** Exige une session ; renvoie vers /mot-de-passe tant que le mot de passe initial n'est pas changé. */
export function RequireAuth() {
  const { doctor, loading, mustChangePassword } = useAuth()
  const { pathname } = useLocation()
  if (loading) return null
  if (!doctor) return <Navigate to="/connexion" replace />
  if (mustChangePassword && pathname !== '/mot-de-passe') {
    return <Navigate to="/mot-de-passe" replace />
  }
  return <Outlet />
}

/** `<RequireRole admin>` : un utilisateur simple est renvoyé vers /planning. */
export function RequireRole({ admin }: { admin?: boolean }) {
  const { isAdmin, loading } = useAuth()
  if (loading) return null
  if (admin && !isAdmin) return <Navigate to="/planning" replace />
  return <Outlet />
}
