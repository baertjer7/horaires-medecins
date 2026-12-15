import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as balance from '../../domain/balance'
import type { DoctorBalance } from '../../domain/balance'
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
      screen.getByRole('heading', { name: nbsp('Vers où on va · cible : nuits 42 % · week-ends 37 % · pénibilité 1,29') }),
    ).toBeInTheDocument()
  })

  it('affiche l’en-tête avec les cibles (NL)', () => {
    renderPanel({}, 'nl')
    expect(
      screen.getByRole('heading', { name: nbsp('Waar gaan we naartoe · doel: nachten 42 % · weekends 37 % · zwaarte 1,29') }),
    ).toBeInTheDocument()
  })

  it('donne, par indicateur, avant → avec ce mois et le statut en mots', () => {
    renderPanel()
    const closer = line('Bernard', 'Week-ends')
    expect(closer).toHaveTextContent('50 % → 33 %')
    expect(closer).toHaveTextContent('↗ se rapproche · en dessous')
    const further = line('Petit', 'Nuits')
    expect(further).toHaveTextContent('50 % → 67 %')
    expect(further).toHaveTextContent('↘ s’éloigne · au-dessus')
    expect(line('Bernard', 'Pénibilité')).toHaveTextContent('✓ dans la cible')
    expect(line('Dupont', 'Week-ends')).toHaveTextContent('0 % → 0 %')
    expect(line('Dupont', 'Week-ends')).toHaveTextContent('= inchangé · en dessous')
    expect(line('Bernard', 'Nuits')).toHaveTextContent('= inchangé · au-dessus')
  })

  it('ne dit pas de côté quand le statut est « dans la cible » ou « — »', () => {
    renderPanel()
    expect(line('Bernard', 'Pénibilité').textContent).toMatch(/dans la cible$/)
    expect(line('Remy', 'Nuits').textContent).toMatch(/—$/)
  })

  it('dit le côté de la cible en NL', () => {
    renderPanel({}, 'nl')
    expect(line('Petit', 'Nachten')).toHaveTextContent('↘ gaat verder weg · erboven')
    expect(line('Dupont', 'Weekends')).toHaveTextContent('= onveranderd · eronder')
  })

  it('met la pénibilité avec deux décimales', () => {
    renderPanel()
    expect(line('Petit', 'Pénibilité')).toHaveTextContent('1,35 → 1,40')
  })

  it('suit l’ordre de rows (les plus éloignés d’abord)', () => {
    renderPanel()
    const names = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    expect(names).toEqual(['Dupont', 'Bernard', 'Petit', 'Martin', 'Leroy', 'Remy'])
  })

  it('un médecin sans aucune heure ne montre que des « — »', () => {
    renderPanel()
    const rows = within(card('Remy')).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    for (const r of rows) expect(r.textContent).toMatch(/— → —\s*—$/)
  })

  it('met à jour l’affichage quand les attributions changent', () => {
    const { update } = renderPanel()
    expect(line('Remy', 'Nuits')).toHaveTextContent('— → —')
    update({ assignments: [...january, ...february, a('2027-02-20', 'N1', 'd5')] })
    expect(line('Remy', 'Nuits')).toHaveTextContent('— → 100 %')
  })

  it('premier mois de la période : « avant » vaut « — », statut « — », sans flèche', () => {
    renderPanel({ month: 1, assignments: january })
    const l = line('Martin', 'Week-ends')
    expect(l).toHaveTextContent('— → 50 %')
    expect(l.textContent).not.toMatch(/[↗↘]/)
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
    const ind = (status: 'ok' | 'same' | 'closer') => ({
      before: 40, after: 41, target: 42, gap: -1, status, level: 0 as const,
    })
    const all = (status: 'ok' | 'same' | 'closer') => ({
      pctWeekend: ind(status), pctNight: ind(status), penibilite: ind(status),
    })

    it('replie sous « n médecins dans la cible » ceux dont tous les indicateurs sont ok', () => {
      forced.rows = [
        { doctorId: 'd0', indicators: all('closer'), score: 3 },
        { doctorId: 'd1', indicators: all('ok'), score: 0 },
        { doctorId: 'd2', indicators: all('ok'), score: 0 },
        { doctorId: 'd3', indicators: all('ok'), score: 0 },
      ] satisfies DoctorBalance[]
      renderPanel()
      const summary = screen.getByText('3 médecins dans la cible')
      const details = summary.closest('details')!
      expect(details).not.toHaveAttribute('open')
      expect(within(details).getByRole('heading', { name: 'Bernard' })).toBeInTheDocument()
      const outside = screen.getAllByRole('heading', { level: 4 }).filter((h) => !details.contains(h))
      expect(outside.map((h) => h.textContent)).toEqual(['Martin'])
    })

    it('au singulier, et en NL', () => {
      forced.rows = [{ doctorId: 'd1', indicators: all('ok'), score: 0 }] satisfies DoctorBalance[]
      const { unmount } = renderPanel()
      expect(screen.getByText('1 médecin dans la cible')).toBeInTheDocument()
      unmount()
      renderPanel({}, 'nl')
      expect(screen.getByText('1 arts binnen het doel')).toBeInTheDocument()
    })

    it('un médecin « inchangé » ou « inconnu » n’est pas replié', () => {
      forced.rows = [
        { doctorId: 'd0', indicators: all('same'), score: 0 },
        { doctorId: 'd1', indicators: { ...all('ok'), pctNight: { ...ind('ok'), status: 'unknown' as const } }, score: 0 },
      ] satisfies DoctorBalance[]
      renderPanel()
      expect(document.querySelector('details')).toBeNull()
      expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(2)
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
