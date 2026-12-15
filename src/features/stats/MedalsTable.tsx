import { Fragment } from 'react'
import { HolidayMedal } from '../../components/Medal'
import { fmtShare } from '../../domain/format'
import { MEDAL_EMOJI } from '../../domain/medals'
import type { Medal as MedalKind, ShiftLetter } from '../../domain/medals'
import type { MedalsReport, MedalsRow } from '../../domain/medalsReport'
import type { Doctor } from '../../domain/types'
import { holidayName, useLang, useT } from '../../i18n'
import { useNarrowScreen } from '../../lib/useNarrowScreen'
import type { TFunction } from '../../i18n'

const LETTER_KEY = { J: 'medals.letter.J', N: 'medals.letter.N', X: 'medals.letter.X' } as const
const SHIFT_KEY = { J: 'myHolidays.shift.J', N: 'myHolidays.shift.N', X: 'myHolidays.shift.X' } as const

const th = 'px-2 py-2 text-left text-[12px] font-medium text-[var(--color-text-muted)] align-bottom'
const td = 'px-2 py-1.5 align-top text-[13px] tabular-nums'
const stickyName = 'sticky left-0 z-[1] bg-[var(--color-surface)] px-2 py-1.5 text-left text-[14px] font-medium'

function gapText(row: MedalsRow, t: TFunction): string {
  if (row.gap === null || row.word === null) return '—'
  const n = Math.round(Math.abs(row.gap))
  return row.word === 'fair' ? t('balance.fair') : t(row.word === 'over' ? 'balance.holidays.over' : 'balance.holidays.under', { n })
}

/** Un médecin : une case par férié (médaille + J / N / X), puis ses points. */
function Row({
  row, name, report, staff, year,
}: { row: MedalsRow; name: string; report: MedalsReport; staff: boolean; year: number }) {
  const t = useT()
  const never = t('medals.never')
  return (
    <tr className="border-t border-[var(--color-separator)]">
      <th scope="row" className={stickyName}>{name}</th>
      {report.holidays.map((h) => {
        const letters: ShiftLetter[] | undefined = row.cells.get(h.date)
        return (
          <td key={h.date} className={`${td} text-center`}>
            {letters ? (
              <span
                aria-label={`${
                  h.dayMedal === h.nightMedal
                    ? t(`medal.${h.medal}`)
                    : t('medal.split', { day: t(`medal.${h.dayMedal}`), night: t(`medal.${h.nightMedal}`) })
                }, ${letters.map((l) => t(SHIFT_KEY[l])).join(', ')}`}
              >
                <span aria-hidden="true">
                  {h.dayMedal === h.nightMedal ? MEDAL_EMOJI[h.medal as MedalKind] : `${MEDAL_EMOJI[h.dayMedal]}${MEDAL_EMOJI[h.nightMedal]}`}
                </span>
                <span aria-hidden="true" className="ml-0.5 font-semibold">{letters.map((l) => t(LETTER_KEY[l])).join('')}</span>
              </span>
            ) : (
              <span className="text-[var(--color-text-muted)]">·</span>
            )}
          </td>
        )
      })}
      <td className={`${td} text-right font-semibold`} data-year={year}>{fmtShare(row.yearPoints)}</td>
      {staff && (
        <>
          <td className={`${td} text-right`}>{fmtShare(row.points12)}</td>
          <td className={`${td} text-right`}>{fmtShare(report.share)}</td>
          <td className={`${td} whitespace-nowrap`}>{gapText(row, t)}</td>
        </>
      )}
      <td className={td}>{row.lastNoel ?? never}</td>
      <td className={td}>{row.lastNouvelAn ?? never}</td>
      <td className={`${td} text-right`}>{staff ? (row.lweFree ?? '—') : row.lweShifts}</td>
    </tr>
  )
}

/** Téléphone : une carte par médecin (pas de défilement horizontal) ; seuls les fériés tenus sont listés. */
function Cards({
  report, doctors, rows, staff, year,
}: { report: MedalsReport; doctors: Map<string, Doctor>; rows: MedalsRow[]; staff: boolean; year: number; caption?: string }) {
  const t = useT()
  const never = t('medals.never')
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => {
        const held = report.holidays.filter((h) => row.cells.has(h.date))
        return (
          <li key={row.doctorId} className="rounded-[var(--radius-md)] bg-[var(--color-surface)] px-4 py-3">
            <h3 className="text-[15px] font-semibold">{doctors.get(row.doctorId)?.shortName ?? t('common.unknownDoctor')}</h3>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[14px]">
              <dt className="text-[var(--color-text-muted)]">{t('medals.col.year', { year })}</dt>
              <dd className="text-right font-semibold tabular-nums">{fmtShare(row.yearPoints)}</dd>
              {staff && (
                <>
                  <dt className="text-[var(--color-text-muted)]">{t('medals.col.months12')}</dt>
                  <dd className="text-right tabular-nums">{fmtShare(row.points12)}</dd>
                  <dt className="text-[var(--color-text-muted)]">{t('medals.col.share')}</dt>
                  <dd className="text-right tabular-nums">{fmtShare(report.share)}</dd>
                  <dt className="text-[var(--color-text-muted)]">{t('medals.col.gap')}</dt>
                  <dd className="text-right">{gapText(row, t)}</dd>
                </>
              )}
              <dt className="text-[var(--color-text-muted)]">{t('medals.col.noel')}</dt>
              <dd className="text-right tabular-nums">{row.lastNoel ?? never}</dd>
              <dt className="text-[var(--color-text-muted)]">{t('medals.col.nouvelAn')}</dt>
              <dd className="text-right tabular-nums">{row.lastNouvelAn ?? never}</dd>
              <dt className="text-[var(--color-text-muted)]">
                <span aria-hidden="true">🏖</span> {t(staff ? 'medals.col.lwe' : 'medals.col.lweShifts')}
              </dt>
              <dd className="text-right tabular-nums">{staff ? (row.lweFree ?? '—') : row.lweShifts}</dd>
            </dl>
            <p className="mt-2 text-[13px]">
              <span className="text-[var(--color-text-muted)]">{t('medals.held')} </span>
              {held.length === 0
                ? t('medals.noneHeld')
                : held.map((h, i) => {
                    const letters = row.cells.get(h.date)!
                    return (
                      <Fragment key={h.date}>
                        {i > 0 && ' · '}
                        <span className="whitespace-nowrap">
                          <HolidayMedal medal={h.medal} dayMedal={h.dayMedal} nightMedal={h.nightMedal} /> {h.date.slice(8)}/{h.date.slice(5, 7)}{' '}
                          <span className="font-semibold">{letters.map((l) => t(LETTER_KEY[l])).join('')}</span>
                        </span>
                      </Fragment>
                    )
                  })}
            </p>
          </li>
        )
      })}
    </ul>
  )
}

function Matrix({
  report, doctors, rows, staff, year, caption,
}: { report: MedalsReport; doctors: Map<string, Doctor>; rows: MedalsRow[]; staff: boolean; year: number; caption: string }) {
  const t = useT()
  const { lang } = useLang()
  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] bg-[var(--color-surface)]">
      <table className="w-max min-w-full border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className={`${th} sticky left-0 z-[1] bg-[var(--color-surface)]`}>{t('stats.doctor')}</th>
            {report.holidays.map((h) => (
              <th key={h.date} scope="col" className={`${th} min-w-[3.5rem] text-center`}>
                <span className="block"><HolidayMedal medal={h.medal} dayMedal={h.dayMedal} nightMedal={h.nightMedal} /></span>
                <span className="block tabular-nums">{h.date.slice(8)}/{h.date.slice(5, 7)}</span>
                <span className="block max-w-[4.5rem] break-words font-normal">{holidayName(h.label, lang)}</span>
              </th>
            ))}
            <th scope="col" className={`${th} text-right`}>{t('medals.col.year', { year })}</th>
            {staff && (
              <>
                <th scope="col" className={`${th} text-right`}>{t('medals.col.months12')}</th>
                <th scope="col" className={`${th} text-right`}>{t('medals.col.share')}</th>
                <th scope="col" className={th}>{t('medals.col.gap')}</th>
              </>
            )}
            <th scope="col" className={th}>{t('medals.col.noel')}</th>
            <th scope="col" className={th}>{t('medals.col.nouvelAn')}</th>
            <th scope="col" className={`${th} text-right`}>
              <span aria-hidden="true">🏖</span> {t(staff ? 'medals.col.lwe' : 'medals.col.lweShifts')}
              {staff && report.lweMean !== null && (
                <span className="block font-normal">{t('medals.col.lweMean', { mean: fmtShare(report.lweMean) })}</span>
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Row key={r.doctorId} row={r} name={doctors.get(r.doctorId)?.shortName ?? t('common.unknownDoctor')} report={report} staff={staff} year={year} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Statistiques › Médailles : médecins × fériés de l'année, points, part ; les hors statistiques à part, jamais classés. */
export default function MedalsTable({ report, doctors, year }: { report: MedalsReport; doctors: Doctor[]; year: number }) {
  const t = useT()
  const narrow = useNarrowScreen()
  const Section = narrow ? Cards : Matrix
  const byId = new Map(doctors.map((d) => [d.id, d]))
  const pct = report.totalShifts === 0 ? 0 : Math.round((report.outsideShifts / report.totalShifts) * 100)
  return (
    <div className="flex flex-col gap-4">
      <p className="px-1 text-[13px] text-[var(--color-text-muted)]">{t('medals.note')}</p>
      <Section report={report} doctors={byId} rows={report.staff} staff year={year} caption={t('medals.caption', { year })} />
      {report.outside.length > 0 && (
        <section aria-labelledby="medals-outside" className="flex flex-col gap-2">
          <h2 id="medals-outside" className="px-1 text-[15px] font-semibold">{t('medals.outside.title')}</h2>
          <p className="px-1 text-[13px] text-[var(--color-text-muted)]">{t('medals.outside.note')}</p>
          <Section report={report} doctors={byId} rows={report.outside} staff={false} year={year} caption={`${t('medals.outside.title')} · ${t('medals.caption', { year })}`} />
        </section>
      )}
      <p className="px-1 text-[13px] text-[var(--color-text-muted)]">
        {t('medals.footer', { n: report.outsideShifts, total: report.totalShifts, pct })}
      </p>
    </div>
  )
}
