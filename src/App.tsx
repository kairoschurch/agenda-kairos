import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { PageLoading } from './components/ui'
import { useAuth } from './lib/auth'
import { Agenda } from './pages/Agenda'
import { Privacy, Terms } from './pages/Legal'
import { Login } from './pages/Login'
import { Onboarding, Waiting } from './pages/Onboarding'

const NewRequest = lazy(() => import('./pages/NewRequest').then((m) => ({ default: m.NewRequest })))
const EventDetail = lazy(() => import('./pages/EventDetail').then((m) => ({ default: m.EventDetail })))
const EditEvent = lazy(() => import('./pages/EditEvent').then((m) => ({ default: m.EditEvent })))
const MyRequests = lazy(() => import('./pages/Lists').then((m) => ({ default: m.MyRequests })))
const Approvals = lazy(() => import('./pages/Lists').then((m) => ({ default: m.Approvals })))
const Supports = lazy(() => import('./pages/Lists').then((m) => ({ default: m.Supports })))
const Users = lazy(() => import('./pages/Users').then((m) => ({ default: m.Users })))
const History = lazy(() => import('./pages/History').then((m) => ({ default: m.History })))
const People = lazy(() => import('./pages/People').then((m) => ({ default: m.People })))
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })))
const Marks = lazy(() => import('./pages/Marks').then((m) => ({ default: m.Marks })))
const Profile = lazy(() => import('./pages/Profile').then((m) => ({ default: m.Profile })))
const More = lazy(() => import('./pages/Profile').then((m) => ({ default: m.More })))

function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth()
  return isAdmin ? <>{children}</> : <Navigate to="/" replace />
}

export default function App() {
  const { loading, session, profile } = useAuth()

  // Páginas públicas (exigidas pelo Google para o login)
  const path = window.location.pathname.replace(/\/$/, '')
  if (path === '/privacidade') return <Privacy />
  if (path === '/termos') return <Terms />

  if (loading) {
    return <div className="flex min-h-dvh items-center justify-center bg-bg"><PageLoading /></div>
  }
  if (!session) return <Login />
  if (!profile) return <div className="flex min-h-dvh items-center justify-center"><PageLoading /></div>
  if (!profile.onboarded && profile.status === 'pendente') return <Onboarding />
  if (profile.status !== 'ativo') return <Waiting />

  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Agenda />} />
            <Route path="solicitar" element={<NewRequest />} />
            <Route path="evento/:id" element={<EventDetail />} />
            <Route path="evento/:id/editar" element={<EditEvent />} />
            <Route path="minhas" element={<MyRequests />} />
            <Route path="apoios" element={<Supports />} />
            <Route path="perfil" element={<Profile />} />
            <Route path="mais" element={<More />} />
            <Route path="aprovacoes" element={<AdminOnly><Approvals /></AdminOnly>} />
            <Route path="usuarios" element={<AdminOnly><Users /></AdminOnly>} />
            <Route path="historico" element={<AdminOnly><History /></AdminOnly>} />
            <Route path="escala" element={<AdminOnly><People /></AdminOnly>} />
            <Route path="config" element={<AdminOnly><SettingsPage /></AdminOnly>} />
            <Route path="config/datas" element={<AdminOnly><Marks /></AdminOnly>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
