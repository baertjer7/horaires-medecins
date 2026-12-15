import { useLayoutEffect, useMemo, useRef } from 'react'
import type { CSSProperties } from 'react'
import type { Alert } from '../../domain/alerts'
import type { BalanceIndicator, ExcessLevel } from '../../domain/balance'
import { belgianHolidays, datesOfMonth, weekday } from '../../domain/calendar'
import { avoidByDate } from '../../domain/desiderata'
import { colorVar, todayIso } from '../../domain/doctors'
import { fmtGiftHours, fmtSignedGiftHours } from '../../domain/format'
import type { HourGift } from '../../domain/gifts'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Desideratum, Doctor, IsoDate, LeaveRequest, PostCode, Settings } from '../../domain/types'
import { holidayName, monthNames, postName, useLang, useT, weekdayNames, weekdayShortNames } from '../../i18n'
import type { MessageKey } from '../../i18n'

const NO_GIFTS: HourGift[] = []

export type EmptyPost = { date: IsoDate; post: PostCode }

export interface MonthGridProps {
  year: number
  month: number
  assignments: Assignment[]
  doctors: Doctor[]
  /** Congés à afficher (seuls les validés sont montrés). */
  leaves?: LeaveRequest[]
  /**
   * Desiderata de tous (campagne et dernière minute) : sous chaque jour, « Souhaite éviter : Alba (nuit), Kenzo ».
   * Réservé au mode « Modifier » des admins : absent, rien n'est montré.
   */
  desiderata?: Desideratum[]
  alerts?: Alert[]
  /** Médecins dont les cases sont colorées. */
  highlighted?: Set<string>
  onPostClick?(a: Assignment | EmptyPost, anchor: HTMLElement): void
  /** Case ouverte dans la bulle de choix : marquée d'un contour. */
  selected?: EmptyPost | null
  /** Lignes plus basses (grille de remplissage, grand écran). */
  dense?: boolean
  holidayOverrides?: Settings['holidayOverrides']
  /** Dons d'heures acceptés du mois ; seuls ceux où `meId` donne ou reçoit s'affichent (« −2 h » / « +2 h » sur la case). */
  gifts?: HourGift[]
  meId?: string | null
  /** Mode « Excès » : les cases retenues prennent la teinte de leur palier, les autres sont estompées. */
  excess?: { indicator: BalanceIndicator; cells: Map<string, Exclude<ExcessLevel, 0>> }
}


/** Les 3 colonnes de la grille et leurs sous-cases. */
const COLUMNS: { title: MessageKey; subtitle: MessageKey; posts: PostCode[] }[] = [
  { title: 'grid.shift1', subtitle: 'grid.dayNight', posts: ['J1', 'N1'] },
  { title: 'grid.shift2', subtitle: 'grid.dayNight', posts: ['J2', 'N2'] },
  { title: 'grid.xshift', subtitle: 'grid.day', posts: ['J3'] },
]

const GRID_COLUMNS = 'grid grid-cols-[var(--grid-date-width)_minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)] gap-1'

type RowKind = 'semaine' | 'weekend' | 'ferie'

const ROW_BACKGROUND: Record<RowKind, string> = {
  semaine: '',
  weekend: 'bg-[var(--color-row-weekend)]',
  ferie: 'bg-[var(--color-row-holiday)]',
}

/**
 * Réduit la police d'un nom jusqu'à ce qu'il tienne dans sa case (minimum `--grid-name-min`).
 * En dessous, l'ellipse CSS prend le relais.
 */
function useFitText<T extends HTMLElement>(text: string) {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !text) return
    const fit = () => {
      el.style.fontSize = ''
      const style = getComputedStyle(el)
      const min = parseFloat(style.getPropertyValue('--grid-name-min')) || 9
      let size = parseFloat(style.fontSize)
      while (el.scrollWidth > el.clientWidth && size > min) {
        size = Math.max(min, size - 0.5)
        el.style.fontSize = `${size}px`
      }
    }
    fit()
    const box = el.parentElement
    if (typeof ResizeObserver === 'undefined' || !box) return
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    return () => observer.disconnect()
  }, [text])
  return ref
}

function FittedName({ name }: { name: string }) {
  const ref = useFitText<HTMLSpanElement>(name)
  return (
    <span ref={ref} className="block w-full overflow-hidden text-ellipsis whitespace-nowrap px-px text-center tracking-[-0.01em]">
      {name}
    </span>
  )
}

interface PostButtonProps {
  date: IsoDate
  post: PostCode
  assignment?: Assignment
  doctor?: Doctor
  highlighted: boolean
  alert: boolean
  dense: boolean
  selected: boolean
  /** Heures nettes de dons sur ce shift pour le médecin connecté : négatif = donné, positif = reçu (0 : rien à montrer). */
  gift?: number
  /** Mode « Excès » actif : niveau signé (positif = trop, négatif = pas assez) d'une case retenue, sinon la case est estompée. */
  excess?: { level: Exclude<ExcessLevel, 0> | undefined }
  onPostClick?(a: Assignment | EmptyPost, anchor: HTMLElement): void
}

function PostButton({ date, post, assignment, doctor, highlighted, alert, dense, selected, gift = 0, excess, onPostClick }: PostButtonProps) {
  const { lang } = useLang()
  const t = useT()
  const name = assignment?.doctorId ? (doctor?.shortName ?? '?') : ''
  const style = highlighted && doctor ? ({ '--cell-color': colorVar(doctor.color), '--cell-ink': `var(--doctor-${doctor.color}-ink)` } as CSSProperties) : undefined
  const night = post.startsWith('N')
  return (
    <button
      type="button"
      aria-label={`${t('grid.post', { post: postName(post, lang), name: name || t('grid.empty') })}${
        gift !== 0 ? ` · ${t(gift < 0 ? 'grid.giftGiven' : 'grid.giftReceived', { hours: fmtGiftHours(Math.abs(gift), lang) })}` : ''
      }${
        excess?.level ? t(excess.level > 0 ? 'grid.excessOver' : 'grid.excessUnder', { level: Math.abs(excess.level) }) : ''
      }`}
      data-highlighted={highlighted ? 'true' : 'false'}
      data-selected={selected ? 'true' : undefined}
      data-excess={excess?.level ? (excess.level > 0 ? 'over' : 'under') : undefined}
      data-level={excess?.level ? Math.abs(excess.level) : undefined}
      data-dimmed={excess && !excess.level ? 'true' : undefined}
      style={style}
      onClick={(e) => onPostClick?.(assignment ?? { date, post }, e.currentTarget)}
      className={`planning-post relative flex min-w-0 items-center justify-center transition-colors duration-200 active:opacity-70 ${
        selected ? 'z-10 outline outline-2 -outline-offset-2 outline-[var(--color-accent)]' : ''
      } ${
        dense
          ? 'h-[var(--grid-row-height-dense)] text-[length:var(--grid-name-size-dense)]'
          : 'h-[var(--grid-row-height)] text-[length:var(--grid-name-size)]'
      } ${night ? 'bg-[var(--color-cell-night)]' : 'bg-[var(--color-cell)]'}`}
    >
      {name && <FittedName name={name} />}
      {gift !== 0 && (
        <span
          data-gift={gift < 0 ? 'given' : 'received'}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-px right-[3px] whitespace-nowrap text-[9px] font-semibold leading-none tabular-nums opacity-80"
        >
          {fmtSignedGiftHours(gift, lang)}
        </span>
      )}
      {alert && (
        <span
          role="img"
          aria-label={t('grid.alert')}
          className="absolute right-[3px] top-[3px] flex h-3 w-3 items-center justify-center rounded-full bg-[var(--color-alert)] text-[8px] font-bold leading-none text-white"
        >
          !
        </span>
      )}
    </button>
  )
}

export default function MonthGrid({
  year,
  month,
  assignments,
  doctors,
  leaves = [],
  desiderata,
  alerts = [],
  highlighted = new Set<string>(),
  onPostClick,
  selected = null,
  dense = false,
  holidayOverrides = DEFAULT_SETTINGS.holidayOverrides,
  gifts = NO_GIFTS,
  meId = null,
  excess,
}: MonthGridProps) {
  const dates = useMemo(() => datesOfMonth(year, month), [year, month])
  const holidays = useMemo(() => belgianHolidays(year, holidayOverrides), [year, holidayOverrides])
  const doctorsById = useMemo(() => new Map(doctors.map((d) => [d.id, d])), [doctors])
  const byDatePost = useMemo(
    () => new Map(assignments.map((a) => [`${a.date}|${a.post}`, a])),
    [assignments],
  )
  // « date|poste » → heures nettes du médecin connecté (−donné, +reçu), pour les cases à mentionner.
  const giftNet = useMemo(() => {
    const net = new Map<string, number>()
    if (!meId) return net
    for (const g of gifts) {
      if (g.status !== 'acceptee') continue
      const delta = g.giverId === meId ? -g.hours : g.receiverId === meId ? g.hours : 0
      if (delta !== 0) net.set(`${g.date}|${g.post}`, (net.get(`${g.date}|${g.post}`) ?? 0) + delta)
    }
    return net
  }, [gifts, meId])
  const avoid = useMemo(() => (desiderata ? avoidByDate(desiderata) : null), [desiderata])
  const alerted = useMemo(() => new Set(alerts.flatMap((a) => a.assignmentIds)), [alerts])
  const validLeaves = useMemo(() => leaves.filter((l) => l.status === 'valide'), [leaves])
  const today = todayIso()
  const { lang } = useLang()
  const t = useT()
  const months = monthNames(lang)
  const weekdays = weekdayNames(lang)
  const weekdaysShort = weekdayShortNames(lang)

  return (
    <div role="table" aria-label={t('grid.label', { month: months[month - 1], year })} className="px-2 sm:px-4">
      <div
        role="row"
        className={`${GRID_COLUMNS} sticky top-0 z-10 -mx-2 bg-[var(--color-bar)] px-2 py-2 [backdrop-filter:var(--blur-bar)] sm:-mx-4 sm:px-4`}
      >
        <span role="columnheader">
          <span className="sr-only">{t('common.date')}</span>
        </span>
        {COLUMNS.map((c) => (
          <span key={c.title} role="columnheader" className="flex flex-col items-center leading-tight">
            <span className="text-[13px] font-semibold">{t(c.title)}</span>
            <span className="text-[10px] text-[var(--color-text-muted)]">{t(c.subtitle)}</span>
          </span>
        ))}
      </div>
      <div role="rowgroup" className="flex flex-col gap-1 pb-2">
        {dates.map((date) => {
          const wd = weekday(date)
          const holidayLabel = holidays.get(date)
          const holiday = holidayLabel && holidayName(holidayLabel, lang)
          const kind: RowKind = holiday ? 'ferie' : wd >= 6 ? 'weekend' : 'semaine'
          const day = Number(date.slice(8))
          const isToday = date === today
          const onLeave = validLeaves
            .filter((l) => l.startDate <= date && date <= l.endDate)
            .map((l) => doctorsById.get(l.doctorId)?.shortName ?? '?')
          // « Alba (nuit), Kenzo » : nom par ordre alphabétique, partie seulement si elle n'est pas « jour et nuit ».
          const wishes = (avoid?.get(date) ?? [])
            .map((e) => ({ name: doctorsById.get(e.doctorId)?.shortName ?? '?', part: e.part }))
            .sort((x, y) => x.name.localeCompare(y.name, lang))
            .map((e) => (e.part ? `${e.name} (${t(e.part === 'jour' ? 'grid.avoid.day' : 'grid.avoid.night')})` : e.name))
          return (
            <div
              key={date}
              role="row"
              aria-label={`${weekdays[wd - 1]} ${day} ${months[month - 1]}`}
              aria-current={isToday ? 'date' : undefined}
              data-kind={kind}
              className={`${GRID_COLUMNS} -mx-1 rounded-[var(--radius-md)] px-1 py-0.5 ${ROW_BACKGROUND[kind]}`}
            >
              <span
                role="rowheader"
                title={holiday}
                className="flex flex-col items-center justify-center leading-none"
              >
                <span
                  className={`text-[10px] uppercase tracking-wide ${
                    holiday ? 'text-[var(--color-holiday-text)]' : 'text-[var(--color-text-muted)]'
                  }`}
                >
                  {weekdaysShort[wd - 1]}
                </span>
                <span
                  className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-[15px] tabular-nums ${
                    isToday ? 'bg-[var(--color-accent)] font-semibold text-white' : ''
                  }`}
                >
                  {day}
                </span>
              </span>
              {COLUMNS.map((c) => (
                <div
                  key={c.title}
                  role="cell"
                  className={`grid min-w-0 gap-px overflow-hidden rounded-[var(--radius-sm)] ${
                    c.posts.length === 2 ? 'grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {c.posts.map((post) => {
                    const assignment = byDatePost.get(`${date}|${post}`)
                    const doctorId = assignment?.doctorId ?? null
                    return (
                      <PostButton
                        key={post}
                        date={date}
                        post={post}
                        assignment={assignment}
                        doctor={doctorId ? doctorsById.get(doctorId) : undefined}
                        highlighted={doctorId !== null && highlighted.has(doctorId)}
                        alert={assignment !== undefined && alerted.has(assignment.id)}
                        dense={dense}
                        selected={selected?.date === date && selected.post === post}
                        gift={giftNet.get(`${date}|${post}`) ?? 0}
                        excess={
                          excess && { level: excess.cells.get(`${date}|${post}`) }
                        }
                        onPostClick={onPostClick}
                      />
                    )
                  })}
                </div>
              ))}
              {(holiday || onLeave.length > 0) && (
                <p className="col-start-2 col-end-5 flex gap-2 truncate px-1 pb-0.5 text-[11px] leading-tight text-[var(--color-text-muted)]">
                  {holiday && <span className="text-[var(--color-holiday-text)]">{holiday}</span>}
                  {onLeave.length > 0 && <span className="truncate">{t('grid.onLeave', { names: onLeave.join(', ') })}</span>}
                </p>
              )}
              {wishes.length > 0 && (
                <p className="col-start-2 col-end-5 min-w-0 break-words px-1 pb-0.5 text-[11px] leading-tight text-[var(--color-text-muted)]">
                  {t('grid.avoid', { names: wishes.join(', ') })}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
