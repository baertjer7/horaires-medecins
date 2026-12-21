import { useState } from 'react'
import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import ChangePasswordPage from './auth/ChangePasswordPage'
import LoginPage from './auth/LoginPage'
import { RequireAuth, RequireRole } from './auth/RequireRole'
import ChunkErrorBoundary from './components/ChunkErrorBoundary'
import { AppLayout } from './components/Layout'
import AlertsPage from './features/admin/AlertsPage'
import DoctorsPage from './features/admin/DoctorsPage'
import JournalPage from './features/admin/JournalPage'
import ManagePage from './features/admin/ManagePage'
import SettingsPage from './features/admin/SettingsPage'
import ExchangesPage from './features/exchanges/ExchangesPage'
import CampaignsPage from './features/leave/CampaignsPage'
import LeaveValidationPage from './features/leave/LeaveValidationPage'
import MyCalendarPage from './features/leave/MyCalendarPage'
import PlanningPage from './features/planning/PlanningPage'
import StatsPage from './features/stats/StatsPage'
import { useT } from './i18n'

/** L'aide (textes des deux langues) reste hors du paquet principal. */
const HelpPage = lazy(() => import('./features/help/HelpPage'))

function Loading() {
  const t = useT()
  return <p className="px-4 py-12 text-center text-[var(--color-text-muted)]">{t('common.loading')}</p>
}

/** Gestion › Congés et campagnes : campagnes, puis validation des demandes. */
function LeaveAdminPage() {
  const t = useT()
  // Verrouiller ou rouvrir une campagne change tout de suite ce qui peut être décidé plus bas.
  const [version, setVersion] = useState(0)
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 pb-6">
      <header className="pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t('manage.leave')}</h1>
      </header>
      <CampaignsPage onChange={() => setVersion((v) => v + 1)} />
      <LeaveValidationPage campaignsVersion={version} />
    </div>
  )
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/connexion" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/mot-de-passe" element={<ChangePasswordPage />} />
        <Route element={<AppLayout />}>
          <Route path="/planning" element={<PlanningPage />} />
          <Route path="/echanges" element={<ExchangesPage />} />
          <Route path="/mes-conges" element={<MyCalendarPage />} />
          <Route
            path="/aide"
            element={
              <ChunkErrorBoundary>
                <Suspense fallback={<Loading />}>
                  <HelpPage />
                </Suspense>
              </ChunkErrorBoundary>
            }
          />
          <Route element={<RequireRole admin />}>
            <Route path="/gestion" element={<ManagePage />} />
            <Route path="/gestion/statistiques" element={<StatsPage />} />
            <Route path="/gestion/alertes" element={<AlertsPage />} />
            <Route path="/gestion/medecins" element={<DoctorsPage />} />
            <Route path="/gestion/reglages" element={<SettingsPage />} />
            <Route path="/gestion/conges" element={<LeaveAdminPage />} />
            <Route path="/gestion/journal" element={<JournalPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/planning" replace />} />
    </Routes>
  )
}
