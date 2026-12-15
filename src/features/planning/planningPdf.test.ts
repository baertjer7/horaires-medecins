import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { Assignment, Doctor, DoctorRate } from '../../domain/types'
import { buildPlanningPdf, planningPdfFilename, planningPdfTitle } from './planningPdf'

function doctor(id: string, name: string, isExternal = false): Doctor {
  return {
    id, displayName: name, shortName: name.split(' ')[0], color: '1', role: 'utilisateur',
    isExternal, isOccasional: false, fixedDays: false, startDate: '2020-01-01', endDate: null,
  }
}
const doctors = [doctor('d1', 'Élodie Martin'), doctor('d2', 'Jan Peeters'), doctor('d3', 'Zoé Dupont (ext.)', true)]
const assignments: Assignment[] = [
  { id: 'a1', date: '2027-02-01', post: 'J1', doctorId: 'd1' },
  { id: 'a2', date: '2027-02-02', post: 'J3', doctorId: 'd2' },
  { id: 'a3', date: '2027-02-06', post: 'N1', doctorId: 'd3' },
]
const rates: DoctorRate[] = [
  { id: 'r1', doctorId: 'd1', rate: 90, validFrom: '2027-01-01' },
  { id: 'r2', doctorId: 'd2', rate: 100, validFrom: '2027-01-01' },
]
const info = { status: 'cloture' as const, correctedAfterClose: false, closedAt: '2027-03-01T10:00:00Z' }
const base = {
  year: 2027, month: 2, info, assignments, doctors, settings: DEFAULT_SETTINGS, lang: 'fr' as const,
  printedOn: new Date('2027-03-02T12:00:00Z'),
}

/** Contenu brut du PDF (jsPDF non compressé, WinAnsi) lu en latin1 : un octet = un caractère. */
async function raw(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsBinaryString(blob)
  })
}
const pageCount = (s: string) => (s.match(/\/Type \/Page\b(?!s)/g) ?? []).length

describe('planningPdf', () => {
  it('nom de fichier et titre', () => {
    expect(planningPdfFilename(2027, 2)).toBe('Planning-2027-02.pdf')
    expect(planningPdfTitle(base)).toBe('Planning février 2027 — Clôturé le 01/03/2027')
  })

  it('non-admin : une seule page, sans aucun montant ni tarif', async () => {
    const pdf = await raw(await buildPlanningPdf({ ...base, rates: null }))
    expect(pageCount(pdf)).toBe(1)
    expect(pdf).toContain('Planning février 2027 — Clôturé le 01/03/2027'.replace('—', '\u0097'))
    expect(pdf).toContain('Jan')
    expect(pdf).not.toMatch(/Montant|Heures prest/)
  })

  it('admin : page 2 avec heures, tarif, montant et total au format belge', async () => {
    const pdf = await raw(await buildPlanningPdf({ ...base, rates }))
    expect(pageCount(pdf)).toBe(2)
    expect(pdf).toContain('Heures prestées')
    expect(pdf).toContain('Montant à verser')
    expect(pdf).toContain('1 080,00 €'.replace('€', '\u0080')) // 12 h × 90
    expect(pdf).toContain('900,00')
    expect(pdf).toContain('tarif manquant') // externe sans tarif
  })

  it('en néerlandais : libellés NL', async () => {
    const pdf = await raw(await buildPlanningPdf({ ...base, lang: 'nl', rates }))
    expect(pdf).toContain('Gepresteerde uren')
    expect(pdf).toContain('Te betalen bedrag')
  })
})
