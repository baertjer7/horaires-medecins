import { weekendBalances, weekendExcessLevel } from '../../domain/balance'
import type { WeekendBalance } from '../../domain/balance'
import { countsInStats } from '../../domain/doctors'
import { fmtDelta, fmtHours, fmtPct, fmtScore } from '../../domain/format'
import { deviationLevel } from '../../domain/stats'
import type { DoctorMetrics, GroupMetrics } from '../../domain/stats'
import type { Doctor, Thresholds } from '../../domain/types'
import { LOCALES, useLang, useT } from '../../i18n'
import { useNarrowScreen } from '../../lib/useNarrowScreen'
import type { Lang, MessageKey, TFunction } from '../../i18n'

export type EquityView = 'annee' | 'moyenne' | 'comparaison'

export interface EquityData {
  rows: DoctorMetrics[]
  group: GroupMetrics
}

export interface EquityTableProps {
  doctors: Doctor[]
  data: EquityData
  /** Même période l'an dernier ; utilisé par la vue « comparaison ». */
  previous: EquityData
  view: EquityView
  thresholds: Thresholds
  onSelectDoctor(doctorId: string): void
}

/** Une cellule : valeur principale, absolu en heures, niveau d'écart au groupe. */
interface Cell {
  main: string
  small: string | null
  /** Valeur de l'an dernier, en vue comparaison (déjà formatée, avec l'écart). */
  last?: string
  level: 'neutre' | 'orange' | 'rouge'
}

type Column = {
  key: string
  label: MessageKey
  /** Valeur de comparaison et de lecture pour un médecin (null si non calculable). */
  value(r: DoctorMetrics, g: GroupMetrics): number | null
  groupValue(g: GroupMetrics): number | null
  kind: 'pct' | 'pen'
  format(v: number | null): string
  deltaDigits: number
  /** Heures absolues (jamais pour la ligne Groupe). */
  hours?(r: DoctorMetrics): number
}

/** Part de la charge du médecin par rapport à la moyenne du groupe (heures par mois actif). */
const totalPct = (r: DoctorMetrics, g: GroupMetrics): number | null =>
  r.totalHours > 0 && r.monthlyAvgHours !== null && g.monthlyAvgHours
    ? (r.monthlyAvgHours / g.monthlyAvgHours) * 100
    : null

const COLUMNS: Column[] = [
  { key: 'nuits', label: 'stats.col.nuits', value: (r) => r.pctNight, groupValue: (g) => g.pctNight, kind: 'pct', format: fmtPct, deltaDigits: 0, hours: (r) => r.nightHours },
  { key: 'weekends', label: 'stats.col.weekends', value: (r) => r.pctWeekend, groupValue: (g) => g.pctWeekend, kind: 'pct', format: fmtPct, deltaDigits: 0, hours: (r) => r.weekendHours },
  { key: 'feries', label: 'stats.col.feries', value: (r) => r.pctHoliday, groupValue: (g) => g.pctHoliday, kind: 'pct', format: fmtPct, deltaDigits: 0, hours: (r) => r.holidayHours },
  { key: 'penibilite', label: 'stats.col.penibilite', value: (r) => r.penibilite, groupValue: (g) => g.penibilite, kind: 'pen', format: fmtScore, deltaDigits: 2 },
  { key: 'total', label: 'stats.col.total', value: (r, g) => totalPct(r, g), groupValue: (g) => (g.monthlyAvgHours ? 100 : null), kind: 'pct', format: fmtPct, deltaDigits: 0, hours: (r) => r.totalHours },
]

const levelStyle: Record<Cell['level'], string> = {
  neutre: '',
  orange: 'bg-[color-mix(in_srgb,var(--color-alert)_var(--deviation-tint),transparent)]',
  rouge: 'bg-[color-mix(in_srgb,var(--color-danger)_var(--deviation-tint),transparent)]',
}

function buildCell(
  col: Column,
  row: DoctorMetrics,
  group: GroupMetrics,
  prev: { row: DoctorMetrics | undefined; group: GroupMetrics },
  view: EquityView,
  thresholds: Thresholds,
  t: TFunction,
  lang: Lang,
  weekend: WeekendBalance | undefined,
): Cell {
  const perMonth = view === 'moyenne'
  const v = col.value(row, group)
  const g = col.groupValue(group)
  let level: Cell['level'] = v === null || g === null ? 'neutre' : deviationLevel(v - g, col.kind, thresholds)
  if (col.key === 'weekends') {
    // Week-ends : teinte d'après l'écart en heures à la cible (plafonnée au temps plein), comme « Vers où on va ».
    const lv = Math.abs(weekendExcessLevel(weekend?.gap ?? null))
    level = lv === 0 ? 'neutre' : lv === 1 ? 'orange' : 'rouge'
  }
  const main = col.format(v)
  let small: string | null = null
  if (col.hours && v !== null) {
    const h = col.hours(row)
    small = fmtHours(perMonth && row.activeMonths > 0 ? h / row.activeMonths : h, lang)
    if (perMonth) small += t('stats.perMonth')
  }
  const cell: Cell = { main, small, level }
  if (view === 'comparaison') {
    const pv = prev.row ? col.value(prev.row, prev.group) : null
    cell.last = pv === null ? '—' : col.format(pv)
    if (pv !== null && v !== null) cell.last += ` (${fmtDelta(v - pv, col.deltaDigits)})`
  }
  return cell
}

function CellView({ cell }: { cell: Cell }) {
  const t = useT()
  return (
    <td className={`px-3 py-2 text-right align-top ${levelStyle[cell.level]}`}>
      <span className="block text-[17px] font-semibold tabular-nums">{cell.main}</span>
      {cell.small && <span className="block text-[12px] tabular-nums text-[var(--color-text-muted)]">{cell.small}</span>}
      {cell.last !== undefined && (
        <span className="block text-[12px] tabular-nums text-[var(--color-text-muted)]">
          {t('stats.lastYear', { value: cell.last })}
        </span>
      )}
    </td>
  )
}

/** Une ligne « libellé · valeur » d'une carte ; l'écart au groupe teinte la valeur comme dans le tableau. */
function CardRow({ label, cell }: { label: string; cell: Cell }) {
  const t = useT()
  return (
    <div className={`flex items-baseline justify-between gap-3 rounded-[var(--radius-sm)] px-2 py-1.5 ${levelStyle[cell.level]}`}>
      <dt className="text-[14px] text-[var(--color-text-muted)]">{label}</dt>
      <dd className="min-w-0 text-right">
        <span className="block text-[17px] font-semibold tabular-nums">{cell.main}</span>
        {cell.small && <span className="block text-[12px] tabular-nums text-[var(--color-text-muted)]">{cell.small}</span>}
        {cell.last !== undefined && (
          <span className="block text-[12px] tabular-nums text-[var(--color-text-muted)]">{t('stats.lastYear', { value: cell.last })}</span>
        )}
      </dd>
    </div>
  )
}

/** Tableau d'équité : un médecin par ligne, le groupe en dernier (en % seulement). Cartes empilées sur téléphone. */
export default function EquityTable({ doctors, data, previous, view, thresholds, onSelectDoctor }: EquityTableProps) {
  const t = useT()
  const { lang } = useLang()
  const byId = new Map(doctors.map((d) => [d.id, d]))
  // Les externes ne sont jamais affichés, même si des données les concernaient.
  const rows = data.rows
    .filter((r) => byId.has(r.doctorId) && countsInStats(byId.get(r.doctorId)!))
    .sort((a, b) => byId.get(a.doctorId)!.shortName.localeCompare(byId.get(b.doctorId)!.shortName, LOCALES[lang]))
  const prevRows = new Map(previous.rows.map((r) => [r.doctorId, r]))
  const narrow = useNarrowScreen()
  const weekendByDoctor = weekendBalances(data.rows)
  const buildFor = (c: Column, r: DoctorMetrics): Cell =>
    buildCell(c, r, data.group, { row: prevRows.get(r.doctorId), group: previous.group }, view, thresholds, t, lang, weekendByDoctor?.get(r.doctorId))

  if (narrow) {
    return (
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const doctor = byId.get(r.doctorId)!
          return (
            <li key={r.doctorId} className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-3">
              <button
                type="button"
                onClick={() => onSelectDoctor(r.doctorId)}
                className="px-2 pb-1 text-left text-[17px] font-semibold text-[var(--color-accent)] active:opacity-60"
              >
                {doctor.shortName}
              </button>
              <dl className="flex flex-col">
                {COLUMNS.map((c) => (
                  <CardRow
                    key={c.key}
                    label={t(c.label)}
                    cell={buildFor(c, r)}
                  />
                ))}
              </dl>
            </li>
          )
        })}
        <li className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-3 text-[var(--color-text-muted)]">
          <p className="px-2 pb-1 text-[17px] font-semibold">{t('stats.group')}</p>
          <dl className="flex flex-col">
            {COLUMNS.map((c) => {
              const g = c.groupValue(data.group)
              const pg = c.groupValue(previous.group)
              const last =
                view === 'comparaison'
                  ? `${c.format(pg)}${g !== null && pg !== null ? ` (${fmtDelta(g - pg, c.deltaDigits)})` : ''}`
                  : undefined
              return <CardRow key={c.key} label={t(c.label)} cell={{ main: c.format(g), small: null, last, level: 'neutre' }} />
            })}
          </dl>
        </li>
      </ul>
    )
  }

  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
      <table className="w-full min-w-[34rem] border-collapse text-[15px]">
        <thead>
          <tr className="text-left text-[13px] text-[var(--color-text-muted)]">
            <th scope="col" className="sticky left-0 bg-[var(--color-surface)] px-3 py-2 font-medium">{t('stats.doctor')}</th>
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" className="px-3 py-2 text-right font-medium">{t(c.label)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const doctor = byId.get(r.doctorId)!
            return (
              <tr key={r.doctorId} className="border-t border-[var(--color-separator)]">
                <th scope="row" className="sticky left-0 bg-[var(--color-surface)] px-3 py-2 text-left align-top font-medium">
                  <button
                    type="button"
                    onClick={() => onSelectDoctor(r.doctorId)}
                    className="text-left text-[var(--color-accent)] active:opacity-60"
                  >
                    {doctor.shortName}
                  </button>
                </th>
                {COLUMNS.map((c) => (
                  <CellView
                    key={c.key}
                    cell={buildFor(c, r)}
                  />
                ))}
              </tr>
            )
          })}
          <tr className="border-t border-[var(--color-separator)] text-[var(--color-text-muted)]">
            <th scope="row" className="sticky left-0 bg-[var(--color-surface)] px-3 py-2 text-left font-medium">{t('stats.group')}</th>
            {COLUMNS.map((c) => {
              const g = c.groupValue(data.group)
              const pg = c.groupValue(previous.group)
              return (
                <td key={c.key} className="px-3 py-2 text-right align-top">
                  <span className="block text-[17px] font-semibold tabular-nums">{c.format(g)}</span>
                  {view === 'comparaison' && (
                    <span className="block text-[12px] tabular-nums">
                      {t('stats.lastYear', {
                        value: `${c.format(pg)}${g !== null && pg !== null ? ` (${fmtDelta(g - pg, c.deltaDigits)})` : ''}`,
                      })}
                    </span>
                  )}
                </td>
              )
            })}
          </tr>
        </tbody>
      </table>
    </div>
  )
}
