import { HashRouter } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { configMissing } from './lib/config'
import AppRoutes from './routes'

export default function App() {
  // En production seulement : les tests et le développement utilisent des valeurs de repli.
  if (import.meta.env.PROD && configMissing()) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-3 p-6">
        <h1 className="text-2xl font-semibold">Application mal configurée</h1>
        <p role="alert" className="text-[var(--color-text-muted)]">
          Cette version a été publiée sans l'adresse du projet Supabase. Contactez l'administrateur : les variables
          VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY doivent être renseignées dans GitHub avant la publication.
        </p>
      </main>
    )
  }
  return (
    <HashRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </HashRouter>
  )
}
