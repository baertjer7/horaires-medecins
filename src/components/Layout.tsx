import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { useBadges } from '../features/notifications/useBadges'

export interface Badges {
  planning?: number
  echanges?: number
  conges?: number
  gestion?: number
}

interface Tab {
  to: string
  label: string
  badge?: number
}

function TabLink({ tab }: { tab: Tab }) {
  return (
    <NavLink
      to={tab.to}
      className={({ isActive }) =>
        `relative flex flex-1 items-center justify-center gap-2 rounded-[var(--radius-md)] px-3 py-2 text-sm lg:flex-none lg:justify-start lg:text-base ${
          isActive
            ? 'font-semibold text-[var(--color-accent)] lg:bg-[var(--color-surface)]'
            : 'text-[var(--color-text-muted)]'
        }`
      }
    >
      {tab.label}
      {tab.badge ? (
        <span
          aria-label={`${tab.badge} à traiter`}
          className="min-w-5 rounded-full bg-[var(--color-badge)] px-1.5 text-center text-xs font-semibold leading-5 text-white"
        >
          {tab.badge}
        </span>
      ) : null}
    </NavLink>
  )
}

export default function Layout({ badges = {} }: { badges?: Badges }) {
  const { isAdmin } = useAuth()
  const tabs: Tab[] = [
    { to: '/planning', label: 'Planning', badge: badges.planning },
    { to: '/echanges', label: 'Échanges', badge: badges.echanges },
    { to: '/mes-conges', label: 'Mes congés', badge: badges.conges },
    ...(isAdmin ? [{ to: '/gestion', label: 'Gestion', badge: badges.gestion }] : []),
  ]

  return (
    <div className="min-h-screen lg:pl-[var(--sidebar-width)]">
      <main className="pb-[calc(var(--nav-height)+var(--space-4))] lg:pb-0">
        <Outlet />
      </main>
      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-10 flex h-[var(--nav-height)] items-center gap-1 bg-[var(--color-surface)] px-2 shadow-[var(--shadow-soft)] lg:inset-y-0 lg:right-auto lg:h-auto lg:w-[var(--sidebar-width)] lg:flex-col lg:items-stretch lg:justify-start lg:gap-1 lg:p-4"
      >
        {tabs.map((t) => (
          <TabLink key={t.to} tab={t} />
        ))}
      </nav>
    </div>
  )
}

/** Mise en page de l'app avec les pastilles tenues à jour. */
export function AppLayout() {
  return <Layout badges={useBadges()} />
}
