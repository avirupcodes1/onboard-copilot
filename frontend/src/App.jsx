import { lazy, Suspense, useState } from 'react'
import { AuthProvider, useAuth } from './auth/AuthContext'
import LandingPage from './pages/LandingPage'

// Everything behind sign-in loads on demand, so a first visit to the landing page
// downloads only the landing page (the dashboards pull in react-markdown etc.).
const LoginPage = lazy(() => import('./pages/LoginPage'))
const Navbar = lazy(() => import('./components/Navbar'))
const BackendStatus = lazy(() => import('./components/BackendStatus'))
const MenteeDashboard = lazy(() => import('./dashboards/MenteeDashboard'))
const MentorDashboard = lazy(() => import('./dashboards/MentorDashboard'))
const AdminDashboard = lazy(() => import('./dashboards/AdminDashboard'))

const loadingScreen = <div className="p-16 text-center text-sm text-slate-400">Loading…</div>

function Shell() {
  const { user, loading } = useAuth()
  const [showLogin, setShowLogin] = useState(false)

  if (loading) return loadingScreen

  if (!user) {
    return showLogin ? (
      <Suspense fallback={loadingScreen}>
        <LoginPage onBack={() => setShowLogin(false)} />
      </Suspense>
    ) : (
      <LandingPage onGetStarted={() => setShowLogin(true)} />
    )
  }

  const Dashboard =
    user.role === 'admin' ? AdminDashboard : user.role === 'mentor' ? MentorDashboard : MenteeDashboard

  return (
    <Suspense fallback={loadingScreen}>
      <div className="min-h-screen">
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 py-6">
          <Dashboard />
          <BackendStatus />
        </main>
      </div>
    </Suspense>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  )
}
