import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { useBadges } from '../features/notifications/useBadges'
import { useT } from '../i18n'
import LanguageSwitch from '../i18n/LanguageSwitch'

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
  const t = useT()
  return (
    <NavLink
      to={tab.to}
      className={({ isActive }) =>
        `flex flex-auto items-center justify-center whitespace-nowrap rounded-[var(--radius-md)] px-1 py-2 text-[13px] lg:flex-none lg:justify-start lg:gap-2 lg:px-3 lg:text-base ${
          isActive
            ? 'font-semibold text-[var(--color-accent)] lg:bg-[var(--color-surface)]'
            : 'text-[var(--color-text-muted)]'
        }`
      }
    >
      {/* Sur mobile, la pastille chevauche le coin du libellé sans prendre de place (4 onglets + FR | NL sur 360 px). */}
      <span className="relative">
        {tab.label}
        {tab.badge ? (
          <span
            aria-label={t('nav.badge', { n: tab.badge })}
            className="absolute -top-3.5 left-full -ml-1 min-w-4 rounded-full bg-[var(--color-badge)] px-1 text-center text-[10px] font-semibold leading-4 text-white lg:static lg:ml-2 lg:inline-block lg:min-w-5 lg:px-1.5 lg:text-xs lg:leading-5"
          >
            {tab.badge}
          </span>
        ) : null}
      </span>
    </NavLink>
  )
}

export default function Layout({ badges = {} }: { badges?: Badges }) {
  const { isAdmin } = useAuth()
  const t = useT()
  const tabs: Tab[] = [
    { to: '/planning', label: t('nav.planning'), badge: badges.planning },
    { to: '/echanges', label: t('nav.exchanges'), badge: badges.echanges },
    { to: '/mes-conges', label: t('nav.leave'), badge: badges.conges },
    ...(isAdmin ? [{ to: '/gestion', label: t('nav.manage'), badge: badges.gestion }] : []),
  ]

  return (
    <div className="min-h-screen lg:pl-[var(--sidebar-width)]">
      <main className="pb-[calc(var(--nav-height)+var(--space-4))] lg:pb-0">
        <Outlet />
      </main>
      <nav
        aria-label={t('nav.label')}
        className="fixed inset-x-0 bottom-0 z-10 flex h-[var(--nav-height)] items-center gap-0.5 bg-[var(--color-surface)] px-1 shadow-[var(--shadow-soft)] lg:inset-y-0 lg:right-auto lg:h-auto lg:w-[var(--sidebar-width)] lg:flex-col lg:items-stretch lg:justify-start lg:gap-1 lg:p-4"
      >
        {tabs.map((tab) => (
          <TabLink key={tab.to} tab={tab} />
        ))}
        <LanguageSwitch className="shrink-0 lg:mt-auto lg:px-3" />
      </nav>
    </div>
  )
}

/** Mise en page de l'app avec les pastilles tenues à jour. */
export function AppLayout() {
  return <Layout badges={useBadges()} />
}
