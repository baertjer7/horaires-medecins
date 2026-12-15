import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { computeEquity } from '../../domain/stats'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Doctor, PostCode } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import EquityTable from './EquityTable'

const doc = (id: string): Doctor => ({
  id, displayName: id, shortName: id, color: '1', role: 'utilisateur',
  isExternal: false, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
})
let n = 0
const asg = (date: string, post: PostCode, doctorId: string): Assignment => ({ id: `a${n++}`, date, post, doctorId })
const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `2026-12-${String(from + i).padStart(2, '0')}`)

describe('EquityTable › week-ends', () => {
  it('la teinte de la colonne Week-ends suit l’écart en heures (plafonné au temps plein), pas le pourcentage', () => {
    // Alice : 14 shifts de 12 h (plein temps), dont tous ses week-ends ; Bob : 14 shifts en semaine. Décembre 2026.
    const weekends = ['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13']
    const alice = [...weekends, ...days(1, 4), ...days(7, 8), ...days(14, 15)].slice(0, 14).map((d) => asg(d, 'J1', 'alice'))
    const bob = [...days(1, 4), ...days(7, 11), ...days(14, 18)].slice(0, 14).map((d) => asg(d, 'J2', 'bob'))
    const doctors = [doc('alice'), doc('bob')]
    const data = computeEquity({
      assignments: [...alice, ...bob], doctors, settings: DEFAULT_SETTINGS, period: { from: '2026-12-01', to: '2026-12-31' },
    })
    const previous = computeEquity({ assignments: [], doctors, settings: DEFAULT_SETTINGS, period: null })
    render(
      <I18nProvider>
        <EquityTable doctors={doctors} data={data} previous={previous} view="annee" thresholds={DEFAULT_SETTINGS.thresholds} onSelectDoctor={() => undefined} />
      </I18nProvider>,
    )
    // Alice : 48 h de week-end, cible 24 h (même temps de travail) → 24 h de trop (niveau 1, orange) ; Bob : 24 h de moins.
    const cols = (name: string) => within(screen.getByRole('button', { name }).closest('tr')!).getAllByRole('cell')
    // colonnes : Nuits (0), Week-ends (1)
    expect(cols('alice')[0].className).not.toContain('--color-')
    expect(cols('alice')[1].className).toContain('--color-alert')
    expect(cols('bob')[1].className).toContain('--color-alert')
  })
})
