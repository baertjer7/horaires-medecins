import { Navigate, Route, Routes } from 'react-router-dom'
import ChangePasswordPage from './auth/ChangePasswordPage'
import LoginPage from './auth/LoginPage'
import { RequireAuth, RequireRole } from './auth/RequireRole'
import { AppLayout } from './components/Layout'
import AlertsPage from './features/admin/AlertsPage'
import DoctorsPage from './features/admin/DoctorsPage'
import SettingsPage from './features/admin/SettingsPage'
import ExchangesPage from './features/exchanges/ExchangesPage'
import CampaignsPage from './features/leave/CampaignsPage'
import LeaveValidationPage from './features/leave/LeaveValidationPage'
import MyCalendarPage from './features/leave/MyCalendarPage'
import PlanningPage from './features/planning/PlanningPage'
import PrintPage from './features/planning/PrintPage'
import StatsPage from './features/stats/StatsPage'

// Pages provisoires : remplacées par les vraies pages dans les tâches suivantes.
function Placeholder({ title }: { title: string }) {
  return <h1 className="p-6 text-2xl font-semibold">{title}</h1>
}

/** Gestion › Congés et campagnes : campagnes, puis validation des demandes. */
function LeaveAdminPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 pb-6">
      <header className="pt-11">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">Congés et campagnes</h1>
      </header>
      <CampaignsPage />
      <LeaveValidationPage />
    </div>
  )
}

const adminPages: [string, string][] = [
  ['journal', 'Journal et export'],
]

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/connexion" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/mot-de-passe" element={<ChangePasswordPage />} />
        <Route path="/imprimer/:year/:month" element={<PrintPage />} />
        <Route element={<AppLayout />}>
          <Route path="/planning" element={<PlanningPage />} />
          <Route path="/echanges" element={<ExchangesPage />} />
          <Route path="/mes-conges" element={<MyCalendarPage />} />
          <Route element={<RequireRole admin />}>
            <Route path="/gestion" element={<Placeholder title="Gestion" />} />
            {adminPages.map(([path, title]) => (
              <Route key={path} path={`/gestion/${path}`} element={<Placeholder title={title} />} />
            ))}
            <Route path="/gestion/statistiques" element={<StatsPage />} />
            <Route path="/gestion/alertes" element={<AlertsPage />} />
            <Route path="/gestion/medecins" element={<DoctorsPage />} />
            <Route path="/gestion/reglages" element={<SettingsPage />} />
            <Route path="/gestion/conges" element={<LeaveAdminPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/planning" replace />} />
    </Routes>
  )
}
