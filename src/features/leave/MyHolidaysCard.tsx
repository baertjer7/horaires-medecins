import { useEffect, useId, useMemo, useState } from 'react'
import AnchoredPopover from '../../components/AnchoredPopover'
import Medal, { HolidayMedal } from '../../components/Medal'
import { useAuth } from '../../auth/AuthProvider'
import { countsInStats, todayIso } from '../../domain/doctors'
import { fmtScore, fmtShare } from '../../domain/format'
import { MEDAL_EMOJI, MEDAL_POINTS, mergeOrHistory, OR_HISTORY_FROM_YEAR, orHistoryDates } from '../../domain/medals'
import type { Medal as MedalKind, ShiftLetter } from '../../domain/medals'
import { adviceForRange, myHolidaysCard } from '../../domain/myHolidays'
import type { MyHolidaysCard, Verdict } from '../../domain/myHolidays'
import type { Assignment, Doctor, IsoDate, Settings } from '../../domain/types'
import { holidayName, monthNames, useLang, useT, weekdayNames } from '../../i18n'
import type { Lang } from '../../i18n'
import { weekday } from '../../domain/calendar'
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

const SHIFT_KEY = { J: 'myHolidays.shift.J', N: 'myHolidays.shift.N', X: 'myHolidays.shift.X' } as const
const MEDALS: MedalKind[] = ['or', 'argent', 'bronze']

const shortDate = (date: string, lang: Lang): string =>
  `${Number(date.slice(8))} ${monthNames(lang)[Number(date.slice(5, 7)) - 1].toLowerCase()}`
const fullDate = (date: string, lang: Lang): string =>
  `${weekdayNames(lang)[weekday(date) - 1].toLowerCase()} ${shortDate(date, lang)} ${date.slice(0, 4)}`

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

/** Position anonyme de chaque médecin du staff : des points, jamais de nom. La moyenne est un trait, moi un rond plein. */
function Strip({ card }: { card: MyHolidaysCard }) {
  const t = useT()
  const share = card.share ?? 0
  const all = [...card.strip.points, card.strip.me, share]
  const max = Math.max(1, ...all)
  const min = Math.min(...all, 0)
  const at = (v: number) => `${((v - min) / (max - min)) * 100}%`
  const label = t('myHolidays.strip.label', {
    min: fmtShare(Math.min(...card.strip.points, card.strip.me)),
    max: fmtShare(Math.max(...card.strip.points, card.strip.me)),
    share: fmtShare(card.share),
    me: fmtShare(card.strip.me),
  })
  return (
    <div className="mt-2">
      <div role="img" aria-label={label} className="relative mx-2 h-7">
        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded bg-[var(--color-separator)]" />
        {card.strip.points.map((p, i) => (
          <span
            key={i}
            aria-hidden="true"
            data-dot="colleague"
            className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--color-text-muted)] opacity-40"
            style={{ left: at(p) }}
          />
        ))}
        <span
          aria-hidden="true"
          data-dot="mean"
          className="absolute top-1/2 h-6 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-[var(--color-text)]"
          style={{ left: at(share) }}
        />
        <span
          aria-hidden="true"
          data-dot="me"
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--color-bg)] bg-[var(--color-accent)] shadow-[var(--shadow-soft)]"
          style={{ left: at(card.strip.me) }}
        />
      </div>
      <p aria-hidden="true" className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] text-[var(--color-text-muted)]">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-3 rounded-full bg-[var(--color-accent)]" />
          {t('myHolidays.strip.me')}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-3.5 w-0.5 bg-[var(--color-text)]" />
          {t('myHolidays.strip.mean')}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-2.5 rounded-full bg-[var(--color-text-muted)] opacity-40" />
          {t('myHolidays.strip.others')}
        </span>
      </p>
    </div>
  )
}

const VERDICT_CLASS: Record<Verdict, string> = {
  ok: 'text-[var(--color-success)]',
  neutral: 'text-[var(--color-text-muted)]',
  avoid: 'text-[var(--color-late-ink)]',
}

/** Verdict en couleur : « ✓ vous pouvez », « = comme les autres », « ! plutôt à éviter » ; `null` = déjà prévu. */
export function VerdictWord({ verdict }: { verdict: Verdict | null }) {
  const t = useT()
  if (verdict === null) return <span className="font-medium">{t('advice.planned')}</span>
  return <span className={`font-semibold ${VERDICT_CLASS[verdict]}`}>{t(`advice.verdict.${verdict}`)}</span>
}

/** Médaille en petit ; un toucher l'affiche en grand avec sa valeur. */
function MedalButton({ medal, dayMedal, nightMedal }: { medal: MedalKind; dayMedal: MedalKind; nightMedal: MedalKind }) {
  const t = useT()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const id = useId()
  const kinds = dayMedal === nightMedal ? [medal] : [dayMedal, nightMedal]
  return (
    <>
      <button
        type="button"
        className="inline-flex text-[11px] leading-none align-middle"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        aria-expanded={anchor !== null}
      >
        <HolidayMedal medal={medal} dayMedal={dayMedal} nightMedal={nightMedal} />
      </button>
      {anchor && (
        <AnchoredPopover anchor={anchor} labelledBy={id} onClose={() => setAnchor(null)}>
          <div className="px-4 py-3 text-center">
            <p aria-hidden="true" className="text-[44px] leading-none">{kinds.map((k) => MEDAL_EMOJI[k]).join(' ')}</p>
            <p id={id} className="mt-2 text-[15px] font-semibold">
              {dayMedal === nightMedal ? t(`medal.${medal}`) : t('medal.split', { day: t(`medal.${dayMedal}`), night: t(`medal.${nightMedal}`) })}
            </p>
            {kinds.map((k) => (
              <p key={k} className="text-[13px] text-[var(--color-text-muted)]">
                {kinds.length === 1
                  ? t('advice.medalValueOne', { points: MEDAL_POINTS[k], half: fmtShare(MEDAL_POINTS[k] / 2) })
                  : t('advice.medalValue', { medal: t(`medal.${k}`), points: MEDAL_POINTS[k], half: fmtShare(MEDAL_POINTS[k] / 2) })}
              </p>
            ))}
          </div>
        </AnchoredPopover>
      )}
    </>
  )
}

function AdviceRow({ label, info, verdict }: { label: string; info: string; verdict: Verdict | null }) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="min-w-0">
        <span className="text-[14px] font-medium">{label}</span>{' '}
        <span className="text-[12px] text-[var(--color-text-muted)]">· {info}</span>
      </span>
      <span className="shrink-0 text-right text-[13px]"><VerdictWord verdict={verdict} /></span>
    </li>
  )
}

const OR_COLUMNS = ['24/12', '25/12', '31/12', '01/01']

function Body({ card, lang }: { card: MyHolidaysCard; lang: Lang }) {
  const t = useT()
  const shiftWords = (letters: ShiftLetter[]) => letters.map((l) => t(SHIFT_KEY[l])).join(', ')
  const n = card.gap === null ? 0 : Math.round(Math.abs(card.gap))
  const word =
    card.word === null ? null
    : card.word === 'fair' ? t('balance.fair')
    : card.word === 'over' ? t('balance.holidays.over', { n })
    : t('balance.holidays.under', { n })
  const thanks = card.gap !== null && card.gap >= 1 ? t('myHolidays.thanks', { n: Math.round(card.gap) }) : null
  const orInfo = (last: number | null) => t('advice.last', { year: last === null ? t('myHolidays.never') : String(last) })
  const { advice } = card
  return (
    <>
      <ul className="mt-1 divide-y divide-[var(--color-separator)]">
        <AdviceRow label={t('advice.noel')} info={orInfo(advice.noel.last)} verdict={advice.noel.verdict} />
        <AdviceRow label={t('advice.nouvelAn')} info={orInfo(advice.nouvelAn.last)} verdict={advice.nouvelAn.verdict} />
        {advice.holidays !== null && (
          <AdviceRow
            label={t('advice.holidays')}
            info={t('advice.points', { points: fmtShare(card.points12), share: fmtShare(card.share) })}
            verdict={advice.holidays}
          />
        )}
        {advice.longWeekends !== null && card.longWeekends && (
          <AdviceRow
            label={t('advice.lwe')}
            info={t('advice.lweInfo', { n: card.longWeekends.free, mean: fmtShare(card.longWeekends.mean) })}
            verdict={advice.longWeekends}
          />
        )}
      </ul>
      <details className="mt-2 group">
        <summary className="cursor-pointer text-[14px] font-medium text-[var(--color-accent)]">{t('advice.details')}</summary>

        <h3 className="mt-3 text-[14px] font-semibold">{t('advice.orTitle')}</h3>
        <table className="mt-1 w-full text-[13px] tabular-nums">
          <thead>
            <tr className="text-[var(--color-text-muted)]">
              <th scope="col" className="text-left font-normal"><span className="sr-only">{t('advice.season')}</span></th>
              {OR_COLUMNS.map((c) => <th key={c} scope="col" className="font-normal">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {card.orSeasons.map((s) => (
              <tr key={s.season}>
                <th scope="row" className="py-0.5 text-left font-normal">{`${s.season}-${s.season + 1}`}</th>
                {s.cells.map((letters, i) => (
                  <td key={i} className="text-center font-medium">{letters.length ? letters.join(' ') : '—'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        <h3 className="mt-4 text-[14px] font-semibold">{t('myHolidays.title', { year: card.year })}</h3>
        <p className="flex flex-wrap items-baseline gap-x-3 text-[13px]">
          {MEDALS.map((m) => (
            <span key={m} className="whitespace-nowrap">
              <span className="text-[11px]"><Medal medal={m} /></span> <span className="font-semibold tabular-nums">{card.counts[m]}</span>
            </span>
          ))}
          <span className="text-[var(--color-text-muted)]">{t('myHolidays.summary', { points: fmtShare(card.yearPoints) })}</span>
        </p>
        <ul className="mt-1 divide-y divide-[var(--color-separator)]">
          {card.rows.map((r) => (
            <li key={r.date} className="flex items-baseline justify-between gap-3 py-1 text-[13px]">
              <span className="min-w-0">
                <MedalButton medal={r.medal} dayMedal={r.dayMedal} nightMedal={r.nightMedal} /> {holidayName(r.label, lang)}{' '}
                <span className="whitespace-nowrap text-[12px] text-[var(--color-text-muted)]">· {shortDate(r.date, lang)}</span>
              </span>
              <span className={`shrink-0 text-right text-[12px] ${r.status === 'none' ? 'text-[var(--color-text-muted)]' : 'font-medium'}`}>
                {r.status === 'none' ? t('myHolidays.status.none') : `${t(`myHolidays.status.${r.status}`)} · ${shiftWords(r.letters)}`}
              </span>
            </li>
          ))}
        </ul>

        {card.lweList.length > 0 && (
          <>
            <h3 className="mt-4 text-[14px] font-semibold">{t('advice.lweTitle')}</h3>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              {card.lweList.map((b) => (
                <li key={b.key} className="whitespace-nowrap">
                  {holidayName(b.label, lang)}{' '}
                  <span className={b.free ? 'text-[var(--color-success)]' : 'text-[var(--color-text-muted)]'}>
                    {t(b.free ? 'advice.lweFree' : 'advice.lweWorked')}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        <h3 className="mt-4 text-[14px] font-semibold">{t('myHolidays.share.title')}</h3>
        {card.share === null ? (
          <p className="text-[13px] text-[var(--color-text-muted)]">{t('myHolidays.share.none')}</p>
        ) : (
          <>
            <p className="text-[14px]">
              {t('myHolidays.share.mine', { points: fmtShare(card.points12), share: fmtShare(card.share) })}
              {word && <span className="font-medium"> · {word}</span>}
            </p>
            <Strip card={card} />
            {thanks && <p className="mt-1 text-[14px] text-[var(--color-success)]">{thanks}</p>}
          </>
        )}
        {card.next && (
          <p className="mt-2 text-[14px]">
            {t('myHolidays.next', { name: holidayName(card.next.label, lang), date: fullDate(card.next.date, lang) })}
          </p>
        )}
        {card.penibilite !== null && card.penWord !== null && (
          <p className="mt-1 text-[14px]">
            <span aria-hidden="true">⚖️</span> {t('myHolidays.pen', { value: fmtScore(card.penibilite) })}
            <span className="font-medium"> · {t(`myHolidays.pen.${card.penWord}`)}</span>
          </p>
        )}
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
 * Carte « Avant de poser vos congés » en haut de « Mes congés » : quatre verdicts, le détail replié. Chaque médecin
 * du staff se voit lui seul, comparé à l'équipe sans nom. Rien pour un médecin hors statistiques.
 */
export default function MyHolidaysCardView({ state }: { state: MyHolidaysState }) {
  const t = useT()
  const { lang } = useLang()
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
        state.card && <Body card={state.card} lang={lang} />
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
