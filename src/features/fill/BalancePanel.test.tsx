import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as balance from '../../domain/balance'
import type { DoctorBalance, IndicatorBalance } from '../../domain/balance'
import type { Assignment, Doctor } from '../../domain/types'
import { DEFAULT_SETTINGS } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import BalancePanel from './BalancePanel'

// Les cas « tout dans la cible » sont difficiles à fabriquer avec de vraies heures : on peut les imposer.
const forced = vi.hoisted(() => ({ rows: null as unknown }))
vi.mock('../../domain/balance', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../domain/balance')>()
  return {
    ...real,
    doctorBalances: (input: Parameters<typeof real.doctorBalances>[0]) => {
      const out = real.doctorBalances(input)
      return forced.rows ? { ...out, rows: forced.rows as DoctorBalance[] } : out
    },
  }
})

const doc = (id: string, name: string): Doctor => ({
  id, displayName: name, shortName: name, color: '1', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
})
const doctors = ['Martin', 'Bernard', 'Leroy', 'Petit', 'Dupont', 'Remy'].map((n, i) => doc(`d${i}`, n))

let n = 0
const a = (date: string, post: Assignment['post'], doctorId: string): Assignment => ({
  id: `a${++n}`, date, post, doctorId,
})

/** Janvier = « avant », février (rempli en partie) = « avec ce mois ». */
const january = [
  a('2027-01-15', 'J1', 'd0'), a('2027-01-16', 'J1', 'd0'), a('2027-01-17', 'N1', 'd1'), a('2027-01-18', 'N1', 'd1'),
  a('2027-01-19', 'J1', 'd2'), a('2027-01-10', 'J1', 'd3'), a('2027-01-11', 'N2', 'd3'), a('2027-01-12', 'J2', 'd4'),
]
const february = [
  a('2027-02-02', 'J1', 'd0'), a('2027-02-03', 'J2', 'd0'), a('2027-02-04', 'N1', 'd1'), a('2027-02-05', 'J1', 'd2'),
  a('2027-02-06', 'J1', 'd2'), a('2027-02-07', 'N2', 'd3'), a('2027-02-09', 'J1', 'd4'),
]

function renderPanel(props: Partial<React.ComponentProps<typeof BalancePanel>> = {}, lang: 'fr' | 'nl' = 'fr') {
  localStorage.setItem('langue', lang)
  const all = {
    year: 2027, month: 2, assignments: [...january, ...february], doctors, settings: DEFAULT_SETTINGS, ...props,
  }
  const view = render(<I18nProvider><BalancePanel {...all} /></I18nProvider>)
  return {
    ...view,
    update: (next: Partial<typeof all>) =>
      view.rerender(<I18nProvider><BalancePanel {...all} {...next} /></I18nProvider>),
  }
}

/** `fmtPct` écrit une espace insécable avant « % ». */
const nbsp = (text: string): string => text.replace(/ %/g, '\u00a0%')
const card = (name: string) => screen.getByRole('heading', { name }).closest('li')!
const line = (name: string, indicator: string) =>
  within(card(name)).getByText(indicator).closest('li')!

beforeEach(() => {
  forced.rows = null
  localStorage.clear()
})

describe('BalancePanel', () => {
  it('affiche l’en-tête avec les cibles (FR)', () => {
    renderPanel()
    expect(
      screen.getByRole('heading', { name: nbsp('Vers où on va · cible : nuits 33 % · week-ends au prorata (max. temps plein) · pénibilité 1,00') }),
    ).toBeInTheDocument()
  })

  it('affiche l’en-tête avec les cibles (NL)', () => {
    renderPanel({}, 'nl')
    expect(
      screen.getByRole('heading', { name: nbsp('Waar gaan we naartoe · doel: nachten 33 % · weekends naar verhouding (max. voltijds) · zwaarte 1,00') }),
    ).toBeInTheDocument()
  })

  const ind = (over: Partial<IndicatorBalance> = {}): IndicatorBalance => ({
    before: 40, after: 52, target: 42, gap: 10, shiftGap: 2, hourGap: null, status: 'same', level: 0, ...over,
  })
  const pen = (over: Partial<IndicatorBalance> = {}): IndicatorBalance =>
    ind({ before: 1.03, after: 1.08, target: 1, gap: 0.08, shiftGap: null, ...over })
  const make = (id: string, nights: IndicatorBalance, weekends: IndicatorBalance, p: IndicatorBalance): DoctorBalance => ({
    doctorId: id, indicators: { pctNight: nights, pctWeekend: weekends, penibilite: p }, holidays: null, longWeekends: null, score: 1,
    weekend: weekends.hourGap === null ? null : { done: 50 + weekends.hourGap, target: 50, gap: weekends.hourGap },
  })

  it('dit les écarts en shifts, la pénibilité en mots et la cible en petit (FR)', () => {
    forced.rows = [
      make('d0', ind({ shiftGap: 2 }), ind({ hourGap: -50, after: 20, target: 35, gap: -15 }), pen()),
      make('d1', ind({ shiftGap: -1 }), ind({ hourGap: 12 }), pen({ gap: 0.12 })),
      make('d2', ind({ shiftGap: -2 }), ind({ hourGap: 0 }), pen({ gap: -0.07, after: 0.93 })),
    ] satisfies DoctorBalance[]
    renderPanel()
    const n = line('Martin', 'Nuits')
    expect(n).toHaveTextContent('2 de trop → lui en donner moins')
    expect(n).toHaveTextContent('52 % · cible 42 %')
    expect(line('Martin', 'Week-ends')).toHaveTextContent('il en manque 50 h (≈ 4 shifts) → lui en donner plus')
    expect(line('Martin', 'Week-ends')).toHaveTextContent('0 h · cible 50 h')
    expect(line('Martin', 'Pénibilité')).toHaveTextContent('un peu trop de shifts lourds → lui en donner des plus légers')
    expect(line('Martin', 'Pénibilité')).toHaveTextContent('1,08 · cible 1,00')
    expect(line('Bernard', 'Nuits')).toHaveTextContent('✓ juste')
    expect(line('Bernard', 'Week-ends')).toHaveTextContent('✓ juste')
    expect(line('Bernard', 'Pénibilité')).toHaveTextContent('beaucoup trop de shifts lourds')
    expect(line('Leroy', 'Nuits')).toHaveTextContent('il en manque 2')
    expect(line('Leroy', 'Pénibilité')).toHaveTextContent('pas assez de shifts lourds → il peut en prendre des plus lourds')
    expect(screen.queryByText(/il en manque 1/)).not.toBeInTheDocument()
  })

  it('singulier : « 1 de trop » n’existe pas (nuits, écart ±1 = juste)', () => {
    forced.rows = [make('d0', ind({ shiftGap: 3 }), ind({ hourGap: -12 }), pen({ gap: 0 }))] satisfies DoctorBalance[]
    renderPanel()
    expect(line('Martin', 'Nuits')).toHaveTextContent('3 de trop')
    expect(line('Martin', 'Week-ends')).toHaveTextContent('✓ juste')
  })

  it('week-ends en heures : juste jusqu’à 12 h, puis « {h} h de trop / il en manque {h} h (≈ n shifts) »', () => {
    forced.rows = [
      make('d0', ind({ shiftGap: 0 }), ind({ hourGap: 12 }), pen({ gap: 0 })),
      make('d1', ind({ shiftGap: 0 }), ind({ hourGap: 12.4 }), pen({ gap: 0 })),
      make('d2', ind({ shiftGap: 0 }), ind({ hourGap: -13 }), pen({ gap: 0 })),
      make('d3', ind({ shiftGap: 0 }), ind({ hourGap: 18 }), pen({ gap: 0 })),
      make('d4', ind({ shiftGap: 0 }), ind({ hourGap: 100 }), pen({ gap: 0 })),
    ] satisfies DoctorBalance[]
    renderPanel()
    expect(line('Martin', 'Week-ends')).toHaveTextContent('✓ juste')
    expect(line('Bernard', 'Week-ends')).toHaveTextContent('12 h de trop (≈ 1 shift) → lui en donner moins')
    expect(line('Leroy', 'Week-ends')).toHaveTextContent('il en manque 13 h (≈ 1 shift) → lui en donner plus')
    expect(line('Petit', 'Week-ends')).toHaveTextContent('18 h de trop (≈ 2 shifts)')
    expect(line('Dupont', 'Week-ends')).toHaveTextContent('100 h de trop (≈ 8 shifts)')
    expect(line('Dupont', 'Week-ends')).toHaveTextContent('150 h · cible 50 h')
  })

  it('week-ends en heures (NL)', () => {
    forced.rows = [
      make('d0', ind({ shiftGap: 0 }), ind({ hourGap: 30 }), pen({ gap: 0 })),
      make('d1', ind({ shiftGap: 0 }), ind({ hourGap: -13 }), pen({ gap: 0 })),
    ] satisfies DoctorBalance[]
    renderPanel({}, 'nl')
    expect(line('Martin', 'Weekends')).toHaveTextContent('30 u te veel (≈ 3 shifts) → geef hem er minder')
    expect(line('Martin', 'Weekends')).toHaveTextContent('80 u · doel 50 u')
    expect(line('Bernard', 'Weekends')).toHaveTextContent('er ontbreken 13 u (≈ 1 shift) → geef hem er meer')
  })

  it('ligne « Ce mois-ci » : rouge si ça s’éloigne, verte si ça se rapproche seulement, absente sinon', () => {
    forced.rows = [
      make('d0', ind({ status: 'further' }), ind({ status: 'closer' }), pen()),
      make('d1', ind({ status: 'closer' }), ind({ status: 'closer' }), pen()),
      make('d2', ind(), ind(), pen()),
    ] satisfies DoctorBalance[]
    renderPanel()
    const red = within(card('Martin')).getByText('ça s’éloigne de la cible (nuits)')
    expect(red).toHaveClass('text-[var(--color-danger)]')
    expect(within(card('Martin')).getByText(/Ce mois-ci/)).toBeInTheDocument()
    const green = within(card('Bernard')).getByText('ça se rapproche de la cible (nuits, week-ends)')
    expect(green).toHaveClass('text-[var(--color-success)]')
    expect(within(card('Leroy')).queryByText(/Ce mois-ci/)).not.toBeInTheDocument()
  })

  it('dit la même chose en NL', () => {
    forced.rows = [
      make('d0', ind({ shiftGap: 2, status: 'further' }), ind({ hourGap: -50 }), pen({ gap: 0.12 })),
      make('d1', ind({ shiftGap: 0 }), ind({ hourGap: 0 }), pen({ gap: 0 })),
    ] satisfies DoctorBalance[]
    renderPanel({}, 'nl')
    expect(line('Martin', 'Nachten')).toHaveTextContent('2 te veel → geef hem er minder')
    expect(line('Martin', 'Weekends')).toHaveTextContent('er ontbreken 50 u (≈ 4 shifts) → geef hem er meer')
    expect(line('Martin', 'Zwaarte')).toHaveTextContent('veel te veel zware shifts → geef hem lichtere')
    expect(within(card('Martin')).getByText('verder van het doel (nachten)')).toBeInTheDocument()
    expect(screen.getByText('✓ 1 arts zit binnen het doel')).toBeInTheDocument()
  })

  it('avec de vraies attributions : écarts en shifts calculés par le domaine', () => {
    renderPanel()
    // Petit : 2 shifts dont 1 nuit sur 2 ; cible = pool des médecins comptés (33 %) → 1 − round(0,66) = 0
    expect(line('Petit', 'Nuits')).toHaveTextContent('✓ juste')
    expect(line('Petit', 'Nuits')).toHaveTextContent('66 % · cible 33 %')
  })

  it('suit l’ordre de rows (les plus éloignés d’abord)', () => {
    renderPanel()
    const names = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    expect(names).toEqual(['Bernard', 'Dupont', 'Petit', 'Remy', 'Leroy', 'Martin'])
  })

  it('un médecin sans aucun shift : « pas encore d’historique », aucune phrase d’écart', () => {
    renderPanel()
    const c = card('Remy')
    expect(c).toHaveTextContent('pas encore d’historique')
    expect(c).not.toHaveTextContent(/de trop|il en manque|juste/)
  })

  it('met à jour l’affichage quand les attributions changent', () => {
    const { update } = renderPanel()
    expect(card('Remy')).toHaveTextContent('pas encore d’historique')
    update({ assignments: [...january, ...february, a('2027-02-20', 'N1', 'd5')] })
    expect(card('Remy')).not.toHaveTextContent('pas encore d’historique')
    expect(line('Remy', 'Nuits')).toHaveTextContent('100 % · cible 37 %')
  })

  it('premier mois de la période : pas de ligne « Ce mois-ci »', () => {
    renderPanel({ month: 1, assignments: january })
    expect(screen.queryByText(/Ce mois-ci/)).not.toBeInTheDocument()
  })

  it('période valide mais aucun shift compté : message « aucun shift », pas de cibles inventées', () => {
    renderPanel({ month: 1, assignments: [] })
    expect(screen.getByText(/Aucun shift rempli depuis le début des statistiques/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 4 })).not.toBeInTheDocument()
  })

  it('mois antérieur à statsStart : message, aucune carte', () => {
    renderPanel({ year: 2026, month: 11, assignments: [] })
    expect(screen.getByText('Statistiques à partir du 1 décembre 2026')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 4 })).not.toBeInTheDocument()
  })

  it('mois antérieur à statsStart en NL', () => {
    renderPanel({ year: 2026, month: 11, assignments: [] }, 'nl')
    expect(screen.getByText('Statistieken vanaf 1 december 2026')).toBeInTheDocument()
  })

  describe('médecins dans la cible', () => {
    const fair = () => make('x', ind({ shiftGap: 0, after: 42 }), ind({ hourGap: 6 }), pen({ gap: 0.01 }))
    const fairRow = (id: string): DoctorBalance => ({ ...fair(), doctorId: id, score: 0 })

    it('regroupe sous « ✓ n médecins sont dans la cible » ceux dont tout est juste', () => {
      forced.rows = [
        make('d0', ind({ shiftGap: 2 }), ind({ hourGap: 0 }), pen({ gap: 0 })),
        fairRow('d1'), fairRow('d2'), fairRow('d3'),
      ] satisfies DoctorBalance[]
      renderPanel()
      const details = screen.getByText('✓ 3 médecins sont dans la cible').closest('details')!
      expect(details).not.toHaveAttribute('open')
      expect(within(details).getByRole('heading', { name: 'Bernard' })).toBeInTheDocument()
      const outside = screen.getAllByRole('heading', { level: 4 }).filter((h) => !details.contains(h))
      expect(outside.map((h) => h.textContent)).toEqual(['Martin'])
    })

    it('au singulier', () => {
      forced.rows = [fairRow('d1')] satisfies DoctorBalance[]
      renderPanel()
      expect(screen.getByText('✓ 1 médecin est dans la cible')).toBeInTheDocument()
    })

    it('un écart de 2 shifts (nuits) ou de 13 h (week-ends), une pénibilité hors seuil ou un médecin sans historique ne sont pas repliés', () => {
      forced.rows = [
        make('d0', ind({ shiftGap: 0 }), ind({ hourGap: -13 }), pen({ gap: 0 })),
        make('d1', ind({ shiftGap: 0 }), ind({ hourGap: 0 }), pen({ gap: 0.06 })),
        make('d2', ind({ shiftGap: null }), ind({ hourGap: null }), pen({ gap: null })),
      ] satisfies DoctorBalance[]
      renderPanel()
      expect(document.querySelector('details')).toBeNull()
      expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(3)
    })
  })

  describe('indicateur d’excès actif', () => {
    const lvl = (shiftGap: number, level: balance.ExcessLevel) => ind({ shiftGap, level })
    const lvh = (hourGap: number, level: balance.ExcessLevel) => ind({ hourGap, level })
    const names = () => screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    const rows = (): DoctorBalance[] => [
      // ordre « actuel » : d0, d1, d2, d3, d4 (scores décroissants)
      { ...make('d0', lvl(2, 1), lvh(0, 0), pen({ gap: 0, level: 0 })), score: 5 },
      { ...make('d1', lvl(-3, -2), lvh(0, 0), pen({ gap: 0, level: 0 })), score: 4 },
      { ...make('d2', lvl(6, 3), lvh(0, 0), pen({ gap: 0, level: 0 })), score: 3 },
      { ...make('d3', lvl(3, 2), lvh(0, 0), pen({ gap: 0, level: 0 })), score: 2 },
      { ...make('d4', lvl(5, 3), lvh(0, 0), pen({ gap: 0, level: 0 })), score: 1 },
    ]

    it('« Aucun » ou pas d’indicateur : ordre inchangé, aucun rond', () => {
      forced.rows = rows()
      renderPanel({ excessIndicator: 'none' })
      expect(names()).toEqual(['Martin', 'Bernard', 'Leroy', 'Petit', 'Dupont'])
      expect(document.querySelector('[data-excess-dot]')).toBeNull()
    })

    it('Nuits : les 3 plus en trop (écart en shifts) passent en tête, puis le reste dans l’ordre actuel', () => {
      forced.rows = rows()
      renderPanel({ excessIndicator: 'pctNight' })
      expect(names()).toEqual(['Leroy', 'Dupont', 'Petit', 'Martin', 'Bernard'])
    })

    it('Week-ends : les 3 plus en trop (écart en heures) passent en tête', () => {
      forced.rows = [
        { ...make('d0', lvl(0, 0), lvh(20, 1), pen({ gap: 0, level: 0 })), score: 5 },
        { ...make('d1', lvl(0, 0), lvh(-80, -3), pen({ gap: 0, level: 0 })), score: 4 },
        { ...make('d2', lvl(0, 0), lvh(100, 3), pen({ gap: 0, level: 0 })), score: 3 },
        { ...make('d3', lvl(0, 0), lvh(40, 2), pen({ gap: 0, level: 0 })), score: 2 },
        { ...make('d4', lvl(0, 0), lvh(64, 3), pen({ gap: 0, level: 0 })), score: 1 },
      ]
      renderPanel({ excessIndicator: 'pctWeekend' })
      expect(names()).toEqual(['Leroy', 'Dupont', 'Petit', 'Martin', 'Bernard'])
    })

    it('seuls ceux en trop (niveau ≥ 1) montent : pas de médecin « pas assez » en tête', () => {
      forced.rows = rows().slice(0, 2)
      renderPanel({ excessIndicator: 'pctNight' })
      expect(names()).toEqual(['Martin', 'Bernard'])
    })

    it('Pénibilité : classés sur l’écart de pénibilité', () => {
      forced.rows = [
        make('d0', ind(), ind(), pen({ gap: 0.06, level: 1 })),
        make('d1', ind(), ind(), pen({ gap: 0.3, level: 3 })),
        make('d2', ind(), ind(), pen({ gap: -0.3, level: -3 })),
      ] satisfies DoctorBalance[]
      renderPanel({ excessIndicator: 'penibilite' })
      expect(names()).toEqual(['Bernard', 'Martin', 'Leroy'])
    })

    it('un rond coloré avec un texte caché « trop » / « pas assez » à côté du nom', () => {
      forced.rows = rows()
      renderPanel({ excessIndicator: 'pctNight' })
      const over = card('Leroy').querySelector('[data-excess-dot]')!
      expect(over).toHaveAttribute('data-excess-dot', 'over')
      expect(over).toHaveAttribute('data-level', '3')
      expect(over).toHaveAttribute('aria-hidden', 'true')
      expect(within(card('Leroy')).getByText('trop')).toHaveClass('sr-only')
      const under = card('Bernard').querySelector('[data-excess-dot]')!
      expect(under).toHaveAttribute('data-excess-dot', 'under')
      expect(under).toHaveAttribute('data-level', '2')
      expect(within(card('Bernard')).getByText('pas assez')).toHaveClass('sr-only')
    })

    it('pas de rond pour un médecin juste ; les médecins dans la cible restent repliés', () => {
      forced.rows = [
        { ...make('d0', lvl(2, 1), lvh(0, 0), pen({ gap: 0, level: 0 })), score: 2 },
        { ...make('d1', lvl(0, 0), lvh(0, 0), pen({ gap: 0, level: 0 })), score: 0 },
      ] satisfies DoctorBalance[]
      renderPanel({ excessIndicator: 'pctNight' })
      const details = screen.getByText('✓ 1 médecin est dans la cible').closest('details')!
      expect(within(details).getByRole('heading', { name: 'Bernard' })).toBeInTheDocument()
      expect(details.querySelector('[data-excess-dot]')).toBeNull()
      expect(card('Martin').querySelector('[data-excess-dot]')).not.toBeNull()
    })

    it('en NL', () => {
      forced.rows = rows()
      renderPanel({ excessIndicator: 'pctNight' }, 'nl')
      expect(within(card('Leroy')).getByText('te veel')).toBeInTheDocument()
      expect(within(card('Bernard')).getByText('te weinig')).toBeInTheDocument()
    })
  })

  it('reste cohérent avec le domaine (même nombre de médecins que rows)', () => {
    renderPanel()
    const { rows } = balance.doctorBalances({
      assignments: [...january, ...february], doctors, settings: DEFAULT_SETTINGS, year: 2027, month: 2,
    })
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(rows.length)
  })
})

describe('ligne Fériés', () => {
  const hol = (points: number, share: number): balance.HolidayBalance => ({
    points, share, gap: points - share, word: Math.abs(points - share) <= 2 ? 'fair' : points > share ? 'over' : 'under',
  })
  const rows = (): DoctorBalance[] => [
    { ...make('d0', ind({ shiftGap: 0 }), ind({ hourGap: 0 }), pen({ gap: 0 })), holidays: hol(12, 4.5) },
    { ...make('d1', ind({ shiftGap: 0 }), ind({ hourGap: 0 }), pen({ gap: 0 })), holidays: hol(0, 4.5) },
    { ...make('d2', ind({ shiftGap: 0 }), ind({ hourGap: 0 }), pen({ gap: 0 })), holidays: hol(5, 4.5) },
  ]
  const ind = (over: Partial<IndicatorBalance> = {}): IndicatorBalance => ({
    before: 40, after: 40, target: 40, gap: 0, shiftGap: 0, hourGap: null, status: 'same', level: 0, ...over,
  })
  const pen = (over: Partial<IndicatorBalance> = {}): IndicatorBalance =>
    ind({ before: 1, after: 1, target: 1, gap: 0, shiftGap: null, ...over })
  const make = (id: string, nights: IndicatorBalance, weekends: IndicatorBalance, p: IndicatorBalance): DoctorBalance => ({
    doctorId: id, indicators: { pctNight: nights, pctWeekend: weekends, penibilite: p }, holidays: null, longWeekends: null, score: 1,
    weekend: weekends.hourGap === null ? null : { done: 50 + weekends.hourGap, target: 50, gap: weekends.hourGap },
  })

  it('dit les points et la part, avec les mêmes mots (FR)', () => {
    forced.rows = rows()
    renderPanel()
    expect(line('Martin', 'Fériés')).toHaveTextContent('8 points de trop → lui en donner moins')
    expect(line('Martin', 'Fériés')).toHaveTextContent('12 points · part 4,5')
    expect(line('Bernard', 'Fériés')).toHaveTextContent('il en manque 5 points → lui en donner plus')
  })
  it('un médecin juste partout, fériés compris, est « dans la cible » ; trop de fériés l’en sort', () => {
    forced.rows = rows()
    renderPanel()
    expect(screen.getByText('✓ 1 médecin est dans la cible')).toBeInTheDocument()
  })
  it('en NL', () => {
    forced.rows = rows()
    renderPanel({}, 'nl')
    expect(line('Martin', 'Feestdagen')).toHaveTextContent('8 punten te veel')
  })
})

describe('ligne Longs week-ends', () => {
  const lwe = (free: number, mean: number): balance.LongWeekendBalance => ({
    free, mean, gap: free - mean, word: Math.abs(free - mean) < 1 ? 'fair' : free > mean ? 'over' : 'under',
  })
  const ind = (): IndicatorBalance => ({ before: 40, after: 40, target: 40, gap: 0, shiftGap: 0, hourGap: 0, status: 'same', level: 0 })
  const pen = (): IndicatorBalance => ({ ...ind(), before: 1, after: 1, target: 1, shiftGap: null })
  const make = (id: string, l: balance.LongWeekendBalance | null): DoctorBalance => ({
    doctorId: id, indicators: { pctNight: ind(), pctWeekend: ind(), penibilite: pen() }, holidays: null, longWeekends: l, score: 1,
    weekend: { done: 0, target: 0, gap: 0 },
  })
  const rows = (): DoctorBalance[] => [make('d0', lwe(4, 2.5)), make('d1', lwe(0, 2.5)), make('d2', lwe(3, 2.5))]

  it('dit le nombre de libres et la moyenne, avec la consigne (FR)', () => {
    forced.rows = rows()
    renderPanel()
    expect(line('Martin', 'Longs week-ends')).toHaveTextContent('2 libres de trop → à faire travailler')
    expect(line('Martin', 'Longs week-ends')).toHaveTextContent('4 libres · moyenne 2,5')
    expect(line('Bernard', 'Longs week-ends')).toHaveTextContent('il lui en manque 3 → à laisser libre')
  })
  it('un médecin juste (écart < 1) est dans la cible ; un autre l’en sort', () => {
    forced.rows = rows()
    renderPanel()
    expect(screen.getByText('✓ 1 médecin est dans la cible')).toBeInTheDocument()
  })
  it('en NL', () => {
    forced.rows = rows()
    renderPanel({}, 'nl')
    expect(line('Martin', 'Lange weekends')).toHaveTextContent('2 vrij te veel → laten werken')
  })
  it('pas de ligne sans donnée', () => {
    forced.rows = [make('d0', null)]
    renderPanel()
    expect(screen.queryByText('Longs week-ends')).not.toBeInTheDocument()
  })
})

describe('longs week-ends du mois affiché', () => {
  const occasional: Doctor = { ...doc('d9', 'Rare'), isOccasional: true }
  const march = [
    a('2027-03-26', 'N1', 'd2'), a('2027-03-27', 'J1', 'd0'), a('2027-03-28', 'N2', 'd0'), a('2027-03-29', 'J3', 'd1'),
    a('2027-03-27', 'J2', 'd9'), a('2027-03-30', 'J1', 'd3'), // hors staff ; hors bloc
  ]

  it('une ligne par bloc dont le férié tombe dans le mois : médecins du staff distincts (occasionnels exclus), même si le bloc n’est pas rempli', () => {
    forced.rows = null
    renderPanel({ month: 3, assignments: [...january, ...february, ...march], doctors: [...doctors, occasional] })
    expect(screen.getByText('Lundi de Pâques : 3 médecins du staff concernés')).toBeInTheDocument()
    expect(screen.getAllByText(/médecins? du staff concernés?/)).toHaveLength(1)
  })

  it('singulier, et 0 reste singulier en français', () => {
    forced.rows = null
    renderPanel({ month: 3, assignments: [...january, ...february, a('2027-03-27', 'J1', 'd0')] })
    expect(screen.getByText('Lundi de Pâques : 1 médecin du staff concerné')).toBeInTheDocument()
    renderPanel({ month: 3, assignments: [...january, ...february] })
    expect(screen.getByText('Lundi de Pâques : 0 médecin du staff concerné')).toBeInTheDocument()
  })

  it('un mois sans long week-end n’a pas de ligne', () => {
    forced.rows = null
    renderPanel({ month: 2 })
    expect(screen.queryByText(/du staff concerné/)).toBeNull()
  })

  it('en néerlandais : nom du férié traduit', () => {
    forced.rows = null
    renderPanel({ month: 3, assignments: [...january, ...february, ...march] }, 'nl')
    expect(screen.getByText('Paasmaandag: 3 artsen van het staff betrokken')).toBeInTheDocument()
  })
})
