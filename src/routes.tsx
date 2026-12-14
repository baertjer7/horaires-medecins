import { Navigate, Route, Routes } from 'react-router-dom'

function ConnexionPage() {
  // Placeholder, remplacé par la vraie page de connexion (Task 10).
  return <h1 className="p-6 text-2xl font-semibold">Connexion</h1>
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/connexion" element={<ConnexionPage />} />
      <Route path="*" element={<Navigate to="/connexion" replace />} />
    </Routes>
  )
}
