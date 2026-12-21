import clsx from 'clsx'
import { AutoInstallPrompt } from './InstallPrompt'
import {
  CalendarDays, CheckSquare, ClipboardList, Handshake, History, Menu, Plus, Settings, UserRound, Users, Mic2,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { usePendingCounts, useRefs, useSupportCount } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Logo } from './domain'

interface Item { to: string; label: string; icon: ReactNode; badge?: number; show: boolean }

export function useNavItems() {
  const { isAdmin, ministryIds } = useAuth()
  const refs = useRefs()
  const counts = usePendingCounts(isAdmin)
  const myTypes = (refs.data?.supportTypes ?? []).filter((s) => s.active && ministryIds.includes(s.ministry_id)).map((s) => s.id)
  const supportMember = myTypes.length > 0
  const supportCount = useSupportCount(myTypes)
  const approvals = (counts.data?.events ?? 0) + (counts.data?.changes ?? 0)
  const items: Item[] = [
    { to: '/', label: 'Agenda', icon: <CalendarDays className="size-5" />, show: true },
    { to: '/minhas', label: 'Meus pedidos', icon: <ClipboardList className="size-5" />, show: true },
    { to: '/aprovacoes', label: 'Aprovações', icon: <CheckSquare className="size-5" />, badge: approvals, show: isAdmin },
    { to: '/apoios', label: 'Apoios', icon: <Handshake className="size-5" />, badge: supportCount.data, show: isAdmin || supportMember },
    { to: '/escala', label: 'Escala', icon: <Mic2 className="size-5" />, show: isAdmin },
    { to: '/usuarios', label: 'Usuários', icon: <Users className="size-5" />, badge: counts.data?.users, show: isAdmin },
    { to: '/historico', label: 'Histórico', icon: <History className="size-5" />, show: isAdmin },
    { to: '/config', label: 'Configurações', icon: <Settings className="size-5" />, show: isAdmin },
    { to: '/perfil', label: 'Meu perfil', icon: <UserRound className="size-5" />, show: true },
  ]
  const visible = items.filter((i) => i.show)
  // 4ª posição da barra do celular: Aprovações (admin), Apoios (ministério de apoio) ou Perfil
  const fourthTo = isAdmin ? '/aprovacoes' : supportMember ? '/apoios' : '/perfil'
  const fourth = visible.find((i) => i.to === fourthTo) ?? null
  const more = visible.filter((i) => !['/', '/minhas', fourthTo].includes(i.to))
  return { items: visible, more, fourth, isAdmin, counts: counts.data }
}

function Badge({ n }: { n?: number }) {
  if (!n) return null
  return (
    <span className="absolute -top-1 -right-2 min-w-5 rounded-full bg-danger px-1 text-center text-xs font-semibold leading-5 text-white dark:text-black">
      {n > 99 ? '99+' : n}
    </span>
  )
}

export function Layout() {
  const { items, more, fourth, isAdmin } = useNavItems()
  const loc = useLocation()
  const hideNav = /^\/(solicitar|evento\/[^/]+\/editar)/.test(loc.pathname)
  const moreBadge = more.reduce((n, i) => n + (i.badge ?? 0), 0)
  const moreActive = loc.pathname.startsWith('/mais') || more.some((i) => loc.pathname.startsWith(i.to))

  const tab = (to: string, label: string, icon: ReactNode, badge?: number, active?: boolean) => (
    <NavLink
      to={to}
      end={to === '/'}
      viewTransition
      className={({ isActive }) => clsx('group flex min-h-14 flex-1 flex-col items-center gap-0.5 pt-1.5 pb-1.5 text-xs font-medium', (active ?? isActive) ? 'is-active text-accent' : 'text-muted')}
    >
      <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-[.is-active]:bg-tint-strong"><span className="relative">{icon}<Badge n={badge} /></span></span>
      {label}
    </NavLink>
  )

  return (
    <div className="min-h-dvh md:flex">
      {/* Menu lateral (computador) */}
      <aside className="vt-side sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface px-3 py-5 md:flex">
        <div className="mb-6 px-3"><Logo className="h-9" /></div>
        <NavLink to="/solicitar" className="mb-4 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-accent font-medium text-accent-ink">
          <Plus className="size-5" /> {isAdmin ? 'Novo evento' : 'Solicitar data'}
        </NavLink>
        <nav className="flex flex-col gap-0.5">
          {items.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === '/'} viewTransition
              className={({ isActive }) => clsx('flex h-10 items-center gap-3 rounded-xl px-3 text-sm', isActive ? 'bg-tint-strong font-medium text-accent' : 'text-muted hover:bg-surface-2 hover:text-ink')}>
              <span className="relative">{i.icon}<Badge n={i.badge} /></span>
              {i.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <main className={clsx('min-w-0 flex-1 md:pb-10', hideNav ? 'pb-6' : 'pb-24')}>
        <Outlet />
      </main>

      <AutoInstallPrompt />

      {/* Barra inferior (celular) */}
      <nav className={clsx('vt-nav pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur md:hidden', hideNav && 'hidden')}>
        <div className="flex items-end">
          {tab('/', 'Agenda', <CalendarDays className="size-6" />)}
          {tab('/minhas', 'Pedidos', <ClipboardList className="size-6" />)}
          <NavLink to="/solicitar" className="flex flex-1 flex-col items-center pb-1.5" aria-label="Solicitar">
            <span className="-mt-5 flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-ink shadow-lg ring-4 ring-bg">
              <Plus className="size-7" />
            </span>
            <span className="mt-0.5 text-xs font-medium text-muted">{isAdmin ? 'Novo' : 'Solicitar'}</span>
          </NavLink>
          {fourth ? tab(fourth.to, fourth.to === '/perfil' ? 'Perfil' : fourth.label, <span className="[&>svg]:size-6">{fourth.icon}</span>, fourth.badge) : <span className="flex-1" />}
          {tab('/mais', 'Mais', <Menu className="size-6" />, moreBadge, moreActive)}
        </div>
      </nav>
    </div>
  )
}

/** Cabeçalho das páginas */
export function PageHeader({ title, subtitle, back, actions, wide }: { title: ReactNode; subtitle?: ReactNode; back?: ReactNode; actions?: ReactNode; wide?: boolean }) {
  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
      <div className={clsx('mx-auto flex min-h-14 items-center gap-2 px-4 py-2', wide ? 'max-w-6xl' : 'max-w-3xl')}>
        {back}
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display font-medium text-[22px] leading-[1.2] md:text-2xl">{title}</h1>
          {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
        </div>
        {actions}
      </div>
    </header>
  )
}

export function Page({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return <div className={clsx('mx-auto px-4 pt-4', wide ? 'max-w-6xl' : 'max-w-3xl', className)}>{children}</div>
}
