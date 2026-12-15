import { useMemo } from 'react'
import { balancePeriod, doctorBalances, penibiliteWord, WEEKEND_FAIR_HOURS, weekendGapShifts, windowStart } from '../../domain/balance'
import type {
  BalanceIndicator, BalanceStatus, DoctorBalance, HolidayBalance, IndicatorBalance, LongWeekendBalance, WeekendBalance,
} from '../../domain/balance'
import { countsInStats } from '../../domain/doctors'
import { fmtPct, fmtScore, fmtShare, isSingular } from '../../domain/format'
import { longWeekends, longWeekendWorkers } from '../../domain/longWeekends'
import type { Assignment, Doctor, IsoDate, Settings } from '../../domain/types'
import { datesOfMonth } from '../../domain/calendar'
import { holidayName, monthNames, useLang, useT } from '../../i18n'
import type { Lang, MessageKey } from '../../i18n'
import type { ExcessChoice } from './ExcessSwitch'

export interface BalancePanelProps {
  year: number
  month: number
  /** Couvrent la fenêtre de 12 mois (l'année précédente et l'année affichée, chargées par FillMode). */
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  /** Indicateur d'excès choisi dans la grille : les médecins les plus en trop passent en tête, avec un rond coloré. */
  excessIndicator?: ExcessChoice
}

const LABEL: Record<BalanceIndicator, MessageKey> = {
  pctWeekend: 'stats.col.weekends',
  pctNight: 'stats.col.nuits',
  penibilite: 'stats.col.penibilite',
}

const ICON: Record<BalanceIndicator, string> = { pctNight: '🌙', pctWeekend: '📅', penibilite: '⚖️' }
// Ordre d'affichage : nuits, week-ends, puis pénibilité.
const SHOWN: BalanceIndicator[] = ['pctNight', 'pctWeekend', 'penibilite']

const fmt = (indicator: BalanceIndicator, v: number | null): string =>
  indicator === 'penibilite' ? fmtScore(v) : fmtPct(v)

/** « 1 décembre 2026 ». */
function longDate(date: IsoDate, lang: Lang): string {
  return `${Number(date.slice(8))} ${monthNames(lang)[Number(date.slice(5, 7)) - 1].toLowerCase()} ${date.slice(0, 4)}`
}

const isFair = (gap: number | null): boolean => gap !== null && Math.abs(gap) <= 1

const isInTarget = (row: DoctorBalance, thresholds: Settings['thresholds']): boolean =>
  isFair(row.indicators.pctNight.shiftGap) &&
  (row.weekend !== null && Math.abs(row.weekend.gap) <= WEEKEND_FAIR_HOURS) &&
  penibiliteWord(row.indicators.penibilite, thresholds) === 'ok' &&
  (row.holidays === null || row.holidays.word === 'fair') &&
  (row.longWeekends === null || row.longWeekends.word === 'fair')

const PEN_KEY = {
  aLittleTooHeavy: 'balance.pen.aLittleTooHeavy',
  muchTooHeavy: 'balance.pen.muchTooHeavy',
  tooLight: 'balance.pen.tooLight',
} as const

/** Phrase et consigne d'une ligne ; la couleur ne porte jamais seule le sens. */
function useVerdict() {
  const t = useT()
  return (k: BalanceIndicator, ib: IndicatorBalance, thresholds: Settings['thresholds'], weekend: WeekendBalance | null) => {
    if (k === 'pctWeekend') {
      // Week-ends en heures réelles : écart par rapport à la cible plafonnée au temps plein.
      if (weekend === null) return { phrase: '—', action: null }
      const gap = weekend.gap
      if (Math.abs(gap) <= WEEKEND_FAIR_HOURS) return { phrase: t('balance.fair'), action: null }
      const h = Math.round(Math.abs(gap))
      const n = weekendGapShifts(gap)
      const form = n === 1 ? 'one' : 'other'
      return gap > 0
        ? { phrase: t(`balance.weekend.over.${form}`, { h, n }), action: t('balance.action.less') }
        : { phrase: t(`balance.weekend.under.${form}`, { h, n }), action: t('balance.action.more') }
    }
    if (k === 'penibilite') {
      const w = penibiliteWord(ib, thresholds)
      if (w === 'unknown') return { phrase: '—', action: null }
      if (w === 'ok') return { phrase: t('balance.fair'), action: null }
      return {
        phrase: t(PEN_KEY[w]),
        action: t(w === 'tooLight' ? 'balance.pen.action.heavier' : 'balance.pen.action.lighter'),
      }
    }
    const g = ib.shiftGap
    if (g === null) return { phrase: '—', action: null }
    if (isFair(g)) return { phrase: t('balance.fair'), action: null }
    return g > 0
      ? { phrase: t('balance.over', { n: g }), action: t('balance.action.less') }
      : {
          phrase: t(-g === 1 ? 'balance.under.one' : 'balance.under.other', { n: -g }),
          action: t('balance.action.more'),
        }
  }
}

/** « Ce mois-ci : … » : rouge si un indicateur s'éloigne de la cible, vert s'ils ne font que s'en rapprocher. */
function MonthLine({ row }: { row: DoctorBalance }) {
  const t = useT()
  const names = (status: BalanceStatus) =>
    SHOWN.filter((k) => row.indicators[k].status === status).map((k) => t(LABEL[k]).toLowerCase())
  const further = names('further')
  const closer = names('closer')
  const [kind, list] = further.length > 0 ? (['further', further] as const) : (['closer', closer] as const)
  if (list.length === 0) return null
  const color = kind === 'further' ? 'text-[var(--color-danger)]' : 'text-[var(--color-success)]'
  return (
    <p className="mt-1 border-t border-[var(--color-separator)] pt-1.5 text-[14px]">
      <span className="text-[var(--color-text-muted)]">{t('balance.month.label')} </span>
      <span className={`font-medium ${color}`}>
        {t(list.length === 1 ? `balance.month.${kind}.one` : `balance.month.${kind}.other`, { what: list.join(', ') })}
      </span>
    </p>
  )
}

/** Rond de la couleur de l'excès (même palette que la grille) ; le sens est aussi dit en texte caché. */
function ExcessDot({ level }: { level: number }) {
  const t = useT()
  const kind = level > 0 ? 'over' : 'under'
  const n = Math.abs(level)
  return (
    <>
      <span
        aria-hidden="true"
        data-excess-dot={kind}
        data-level={n}
        className="mr-1.5 inline-block size-2.5 rounded-full align-baseline"
        style={{ background: `var(--excess-${kind}-${n})` }}
      />
      <span className="sr-only">{t(level > 0 ? 'excess.dot.over' : 'excess.dot.under')}</span>
    </>
  )
}

/** « 🎉 Fériés » : points sur 12 mois comparés à la part de l'équipe, avec les mêmes mots que les autres lignes. */
function HolidayLine({ holidays }: { holidays: HolidayBalance }) {
  const t = useT()
  const n = Math.round(Math.abs(holidays.gap))
  const [phrase, action] =
    holidays.word === 'fair' ? [t('balance.fair'), null]
    : holidays.word === 'over' ? [t('balance.holidays.over', { n }), t('balance.action.less')]
    : [t('balance.holidays.under', { n }), t('balance.action.more')]
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-[14px]">
      <span className="min-w-[7rem] text-[var(--color-text-muted)]">
        <span aria-hidden="true">🎉</span> {t('stats.col.feries')}
      </span>
      <span className="min-w-0 flex-1 basis-[10rem] font-medium">
        {phrase}
        {action && <span className="font-normal text-[var(--color-text-muted)]"> → {action}</span>}
      </span>
      <span className="w-full text-[12px] tabular-nums text-[var(--color-text-muted)] sm:w-auto">
        {t('balance.holidays.detail', { points: fmtShare(holidays.points), share: fmtShare(holidays.share) })}
      </span>
    </li>
  )
}

/** « 🏖 Longs week-ends » : longs week-ends sans aucun shift sur 12 mois, comparés à la moyenne de l'équipe. */
function LongWeekendLine({ lwe }: { lwe: LongWeekendBalance }) {
  const t = useT()
  const n = Math.round(Math.abs(lwe.gap))
  const [phrase, action] =
    lwe.word === 'fair' ? [t('balance.fair'), null]
    : lwe.word === 'over' ? [t(n === 1 ? 'balance.lwe.over.one' : 'balance.lwe.over.other', { n }), t('balance.lwe.action.work')]
    : [t(n === 1 ? 'balance.lwe.under.one' : 'balance.lwe.under.other', { n }), t('balance.lwe.action.free')]
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-[14px]">
      <span className="min-w-[7rem] text-[var(--color-text-muted)]">
        <span aria-hidden="true">🏖</span> {t('stats.col.longWeekends')}
      </span>
      <span className="min-w-0 flex-1 basis-[10rem] font-medium">
        {phrase}
        {action && <span className="font-normal text-[var(--color-text-muted)]"> → {action}</span>}
      </span>
      <span className="w-full text-[12px] tabular-nums text-[var(--color-text-muted)] sm:w-auto">
        {t('balance.lwe.detail', { free: lwe.free, mean: fmtShare(lwe.mean) })}
      </span>
    </li>
  )
}

function DoctorCard({
  row, name, thresholds, excessIndicator,
}: { row: DoctorBalance; name: string; thresholds: Settings['thresholds']; excessIndicator: ExcessChoice }) {
  const t = useT()
  const verdict = useVerdict()
  const noHistory =
    row.indicators.pctNight.shiftGap === null &&
    row.weekend === null &&
    row.indicators.penibilite.gap === null
  return (
    <li className="rounded-[var(--radius-md)] bg-[var(--color-surface)] px-4 py-3">
      <div className="mb-1 flex items-center">
        {excessIndicator !== 'none' && row.indicators[excessIndicator].level !== 0 && (
          <ExcessDot level={row.indicators[excessIndicator].level} />
        )}
        <h4 className="text-[15px] font-semibold">{name}</h4>
      </div>
      {noHistory ? (
        <p className="py-1.5 text-[14px] text-[var(--color-text-muted)]">{t('balance.noHistory')}</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-[var(--color-separator)]">
            {SHOWN.map((k) => {
              const ib = row.indicators[k]
              const { phrase, action } = verdict(k, ib, thresholds, row.weekend)
              return (
                <li key={k} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-[14px]">
                  <span className="min-w-[7rem] text-[var(--color-text-muted)]">
                    <span aria-hidden="true">{ICON[k]}</span> {t(LABEL[k])}
                  </span>
                  <span className="min-w-0 flex-1 basis-[10rem] font-medium">
                    {phrase}
                    {action && <span className="font-normal text-[var(--color-text-muted)]"> → {action}</span>}
                  </span>
                  <span className="w-full text-[12px] tabular-nums text-[var(--color-text-muted)] sm:w-auto">
                    {k === 'pctWeekend'
                      ? row.weekend && t('balance.weekend.detail', { done: Math.round(row.weekend.done), target: Math.round(row.weekend.target) })
                      : `${fmt(k, ib.after)} · ${t('balance.target', { v: fmt(k, ib.target) })}`}
                  </span>
                </li>
              )
            })}
            {row.holidays && <HolidayLine holidays={row.holidays} />}
            {row.longWeekends && <LongWeekendLine lwe={row.longWeekends} />}
          </ul>
          <MonthLine row={row} />
        </>
      )}
    </li>
  )
}

/** Écart qui classe les médecins « en trop » : en heures (week-ends), en shifts (nuits) ou en pénibilité. */
const overGap = (r: DoctorBalance, k: BalanceIndicator): number =>
  (k === 'penibilite' ? r.indicators[k].gap : k === 'pctWeekend' ? r.indicators[k].hourGap : r.indicators[k].shiftGap) ?? 0

/** Avec un indicateur d'excès : les 3 médecins les plus en trop d'abord (du plus au moins), puis les autres, ordre inchangé. */
function mostOverFirst(list: DoctorBalance[], indicator: ExcessChoice): DoctorBalance[] {
  if (indicator === 'none') return list
  const top = list
    .filter((r) => r.indicators[indicator].level > 0)
    .sort((a, b) => overGap(b, indicator) - overGap(a, indicator))
    .slice(0, 3)
  return [...top, ...list.filter((r) => !top.includes(r))]
}

/** Tableau « Vers où on va » : où chaque médecin se situe par rapport aux cibles, avant et avec ce mois. */
export default function BalancePanel({
  year, month, assignments, doctors, settings, excessIndicator = 'none',
}: BalancePanelProps) {
  const t = useT()
  const { lang } = useLang()
  const { targets, rows } = useMemo(
    () => doctorBalances({ assignments, doctors, settings, year, month }),
    [assignments, doctors, settings, year, month],
  )
  const period = useMemo(() => {
    const p = balancePeriod(year, month, settings.statsStart)
    if (!p) return ''
    const start = windowStart(year, month)
    if (p.from > start) return t('balance.period.since', { date: `${p.from.slice(8)}/${p.from.slice(5, 7)}/${p.from.slice(0, 4)}` })
    const names = monthNames(lang)
    const label = (iso: IsoDate) => `${names[Number(iso.slice(5, 7)) - 1].toLowerCase()} ${iso.slice(0, 4)}`
    return t('balance.period.window', { from: label(p.from), to: label(p.to) })
  }, [year, month, settings.statsStart, lang, t])
  const names = useMemo(() => new Map(doctors.map((d) => [d.id, d.displayName])), [doctors])
  // Longs week-ends du mois (férié dans le mois) : combien de médecins du staff y ont au moins un shift, bloc rempli ou non.
  const concerned = useMemo(() => {
    const days = datesOfMonth(year, month)
    const staff = new Set(doctors.filter(countsInStats).map((d) => d.id))
    return longWeekends({ from: days[0], to: days[days.length - 1] }, settings).map((block) => ({
      key: block.key,
      label: block.label.split(' + ').map((l) => holidayName(l, lang)).join(' + '),
      n: [...longWeekendWorkers(assignments, block)].filter((id) => staff.has(id)).length,
    }))
  }, [assignments, doctors, settings, year, month, lang])

  if (!targets && balancePeriod(year, month, settings.statsStart) !== null) {
    return (
      <p className="px-4 py-3 text-[13px] text-[var(--color-text-muted)]">{t('balance.noData')}</p>
    )
  }
  if (!targets) {
    return (
      <p className="px-4 py-3 text-[13px] text-[var(--color-text-muted)]">
        {t('balance.noStats', { date: longDate(settings.statsStart, lang) })}
      </p>
    )
  }

  const outside = mostOverFirst(rows.filter((r) => !isInTarget(r, settings.thresholds)), excessIndicator)
  const inside = rows.filter((r) => isInTarget(r, settings.thresholds))
  const cards = (list: DoctorBalance[]) =>
    list.map((r) => <DoctorCard key={r.doctorId} row={r} name={names.get(r.doctorId) ?? '?'} thresholds={settings.thresholds} excessIndicator={excessIndicator} />)

  return (
    <section className="flex flex-col gap-3 px-4 py-4 lg:px-0">
      <h3 className="text-[15px] font-semibold">
        {t('balance.title', {
          night: fmtPct(targets.pctNight),
          pen: fmtScore(targets.penibilite),
        })}
      </h3>
      <p className="text-[13px] text-[var(--color-text-muted)]">{t('balance.legend', { period })}</p>
      {concerned.map((c) => (
        <p key={c.key} className="text-[13px]">
          <span aria-hidden="true">🏖</span>{' '}
          {t(isSingular(c.n, lang) ? 'balance.lweConcerned.one' : 'balance.lweConcerned.other', { label: c.label, n: c.n })}
        </p>
      ))}
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">{cards(outside)}</ul>
      {inside.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer list-none text-[15px] font-medium marker:hidden">
            <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">
              ›
            </span>{' '}
            {t(inside.length === 1 ? 'balance.inTarget.one' : 'balance.inTarget.other', { n: inside.length })}
          </summary>
          <ul className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">{cards(inside)}</ul>
        </details>
      )}
    </section>
  )
}
