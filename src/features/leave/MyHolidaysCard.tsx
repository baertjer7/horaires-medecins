import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { countsInStats, todayIso } from '../../domain/doctors'
import { fmtShare } from '../../domain/format'
import { mergeOrHistory, OR_HISTORY_FROM_YEAR, orHistoryDates } from '../../domain/medals'
import { adviceForRange, myHolidaysCard } from '../../domain/myHolidays'
import type { MyHolidaysCard, OrAdvice, Verdict } from '../../domain/myHolidays'
import type { Assignment, Doctor, IsoDate, Settings } from '../../domain/types'
import { useT } from '../../i18n'
import { listDoctors } from '../../lib/api/doctors'
import { getPublishedMonths } from '../../lib/api/months'
import { getAssignments, getAssignmentsOnDates } from '../../lib/api/planning'
import { getSettings } from '../../lib/api/settings'

interface Loaded {
  doctors: Doctor[]
  settings: Settings
  /** Ce que le médecin a le droit de voir : les mois publiés ou clôturés (la base le garantit aussi). */
  assignments: Assignment[]
  history: Assignment[]
}

async function load(year: number): Promise<Loaded> {
  const [doctors, settings, all, published, history] = await Promise.all([
    listDoctors(),
    getSettings(),
    // Toute la fenêtre de 12 mois et l'année civile, plus le 1er janvier suivant (prochain férié prévu).
    getAssignments(`${year - 1}-01-01`, `${year + 1}-01-01`),
    getPublishedMonths(OR_HISTORY_FROM_YEAR, year + 1),
    getAssignmentsOnDates(orHistoryDates(OR_HISTORY_FROM_YEAR, year + 1)),
  ])
  const visible = (a: Assignment) => published.has(a.date.slice(0, 7))
  return {
    doctors,
    settings,
    assignments: all.filter(visible),
    history: mergeOrHistory(history.filter(visible), all.filter(visible)),
  }
}

const VERDICT_CLASS: Record<Verdict, string> = {
  ok: 'text-[var(--color-success)]',
  avoid: 'text-[var(--color-late-ink)]',
}

/** Verdict en couleur : « ✓ possible » ou « ! plutôt votre tour » ; `null` = déjà prévu. */
export function VerdictWord({ verdict }: { verdict: Verdict | null }) {
  const t = useT()
  if (verdict === null) return <span className="font-medium">{t('advice.planned')}</span>
  return <span className={`font-semibold ${VERDICT_CLASS[verdict]}`}>{t(`advice.verdict.${verdict}`)}</span>
}

function AdviceRow({ label, verdict }: { label: string; verdict: Verdict | null }) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-1.5 text-[14px]">
      <span className="min-w-0 font-medium">{label}</span>
      <span className="shrink-0 text-right"><VerdictWord verdict={verdict} /></span>
    </li>
  )
}

function Body({ card }: { card: MyHolidaysCard }) {
  const t = useT()
  const { advice } = card
  const orWhy = (o: OrAdvice, key: 'noel' | 'nouvelAn') => {
    const name = t(`advice.name.${key}`)
    // Le Nouvel An se nomme par l'année du 1er janvier.
    const year = o.last === null ? '' : String(key === 'nouvelAn' ? o.last + 1 : o.last)
    if (o.reason === 'planned') return t('advice.why.planned', { name })
    if (o.reason === 'lastTime') return t('advice.why.lastTime', { name, year })
    if (o.reason === 'othersFirst') return t('advice.why.othersFirst', { name })
    return o.last === null ? t('advice.why.myTurnNever', { name }) : t('advice.why.myTurn', { name, year })
  }
  const why = [orWhy(advice.noel, 'noel'), orWhy(advice.nouvelAn, 'nouvelAn')]
  if (advice.holidays !== null) why.push(t(`advice.why.holidays.${advice.holidays}`))
  if (advice.longWeekends !== null && card.longWeekends) {
    why.push(t('advice.why.lwe', { n: card.longWeekends.free, mean: fmtShare(card.longWeekends.mean) }))
  }
  if (card.penWord !== null) why.push(t(`advice.why.pen.${card.penWord}`))
  return (
    <>
      <ul className="mt-1 divide-y divide-[var(--color-separator)]">
        <AdviceRow label={t('advice.noel')} verdict={advice.noel.verdict} />
        <AdviceRow label={t('advice.nouvelAn')} verdict={advice.nouvelAn.verdict} />
        {advice.holidays !== null && <AdviceRow label={t('advice.holidays')} verdict={advice.holidays} />}
        {advice.longWeekends !== null && <AdviceRow label={t('advice.lwe')} verdict={advice.longWeekends} />}
      </ul>
      <details className="mt-2">
        <summary className="cursor-pointer text-[14px] font-medium text-[var(--color-accent)]">{t('advice.why')}</summary>
        <ul className="mt-1 space-y-1 text-[14px] text-[var(--color-text-muted)]">
          {why.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </details>
    </>
  )
}

export interface MyHolidaysState {
  staff: boolean
  status: 'loading' | 'error' | 'ready'
  card: MyHolidaysCard | null
  settings: Settings | null
}

/** Charge une fois les données de la carte (pour la carte et pour l'aide au moment de poser un congé). */
export function useMyHolidays(): MyHolidaysState {
  const { doctor } = useAuth()
  const today = todayIso()
  const year = Number(today.slice(0, 4))
  const staff = doctor !== null && countsInStats(doctor)
  const [data, setData] = useState<Loaded | 'error' | null>(null)

  useEffect(() => {
    if (!staff) return
    let active = true
    load(year)
      .then((d) => active && setData(d))
      .catch(() => active && setData('error'))
    return () => {
      active = false
    }
  }, [staff, year])

  const card = useMemo(
    () =>
      staff && doctor && data && data !== 'error'
        ? myHolidaysCard({
            assignments: data.assignments, history: data.history, doctors: data.doctors, settings: data.settings,
            doctorId: doctor.id, today,
          })
        : null,
    [staff, doctor, data, today],
  )
  return {
    staff,
    status: data === 'error' ? 'error' : data === null ? 'loading' : 'ready',
    card,
    settings: data && data !== 'error' ? data.settings : null,
  }
}

/**
 * Carte « Avant de poser vos congés » en haut de « Mes congés » : quatre verdicts (possible / plutôt votre tour),
 * et « Pourquoi ? » replié, une phrase par ligne. Chaque médecin du staff se voit lui seul ; aucun nom de
 * collègue, ni point ni médaille. Rien pour un médecin hors statistiques.
 */
export default function MyHolidaysCardView({ state }: { state: MyHolidaysState }) {
  const t = useT()
  if (!state.staff) return null
  return (
    <section
      aria-labelledby="mes-feries"
      className="mb-4 min-w-0 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3"
    >
      <h2 id="mes-feries" className="text-[17px] font-semibold">{t('advice.title')}</h2>
      {state.status === 'error' ? (
        <p className="mt-1 text-[13px] text-[var(--color-text-muted)]">{t('myHolidays.loadError')}</p>
      ) : state.status === 'loading' ? (
        <p className="mt-1 text-[13px] text-[var(--color-text-muted)]">{t('common.loading')}</p>
      ) : (
        state.card && <Body card={state.card} />
      )}
    </section>
  )
}

/** Au moment de poser un congé : les verdicts que ces dates touchent (rien si elles ne touchent rien). */
export function RangeAdvice({ state, start, end }: { state: MyHolidaysState; start: IsoDate; end: IsoDate }) {
  const t = useT()
  if (!state.card || !state.settings) return null
  const items = adviceForRange(state.card, start, end, state.settings)
  if (items.length === 0) return null
  const label = { noel: 'advice.noel', nouvelAn: 'advice.nouvelAn', holidays: 'advice.holidays', longWeekends: 'advice.lwe' } as const
  return (
    <div className="text-[13px]">
      <p className="text-[var(--color-text-muted)]">{t('advice.range')}</p>
      <ul>
        {items.map((x) => (
          <li key={x.key}>
            {t(label[x.key])} · <VerdictWord verdict={x.verdict} />
          </li>
        ))}
      </ul>
    </div>
  )
}
