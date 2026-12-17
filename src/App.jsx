import { useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { MotionConfig, motion } from 'framer-motion'
import { useStore } from './lib/store.js'
import { applyPalette } from './lib/palettes.js'
import { can } from './lib/rbac.js'
import { ToastProvider } from './components/ui.jsx'
import Layout, { homeFor } from './components/Layout.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Pharmacist from './pages/Pharmacist.jsx'
import Inventory from './pages/Inventory.jsx'
import Scan from './pages/Scan.jsx'
import Network from './pages/Network.jsx'
import Reports from './pages/Reports.jsx'
import Alerts from './pages/Alerts.jsx'
import Security from './pages/Security.jsx'
import UsersPage from './pages/Users.jsx'
import Forbidden from './pages/Forbidden.jsx'
import Patient from './pages/Patient.jsx'
import Doctor from './pages/Doctor.jsx'
import Splash from './components/Splash.jsx'
import About from './pages/About.jsx'

// Route guard: RBAC enforced at the router level as well as in actions.
function Guard({ perm, children }) {
  const user = useStore((s) => s.session)
  return can(user, perm) ? children : <Forbidden perm={perm} />
}

export default function App() {
  const user = useStore((s) => s.session)
  const theme = useStore((s) => s.theme)
  const palette = useStore((s) => s.palette)
  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark') }, [theme])
  useEffect(() => { applyPalette(palette) }, [palette])
  return (
    <MotionConfig reducedMotion="user">
    <Splash />
    <ToastProvider>
      <HashRouter>
        {!user ? (
          <motion.div key="login" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.45 }}><Login /></motion.div>
        ) : (
          <motion.div key="app" initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={can(user, 'dashboard.view') ? <Dashboard /> : <Navigate to={homeFor(user)} replace />} />
              <Route path="doctor" element={<Guard perm="doctor.view"><Doctor /></Guard>} />
              <Route path="shop" element={<Guard perm="shop.use"><Patient /></Guard>} />
              <Route path="pharmacist" element={<Guard perm="pharmacist.view"><Pharmacist /></Guard>} />
              <Route path="inventory" element={<Guard perm="inventory.view"><Inventory /></Guard>} />
              <Route path="scan" element={<Guard perm="scan.use"><Scan /></Guard>} />
              <Route path="network" element={<Guard perm="network.view"><Network /></Guard>} />
              <Route path="reports" element={<Guard perm="reports.view"><Reports /></Guard>} />
              <Route path="alerts" element={<Guard perm="alerts.manage"><Alerts /></Guard>} />
              <Route path="security" element={<Guard perm="audit.view"><Security /></Guard>} />
              <Route path="users" element={<Guard perm="users.manage"><UsersPage /></Guard>} />
              <Route path="about" element={<Guard perm="about.view"><About /></Guard>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
          </motion.div>
        )}
      </HashRouter>
    </ToastProvider>
    </MotionConfig>
  )
}
