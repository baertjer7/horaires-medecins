import { Navigate, Route, Routes } from 'react-router-dom'
import ChangePasswordPage from './auth/ChangePasswordPage'
import LoginPage from './auth/LoginPage'
import { RequireAuth, RequireRole } from './auth/RequireRole'
import { AppLayout } from './components/Layout'
import DoctorsPage from './features/admin/DoctorsPage'
import ExchangesPage from './features/exchanges/ExchangesPage'
import PlanningPage from './features/planning/PlanningPage'

// Pages provisoires : remplacées par les vraies pages dans les tâches suivantes.
function Placeholder({ title }: { title: string }) {
  return <h1 className="p-6 text-2xl font-semibold">{title}</h1>
}

const adminPages: [string, string][] = [
  ['statistiques', 'Statistiques'],
  ['conges', 'Congés et campagnes'],
  ['alertes', 'Alertes'],
  ['reglages', 'Réglages'],
  ['journal', 'Journal et export'],
]

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/connexion" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/mot-de-passe" element={<ChangePasswordPage />} />
        <Route path="/imprimer/:year/:month" element={<Placeholder title="Impression" />} />
        <Route element={<AppLayout />}>
          <Route path="/planning" element={<PlanningPage />} />
          <Route path="/echanges" element={<ExchangesPage />} />
          <Route path="/mes-conges" element={<Placeholder title="Mes congés" />} />
          <Route element={<RequireRole admin />}>
            <Route path="/gestion" element={<Placeholder title="Gestion" />} />
            {adminPages.map(([path, title]) => (
              <Route key={path} path={`/gestion/${path}`} element={<Placeholder title={title} />} />
            ))}
            <Route path="/gestion/medecins" element={<DoctorsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/planning" replace />} />
    </Routes>
  )
}
