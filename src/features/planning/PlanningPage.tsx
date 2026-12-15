import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { CSSProperties, TouchEvent } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { detectAlerts, withoutDismissed } from '../../domain/alerts'
import { addDays, datesOfMonth } from '../../domain/calendar'
import { colorVar, todayIso } from '../../domain/doctors'
import type { HourGift } from '../../domain/gifts'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Desideratum, Doctor, LeaveRequest, Settings } from '../../domain/types'
import AnchoredPopover from '../../components/AnchoredPopover'
import NewRequestForm from '../exchanges/NewRequestForm'
import FillMode from '../fill/FillMode'
import { listDismissedSignatures } from '../../lib/api/alerts'
import { listDoctors } from '../../lib/api/doctors'
import { listAcceptedGifts } from '../../lib/api/gifts'
import { getAllDesiderata, getMyDesiderata, getValidatedLeaves } from '../../lib/api/leave'
import { getMonth } from '../../lib/api/months'
import type { MonthInfo } from '../../lib/api/months'
import { getAssignments } from '../../lib/api/planning'
import { listRates } from '../../lib/api/rates'
import { getSettings } from '../../lib/api/settings'
import { sharePdf } from '../../lib/sharePdf'
import { monthNames, useLang, useT } from '../../i18n'
import type { MessageKey } from '../../i18n'
import MonthGrid from './MonthGrid'
import type { EmptyPost } from './MonthGrid'

interface YearMonth {
  year: number
  month: number
}

interface MonthData {
  key: string
  info: MonthInfo
  /**
   * Postes du mois, plus le jour qui précède et celui qui suit (alertes à cheval sur deux mois).
   * `null` : mois non visible (en préparation, pour un utilisateur).
   */
  assignments: Assignment[] | null
  /** Congés validés (de tous) sur la même période. */
  leaves: LeaveRequest[]
  /** Desiderata : tous pour un admin, les siens pour un utilisateur. */
  desiderata: Desideratum[]
  /** Signatures des alertes retirées par un admin. */
  dismissed: Set<string>
  /** Dons d'heures acceptés (les siens ; tous pour un admin) sur la même période. */
  gifts: HourGift[]
}

const EMPTY_MONTH_EXTRAS = {
  leaves: [] as LeaveRequest[],
  desiderata: [] as Desideratum[],
  dismissed: new Set<string>(),
  gifts: [] as HourGift[],
}

const keyOf = ({ year, month }: YearMonth) => `${year}-${month}`

function shift({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

function currentMonth(): YearMonth {
  const t = todayIso()
  return { year: Number(t.slice(0, 4)), month: Number(t.slice(5, 7)) }
}

/** Mois demandé par `?mois=AAAA-MM` (lien des alertes), sinon le mois en cours. */
function monthFromParam(param: string | null): YearMonth {
  const m = param?.match(/^(\d{4})-(0[1-9]|1[0-2])$/)
  return m ? { year: Number(m[1]), month: Number(m[2]) } : currentMonth()
}

function statusKey(info: MonthInfo): MessageKey {
  if (info.status === 'preparation') return 'month.preparation'
  if (info.status === 'publie') return 'month.published'
  return info.correctedAfterClose ? 'month.correctedAfterClose' : 'month.closed'
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const chevronClass =
  'flex h-9 w-9 items-center justify-center rounded-full text-[var(--color-accent)] transition-colors hover:bg-[var(--color-surface)] active:opacity-60'

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
      />
    </svg>
  )
}

function Spinner() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 animate-spin" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
      <path d="M12 3a9 9 0 019 9" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 15V4M8 8l4-4 4 4M6 11H5a1 1 0 00-1 1v7a1 1 0 001 1h14a1 1 0 001-1v-7a1 1 0 00-1-1h-1" />
    </svg>
  )
}

/** Petite barre flottante : médecins colorés (pastille + nom) et « Tout effacer ». */
function HighlightBar({
  doctors,
  onRemove,
  onClear,
}: {
  doctors: Doctor[]
  onRemove(id: string): void
  onClear(): void
}) {
  const t = useT()
  const ref = useRef<HTMLElement>(null)
  // Le bas de page se garde au-dessus de la barre, même quand elle passe sur plusieurs lignes :
  // sa hauteur réelle est publiée dans `--floating-stack-offset` (le thème garde une valeur de repli).
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement
    const publish = () => root.style.setProperty('--floating-stack-offset', `${el.getBoundingClientRect().height + 12}px`)
    publish()
    if (typeof ResizeObserver === 'undefined') return () => root.style.removeProperty('--floating-stack-offset')
    const observer = new ResizeObserver(publish)
    observer.observe(el)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--floating-stack-offset')
    }
  }, [])
  return (
    <section
      ref={ref}
      data-app-floating
      aria-label={t('planning.highlighted')}
      className="fixed inset-x-3 bottom-[calc(var(--nav-offset)+var(--space-2))] z-20 flex items-center gap-2 rounded-[22px] bg-[var(--color-bar)] py-1.5 pl-2 pr-1.5 shadow-[var(--shadow-soft)] [backdrop-filter:var(--blur-bar)] lg:bottom-[var(--space-4)] lg:left-[calc(var(--sidebar-width)+var(--space-4))] lg:right-[var(--space-4)] lg:mx-auto lg:max-w-2xl"
    >
      <ul className="flex min-w-0 flex-1 flex-wrap gap-1">
        {doctors.map((d) => (
          <li key={d.id} className="min-w-0">
            <button
              type="button"
              title={t('planning.removeHighlight', { name: d.shortName })}
              onClick={() => onRemove(d.id)}
              className="flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] active:opacity-60"
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full bg-[var(--dot-color)]"
                style={{ '--dot-color': colorVar(d.color) } as CSSProperties}
              />
              {d.shortName}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onClear}
        className="shrink-0 rounded-full px-3 py-1 text-[13px] font-medium text-[var(--color-accent)] active:opacity-60"
      >
        {t('planning.clearHighlights')}
      </button>
    </section>
  )
}

/** Marge basse du contenu : au-dessus de la barre des médecins mis en avant (le reste vient de <main>). */
const PAGE_BOTTOM = ['', 'pb-[var(--floating-stack-offset)]']

export default function PlanningPage() {
  const { doctor: me, isAdmin } = useAuth()
  const { lang } = useLang()
  const t = useT()
  const [searchParams] = useSearchParams()
  const monthParam = searchParams.get('mois')
  const [ym, setYm] = useState<YearMonth>(() => monthFromParam(monthParam))
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [data, setData] = useState<MonthData | null>(null)
  const [error, setError] = useState<MessageKey | null>(null)
  const [highlighted, setHighlighted] = useState<Set<string>>(() => new Set(me ? [me.id] : []))
  const [editing, setEditing] = useState(false)
  /** Poste à soi touché, s'il peut s'échanger : la bulle « Échanger / Céder » s'ouvre contre sa case. */
  const [requesting, setRequesting] = useState<{ assignment: Assignment; anchor: HTMLElement } | null>(null)
  /** La demande est partie : la bulle affiche « Demande envoyée ✓ » puis se ferme. */
  const [requestSent, setRequestSent] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState(false)
  const bubbleTitleId = useId()
  const touchStart = useRef<{ x: number; y: number } | null>(null)

  // Le médecin connecté peut n'être connu qu'après l'ouverture de l'écran : il est alors coloré à son arrivée.
  const myId = me?.id ?? null
  useEffect(() => {
    if (myId) setHighlighted((prev) => (prev.has(myId) ? prev : new Set(prev).add(myId)))
  }, [myId])

  // Un lien vers un autre mois (alertes) change le mois affiché.
  useEffect(() => {
    if (!monthParam) return
    const target = monthFromParam(monthParam)
    setYm((prev) => (keyOf(prev) === keyOf(target) ? prev : target))
  }, [monthParam])

  useEffect(() => {
    let active = true
    listDoctors()
      .then((list) => active && setDoctors(list))
      .catch(() => active && setError('planning.loadError'))
    // Réglages indisponibles : les valeurs par défaut suffisent pour afficher la grille.
    getSettings()
      .then((s) => active && setSettings(s))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    const key = keyOf(ym)
    const dates = datesOfMonth(ym.year, ym.month)
    setError(null)
    setExportError(false)
    setRequesting(null)
    ;(async () => {
      const info = await getMonth(ym.year, ym.month)
      const visible = isAdmin || info.status !== 'preparation'
      if (!visible) {
        if (active) setData({ key, info, assignments: null, ...EMPTY_MONTH_EXTRAS })
        return
      }
      const from = addDays(dates[0], -1)
      const to = addDays(dates[dates.length - 1], 1)
      // Congés et desiderata enrichissent la grille : indisponibles, la grille s'affiche sans eux.
      const [assignments, leaves, desiderata, dismissed, gifts] = await Promise.all([
        getAssignments(from, to),
        getValidatedLeaves(from, to).catch(() => EMPTY_MONTH_EXTRAS.leaves),
        (isAdmin ? getAllDesiderata(from, to) : getMyDesiderata(from, to)).catch(
          () => EMPTY_MONTH_EXTRAS.desiderata,
        ),
        listDismissedSignatures(from, to).catch(() => EMPTY_MONTH_EXTRAS.dismissed),
        listAcceptedGifts(from, to).catch(() => EMPTY_MONTH_EXTRAS.gifts),
      ])
      if (active) setData({ key, info, assignments, leaves, desiderata, dismissed, gifts })
    })().catch(() => active && setError('planning.loadError'))
    return () => {
      active = false
    }
  }, [ym, isAdmin])

  const current = data?.key === keyOf(ym) ? data : null
  const assignments = current?.assignments ?? null
  const leaves = current?.leaves ?? EMPTY_MONTH_EXTRAS.leaves
  const desiderata = current?.desiderata ?? EMPTY_MONTH_EXTRAS.desiderata
  const dismissed = current?.dismissed ?? EMPTY_MONTH_EXTRAS.dismissed
  const gifts = current?.gifts ?? EMPTY_MONTH_EXTRAS.gifts

  const alerts = useMemo(
    () =>
      assignments
        ? withoutDismissed(detectAlerts({ assignments, validatedLeaves: leaves, desiderata }), dismissed)
        : [],
    [assignments, leaves, desiderata, dismissed],
  )

  const highlightedDoctors = doctors.filter((d) => highlighted.has(d.id))
  const canEdit = isAdmin && assignments !== null
  const isEditing = editing && canEdit

  /**
   * « Exporter » : fabrique le PDF (planning ; heures × tarif pour un admin) et le partage ou le télécharge.
   * La bibliothèque PDF n'est chargée qu'ici.
   */
  async function exportPdf() {
    if (!current || !assignments || current.info.status === 'preparation' || exporting) return
    setExporting(true)
    setExportError(false)
    try {
      const rates = isAdmin ? await listRates() : null
      const { buildPlanningPdf, planningPdfFilename, planningPdfTitle } = await import('./planningPdf')
      const input = { ...ym, info: current.info, assignments, doctors, settings, lang, rates, gifts, printedOn: new Date() }
      const blob = await buildPlanningPdf(input)
      await sharePdf(blob, planningPdfFilename(ym.year, ym.month), planningPdfTitle(input))
    } catch {
      setExportError(true)
    } finally {
      setExporting(false)
    }
  }

  // La confirmation reste ≈ 2 s dans la bulle, puis celle-ci se ferme.
  useEffect(() => {
    if (!requestSent) return
    const timer = setTimeout(closeBubble, 2000)
    return () => clearTimeout(timer)
  }, [requestSent])

  function closeBubble() {
    setRequesting(null)
    setRequestSent(false)
  }

  // Liées au mois affiché : une réponse tardive (ex. annulation après erreur) ne touche pas un autre mois.
  const shownKey = keyOf(ym)
  function updateAssignments(update: (prev: Assignment[]) => Assignment[]) {
    setData((d) => (d?.key === shownKey && d.assignments ? { ...d, assignments: update(d.assignments) } : d))
  }

  function updateInfo(info: MonthInfo) {
    setData((d) => (d?.key === shownKey ? { ...d, info } : d))
  }

  function toggle(target: Assignment | EmptyPost, anchor: HTMLElement) {
    const doctorId = 'doctorId' in target ? target.doctorId : null
    // Son propre shift d'un mois publié (non clôturé) : à venir, échange / cession / don ; passé, don d'heures seulement.
    const canExchange = doctorId !== null && doctorId === myId && current?.info.status === 'publie'
    // Retoucher la case de la bulle ouverte la ferme.
    setRequesting((prev) => (canExchange && prev?.anchor !== anchor ? { assignment: target as Assignment, anchor } : null))
    setRequestSent(false)
    if (!doctorId) return
    setHighlighted((prev) => {
      const next = new Set(prev)
      if (next.has(doctorId)) next.delete(doctorId)
      else next.add(doctorId)
      return next
    })
  }

  function remove(id: string) {
    setHighlighted((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }

  function onTouchStart(e: TouchEvent) {
    const t = e.touches[0]
    touchStart.current = { x: t.clientX, y: t.clientY }
  }

  function onTouchEnd(e: TouchEvent) {
    const start = touchStart.current
    touchStart.current = null
    if (!start) return
    const t = e.changedTouches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) setYm((v) => shift(v, dx < 0 ? 1 : -1))
  }

  const isCurrentMonth = keyOf(ym) === keyOf(currentMonth())

  return (
    <div
      className={`mx-auto ${isEditing ? 'max-w-6xl' : 'max-w-3xl'} ${PAGE_BOTTOM[highlightedDoctors.length > 0 ? 1 : 0]}`}
    >
      <div className="flex h-11 items-center justify-end gap-1 px-2">
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className={`rounded-full px-3 py-1.5 text-[17px] text-[var(--color-accent)] hover:bg-[var(--color-surface)] active:opacity-60 ${
              isEditing ? 'font-semibold' : ''
            }`}
          >
            {isEditing ? t('planning.done') : t('planning.edit')}
          </button>
        )}
        {current && assignments !== null && current.info.status !== 'preparation' && (
          <button
            type="button"
            onClick={() => void exportPdf()}
            disabled={exporting}
            aria-busy={exporting}
            aria-label={t(exporting ? 'pdf.exporting' : 'planning.export')}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--color-accent)] hover:bg-[var(--color-surface)] active:opacity-60 disabled:opacity-50"
          >
            {exporting ? <Spinner /> : <ShareIcon />}
          </button>
        )}
      </div>
      {exportError && (
        <p role="alert" className="px-4 pb-2 text-[13px] text-[var(--color-danger)]">
          {t('pdf.error')}
        </p>
      )}
      <header className="flex items-end justify-between gap-2 px-4 pb-2">
        <div className="min-w-0">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">
            {capitalize(monthNames(lang)[ym.month - 1])} {ym.year}
          </h1>
          <p className="h-5 text-[13px] text-[var(--color-text-muted)]">{current ? t(statusKey(current.info)) : ''}</p>
        </div>
        <nav aria-label={t('planning.changeMonth')} className="flex items-center gap-1 pb-1">
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => setYm(currentMonth())}
              className="rounded-full px-3 py-1.5 text-[13px] font-medium text-[var(--color-accent)] hover:bg-[var(--color-surface)] active:opacity-60"
            >
              {t('planning.today')}
            </button>
          )}
          <button type="button" aria-label={t('planning.previousMonth')} className={chevronClass} onClick={() => setYm((v) => shift(v, -1))}>
            <Chevron direction="left" />
          </button>
          <button type="button" aria-label={t('planning.nextMonth')} className={chevronClass} onClick={() => setYm((v) => shift(v, 1))}>
            <Chevron direction="right" />
          </button>
        </nav>
      </header>

      {/* Glisser pour changer de mois : seulement sur la grille, pas sur les barres flottantes. */}
      <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {error ? (
          <p className="px-4 py-12 text-center text-[var(--color-danger)]">{t(error)}</p>
        ) : !current ? (
          <p className="px-4 py-12 text-center text-[var(--color-text-muted)]">{t('common.loading')}</p>
        ) : assignments === null ? (
          <div className="mx-4 mt-6 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-6 py-12 text-center">
            <p className="text-[17px] font-semibold">{t('planning.notPublished')}</p>
            <p className="mt-1 text-[13px] text-[var(--color-text-muted)]">{t('planning.visibleWhenPublished')}</p>
          </div>
        ) : isEditing ? (
          <FillMode
            key={keyOf(ym)}
            year={ym.year}
            month={ym.month}
            info={current.info}
            assignments={assignments}
            doctors={doctors}
            settings={settings}
            highlighted={highlighted}
            leaves={leaves}
            desiderata={desiderata}
            dismissedAlerts={dismissed}
            onAssignmentsChange={updateAssignments}
            onStatusChange={updateInfo}
          />
        ) : (
          <MonthGrid
            year={ym.year}
            month={ym.month}
            assignments={assignments}
            doctors={doctors}
            leaves={leaves}
            alerts={alerts}
            highlighted={highlighted}
            onPostClick={toggle}
            holidayOverrides={settings.holidayOverrides}
            gifts={gifts}
            meId={myId}
          />
        )}
      </div>

      {!isEditing && requesting && myId && (
        <AnchoredPopover anchor={requesting.anchor} labelledBy={bubbleTitleId} onClose={closeBubble}>
          {requestSent ? (
            <p id={bubbleTitleId} role="status" className="px-4 py-6 text-center text-[15px] font-medium">
              {t('planning.requestSent')} <span aria-hidden="true">✓</span>
            </p>
          ) : (
            <div className="flex flex-col gap-4 p-4">
              <NewRequestForm
                assignment={requesting.assignment}
                doctors={doctors}
                meId={myId}
                settings={settings}
                neighbours={assignments ?? undefined}
                titleId={bubbleTitleId}
                onClose={closeBubble}
                onCreated={() => setRequestSent(true)}
              />
            </div>
          )}
        </AnchoredPopover>
      )}

      {highlightedDoctors.length > 0 && (
        <HighlightBar doctors={highlightedDoctors} onRemove={remove} onClear={() => setHighlighted(new Set())} />
      )}
    </div>
  )
}
