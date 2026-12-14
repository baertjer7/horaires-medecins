import { HashRouter } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { I18nProvider, useT } from './i18n'
import { configMissing } from './lib/config'
import AppRoutes from './routes'

function Misconfigured() {
  const t = useT()
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-3 p-6">
      <h1 className="text-2xl font-semibold">{t('app.misconfigured.title')}</h1>
      <p role="alert" className="text-[var(--color-text-muted)]">
        {t('app.misconfigured.body')}
      </p>
    </main>
  )
}

export default function App() {
  return (
    <I18nProvider>
      {/* En production seulement : les tests et le développement utilisent des valeurs de repli. */}
      {import.meta.env.PROD && configMissing() ? (
        <Misconfigured />
      ) : (
        <HashRouter>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </HashRouter>
      )}
    </I18nProvider>
  )
}
