import { Routes, Route, Navigate } from 'react-router-dom'
import { useApp } from './lib/store.jsx'
import Layout from './components/Layout.jsx'
import LoginPage from './pages/LoginPage.jsx'
import UploadPage from './pages/UploadPage.jsx'
import ReviewPage from './pages/ReviewPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import ClientsPage from './pages/ClientsPage.jsx'
import RentabilidadePage from './pages/RentabilidadePage.jsx'

function PrivateRoute({ children }) {
  const { user } = useApp()
  return user ? children : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
        <Route index element={<Navigate to="/upload" replace />} />
        <Route path="upload"        element={<UploadPage />} />
        <Route path="review"        element={<ReviewPage />} />
        <Route path="dashboard"     element={<DashboardPage />} />
        <Route path="clients"       element={<ClientsPage />} />
        <Route path="rentabilidade" element={<RentabilidadePage />} />
      </Route>
    </Routes>
  )
}
