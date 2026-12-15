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
        `flex flex-1 items-center justify-center rounded-[var(--radius-md)] h-full min-h-12 px-1 text-sm lg:h-auto lg:min-h-0 lg:flex-none lg:py-2 lg:px-3 lg:justify-start lg:text-base ${
          isActive
            ? 'font-semibold text-[var(--color-accent)] lg:bg-[var(--color-surface)]'
            : 'text-[var(--color-text-muted)]'
        }`
      }
    >
      {/* Sur mobile, la pastille chevauche le coin du libellé sans prendre de place ; en ligne sur ordinateur. */}
      <span className="relative whitespace-nowrap">
        {tab.label}
        {tab.badge ? (
          <>
            <span
              aria-hidden="true"
              className="absolute -top-3.5 left-full -ml-1.5 min-w-4 rounded-full bg-[var(--color-badge)] px-1 text-center text-[10px] font-semibold leading-4 text-white lg:static lg:ml-2 lg:inline-block lg:min-w-5 lg:px-1.5 lg:text-xs lg:leading-5"
            >
              {tab.badge}
            </span>
            <span className="sr-only"> {t('nav.badge', { n: tab.badge })}</span>
          </>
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

  // Coque d'app : le document ne défile pas, seul <main> défile ; la barre d'onglets est hors du défilement.
  return (
    <div className="h-full lg:pl-[var(--sidebar-width)] print:h-auto">
      <main
        data-app-scroll
        className="h-full overflow-y-auto overscroll-contain pb-[calc(var(--nav-offset)+var(--space-6))] [-webkit-overflow-scrolling:touch] lg:pb-[var(--space-6)] print:h-auto print:overflow-visible print:pb-0"
      >
        {/* Mobile : FR | NL dans un bandeau discret en haut du contenu (la barre d'onglets n'a pas la place). */}
        <div className="flex items-center justify-end gap-1 px-4 pt-2 lg:hidden">
          {/* Cible tactile de 44 px ; NavLink pose aria-current sur la page d'aide. */}
          <NavLink
            to="/aide"
            aria-label={t('help.title')}
            className={({ isActive }) =>
              `flex min-h-11 min-w-11 items-center justify-center rounded-full text-base font-semibold text-[var(--color-accent)] active:opacity-60 ${
                isActive ? 'bg-[var(--color-surface)]' : ''
              }`
            }
          >
            ?
          </NavLink>
          <LanguageSwitch />
        </div>
        <Outlet />
      </main>
      <nav
        aria-label={t('nav.label')}
        data-app-nav
        className="fixed inset-x-0 bottom-0 z-10 flex h-[var(--nav-offset)] items-center gap-1 bg-[var(--color-surface)] px-2 pb-[var(--safe-bottom)] shadow-[var(--shadow-soft)] lg:inset-y-0 lg:right-auto lg:h-auto lg:pb-4 lg:w-[var(--sidebar-width)] lg:flex-col lg:items-stretch lg:justify-start lg:gap-1 lg:p-4"
      >
        {tabs.map((tab) => (
          <TabLink key={tab.to} tab={tab} />
        ))}
        {/* Sur mobile, l'aide est le « ? » du bandeau du haut. */}
        <NavLink
          to="/aide"
          className={({ isActive }) =>
            `mt-auto hidden items-center rounded-[var(--radius-md)] px-3 py-2 text-base lg:flex ${
              isActive ? 'font-semibold text-[var(--color-accent)] lg:bg-[var(--color-surface)]' : 'text-[var(--color-text-muted)]'
            }`
          }
        >
          {t('help.title')}
        </NavLink>
        <LanguageSwitch className="hidden lg:flex lg:px-3" />
      </nav>
    </div>
  )
}

/** Mise en page de l'app avec les pastilles tenues à jour. */
export function AppLayout() {
  return <Layout badges={useBadges()} />
}
