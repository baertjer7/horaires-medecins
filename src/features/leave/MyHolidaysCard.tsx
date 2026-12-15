import { useEffect, useMemo, useState } from 'react'
import Medal, { HolidayMedal } from '../../components/Medal'
import { useAuth } from '../../auth/AuthProvider'
import { countsInStats, todayIso } from '../../domain/doctors'
import { fmtScore, fmtShare } from '../../domain/format'
import { mergeOrHistory, OR_HISTORY_FROM_YEAR, orHistoryDates } from '../../domain/medals'
import type { Medal as MedalKind, ShiftLetter } from '../../domain/medals'
import { myHolidaysCard } from '../../domain/myHolidays'
import type { MyHolidaysCard } from '../../domain/myHolidays'
import type { Assignment, Doctor, Settings } from '../../domain/types'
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
  return (
    <>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 text-[14px]">
        {MEDALS.map((m) => (
          <span key={m} className="whitespace-nowrap">
            <Medal medal={m} /> <span className="font-semibold tabular-nums">{card.counts[m]}</span>
          </span>
        ))}
      </p>
      <p className="text-[13px] text-[var(--color-text-muted)]">{t('myHolidays.summary', { points: fmtShare(card.yearPoints) })}</p>

      <ul className="mt-3 divide-y divide-[var(--color-separator)]">
        {card.rows.map((r) => (
          <li key={r.date} className="flex items-baseline justify-between gap-3 py-1.5 text-[14px]">
            <span className="min-w-0">
              <HolidayMedal medal={r.medal} dayMedal={r.dayMedal} nightMedal={r.nightMedal} /> {holidayName(r.label, lang)}{' '}
              <span className="whitespace-nowrap text-[13px] text-[var(--color-text-muted)]">· {shortDate(r.date, lang)}</span>
            </span>
            <span className={`shrink-0 text-right text-[13px] ${r.status === 'none' ? 'text-[var(--color-text-muted)]' : 'font-medium'}`}>
              {r.status === 'none' ? t('myHolidays.status.none') : `${t(`myHolidays.status.${r.status}`)} · ${shiftWords(r.letters)}`}
            </span>
          </li>
        ))}
      </ul>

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

      <p className="mt-3 text-[14px]">
        {t('myHolidays.lastNoel', { year: card.lastNoel ?? t('myHolidays.never') })}
        <br />
        {t('myHolidays.lastNouvelAn', { year: card.lastNouvelAn ?? t('myHolidays.never') })}
      </p>
      {card.next && (
        <p className="mt-1 text-[14px]">
          {t('myHolidays.next', { name: holidayName(card.next.label, lang), date: fullDate(card.next.date, lang) })}
        </p>
      )}
      {card.longWeekends && (
        <p className="mt-1 text-[14px]">
          <span aria-hidden="true">🏖</span>{' '}
          {t('myHolidays.lwe', { n: card.longWeekends.free, mean: fmtShare(card.longWeekends.mean) })}
        </p>
      )}
      {card.penibilite !== null && card.penWord !== null && (
        <p className="mt-1 text-[14px]">
          <span aria-hidden="true">⚖️</span> {t('myHolidays.pen', { value: fmtScore(card.penibilite) })}
          <span className="font-medium"> · {t(`myHolidays.pen.${card.penWord}`)}</span>
        </p>
      )}
    </>
  )
}

/**
 * Carte « Mes fériés » en haut de « Mes congés » : chaque médecin du staff se voit lui seul, comparé à l'équipe
 * sans nom (points de chacun, jamais de qui). Rien pour un médecin hors statistiques.
 */
export default function MyHolidaysCardView() {
  const { doctor } = useAuth()
  const t = useT()
  const { lang } = useLang()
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

  if (!staff) return null
  return (
    <section
      aria-labelledby="mes-feries"
      className="mb-4 min-w-0 rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3"
    >
      <h2 id="mes-feries" className="text-[17px] font-semibold">{t('myHolidays.title', { year })}</h2>
      {data === 'error' ? (
        <p className="mt-1 text-[13px] text-[var(--color-text-muted)]">{t('myHolidays.loadError')}</p>
      ) : data === null ? (
        <p className="mt-1 text-[13px] text-[var(--color-text-muted)]">{t('common.loading')}</p>
      ) : (
        card && <Body card={card} lang={lang} />
      )}
    </section>
  )
}
