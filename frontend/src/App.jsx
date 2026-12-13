import { lazy, Suspense, useState } from 'react'
import { AuthProvider, useAuth } from './auth/AuthContext'
import LandingPage from './pages/LandingPage'
import { useTaskRoute } from './sections'
import HandbookLoader from './components/HandbookLoader'

// Everything behind sign-in loads on demand, so a first visit to the landing page
// downloads only the landing page (the dashboards pull in react-markdown etc.).
const LoginPage = lazy(() => import('./pages/LoginPage'))
const Navbar = lazy(() => import('./components/Navbar'))
const BackendStatus = lazy(() => import('./components/BackendStatus'))
const MenteeDashboard = lazy(() => import('./dashboards/MenteeDashboard'))
const MentorDashboard = lazy(() => import('./dashboards/MentorDashboard'))
const AdminDashboard = lazy(() => import('./dashboards/AdminDashboard'))
const TaskDetail = lazy(() => import('./pages/TaskDetail'))

const loadingScreen = <div className="landing"><HandbookLoader label="Opening the handbook" full /></div>

function Shell() {
  const { user, loading } = useAuth()
  const [showLogin, setShowLogin] = useState(false)
  const taskId = useTaskRoute()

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
      <div className="landing min-h-screen">
        <Navbar />
        <main className="mx-auto max-w-6xl px-5 py-8">
          {/* The workspace stays mounted under a task page, so the chat and board keep their state. */}
          <div hidden={!!taskId}><Dashboard /></div>
          {taskId && <TaskDetail key={taskId} id={taskId} />}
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
