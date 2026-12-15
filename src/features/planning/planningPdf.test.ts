import { describe, expect, it } from 'vitest'
import { fmtEuro } from '../../domain/format'
import { DEFAULT_SETTINGS } from '../../domain/types'
import type { HourGift } from '../../domain/gifts'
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

  describe('dons d\'heures', () => {
    const gift = (over: Partial<HourGift>): HourGift => ({
      id: 'g1', assignmentId: 'a1', date: '2027-02-01', post: 'J1', giverId: 'd1', receiverId: 'd2', hours: 2,
      status: 'acceptee', createdAt: '', decidedAt: null, ...over,
    })
    const gifts = [gift({}), gift({ id: 'g2', date: '2027-02-02', post: 'J3', giverId: 'd2', receiverId: 'd1', hours: 1.5 }), gift({ id: 'g3', status: 'en_attente', hours: 6 })]

    it('admin : colonne « Dont dons », détail daté, total ; montants avec dons', async () => {
      const pdf = await raw(await buildPlanningPdf({ ...base, rates, gifts }))
      expect(pageCount(pdf)).toBe(2)
      expect(pdf).toContain('Dont dons')
      expect(pdf).toContain('Heures données entre collègues')
      expect(pdf).toContain('01/02/2027')
      expect(pdf).toContain('02/02/2027')
      expect(pdf).toContain('Élodie Martin')
      expect(pdf).toContain('Jan Peeters')
      expect(pdf).toContain('2 h'.replace(' ', '\u00a0')) // heures du don
      expect(pdf).toContain('1,5 h'.replace(' ', '\u00a0'))
      expect(pdf).toContain('3,5 h'.replace(' ', '\u00a0')) // total des dons acceptés (le don en attente est ignoré)
      expect(pdf).toContain('+1,5\u00a0h / -2\u00a0h') // Martin : reçu puis donné
      // Martin : (12 − 2 + 1,5) h × 90 € ; Peeters : (9 + 2 − 1,5) h × 100 €
      expect(pdf).toContain(fmtEuro(1035).replace('€', '\u0080'))
      expect(pdf).toContain(fmtEuro(950).replace('€', '\u0080'))
    })

    it('sans don accepté : pas de tableau de détail', async () => {
      const pdf = await raw(await buildPlanningPdf({ ...base, rates, gifts: [gift({ status: 'refusee' })] }))
      expect(pdf).not.toContain('Heures données entre collègues')
    })

    it('non-admin : aucune trace des dons dans le PDF', async () => {
      const pdf = await raw(await buildPlanningPdf({ ...base, rates: null, gifts }))
      expect(pageCount(pdf)).toBe(1)
      expect(pdf).not.toMatch(/Dont dons|donn/)
    })

    it('en néerlandais : libellés NL', async () => {
      const pdf = await raw(await buildPlanningPdf({ ...base, lang: 'nl', rates, gifts }))
      expect(pdf).toContain('Waarvan schenkingen')
      expect(pdf).toContain('geschonken uren')
      expect(pdf).toContain('2 u'.replace(' ', '\u00a0'))
    })
  })
})
