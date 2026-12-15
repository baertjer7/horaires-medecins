import { belgianHolidays, datesOfMonth, weekday } from '../../domain/calendar'
import { fmtEuro, fmtRates } from '../../domain/format'
import { monthPayroll } from '../../domain/payroll'
import type { Assignment, Doctor, DoctorRate, PostCode, Settings } from '../../domain/types'
import { fmtBrusselsDate, holidayName, monthNames, postLabel, translate, weekdayTinyNames } from '../../i18n'
import type { Lang } from '../../i18n'
import type { MonthInfo } from '../../lib/api/months'

/** Colonnes de la feuille du planning : une par shift. */
export const PDF_POSTS: PostCode[] = ['J1', 'J2', 'J3', 'N1', 'N2']

export interface PlanningPdfInput {
  year: number
  month: number
  /** Mois publié ou clôturé (jamais « en préparation »). */
  info: MonthInfo
  /** Shifts du mois (les jours voisins sont ignorés). */
  assignments: Assignment[]
  doctors: Doctor[]
  settings: Settings
  lang: Lang
  /** Tarifs horaires : fournis aux seuls administrateurs ; `null` = pas de page « Heures prestées ». */
  rates: DoctorRate[] | null
  printedOn: Date
}

export function planningPdfFilename(year: number, month: number): string {
  return `Planning-${year}-${String(month).padStart(2, '0')}.pdf`
}

function statusLine(info: MonthInfo, lang: Lang): string {
  if (info.status === 'cloture') {
    return info.closedAt
      ? translate(lang, 'pdf.closedOn', { date: fmtBrusselsDate(new Date(info.closedAt), lang) })
      : translate(lang, 'month.closed')
  }
  return translate(lang, 'pdf.publishedNotClosed')
}

export function planningPdfTitle(input: Pick<PlanningPdfInput, 'year' | 'month' | 'info' | 'lang'>): string {
  const { year, month, info, lang } = input
  return translate(lang, 'pdf.title', { month: monthNames(lang)[month - 1], year, status: statusLine(info, lang) })
}

const GRAY = [235, 235, 238] as [number, number, number]
const AMBER = [255, 232, 190] as [number, number, number]
const HEAD = [60, 60, 67] as [number, number, number]
const INK = [29, 29, 31] as [number, number, number]
const MUTED = [110, 110, 115] as [number, number, number]

/**
 * Construit le PDF : page 1 le planning (A4 paysage), page 2 « Heures prestées » (administrateurs).
 * jsPDF et son plugin ne sont chargés qu'ici, au moment d'exporter.
 * Police standard (Helvetica, WinAnsi) : accents, « € » et « — » s'impriment ; les espaces insécables sont conservées.
 */
export async function buildPlanningPdf(input: PlanningPdfInput): Promise<Blob> {
  const { year, month, info, assignments, doctors, settings, lang, rates, printedOn } = input
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate(lang, key, params)

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 10
  const monthLabel = monthNames(lang)[month - 1]

  // ───────────── Page 1 : planning
  doc.setProperties({ title: planningPdfTitle(input) })
  doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...INK)
  doc.text(planningPdfTitle(input), margin, 14)
  let top = 20
  if (info.correctedAfterClose) {
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...MUTED)
    doc.text(t('month.correctedAfterClose'), margin, 19)
    top = 23
  }

  const names = new Map(doctors.map((d) => [d.id, d.shortName]))
  const byDatePost = new Map(assignments.map((a) => [`${a.date}|${a.post}`, a]))
  const holidays = belgianHolidays(year, settings.holidayOverrides)
  const dates = datesOfMonth(year, month)
  const half = Math.ceil(dates.length / 2)
  const gap = 6
  const tableWidth = (pageWidth - 2 * margin - gap) / 2

  const body = (list: string[]) =>
    list.map((date) => {
      const wd = weekday(date)
      const holidayLabel = holidays.get(date)
      const holiday = holidayLabel ? holidayName(holidayLabel, lang) : null
      const day = `${weekdayTinyNames(lang)[wd - 1]} ${date.slice(8)}/${date.slice(5, 7)}`
      const fill = holiday ? AMBER : wd >= 6 ? GRAY : undefined
      const cells = [
        { content: holiday ? `${day}\n${holiday}` : day, styles: { halign: 'left' as const, fontStyle: 'bold' as const } },
        ...PDF_POSTS.map((post) => {
          const doctorId = byDatePost.get(`${date}|${post}`)?.doctorId ?? null
          return doctorId ? (names.get(doctorId) ?? '?') : ''
        }),
      ]
      return cells.map((c) => {
        const cell = typeof c === 'string' ? { content: c, styles: {} } : c
        return fill ? { ...cell, styles: { ...cell.styles, fillColor: fill } } : cell
      })
    })

  const head = [[t('common.date'), ...PDF_POSTS.map((p) => postLabel(p, lang))]]
  const drawHalf = (list: string[], left: number) =>
    autoTable(doc, {
      head,
      body: body(list),
      startY: top,
      margin: { left, right: pageWidth - left - tableWidth, top, bottom: 14 },
      tableWidth,
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: 2.2, bottom: 2.2, left: 1.2, right: 1.2 }, halign: 'center', valign: 'middle', textColor: INK, lineColor: [200, 200, 205], lineWidth: 0.2, overflow: 'linebreak' },
      headStyles: { fillColor: HEAD, textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: tableWidth - 5 * 20, halign: 'left' } },
      pageBreak: 'avoid',
    })
  drawHalf(dates.slice(0, half), margin)
  drawHalf(dates.slice(half), margin + tableWidth + gap)

  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...MUTED)
  doc.text(t('pdf.printedOn', { date: fmtBrusselsDate(printedOn, lang) }), margin, pageHeight - 6)

  // ───────────── Page 2 : heures prestées × tarif (administrateurs)
  if (rates) {
    doc.addPage('a4', 'landscape')
    const payroll = monthPayroll({ assignments, doctors, rates, settings, year, month })
    doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...INK)
    doc.text(t('pdf.payrollTitle', { month: monthLabel, year }), margin, 14)

    const money = (v: number | null) => (v === null ? t('pdf.missingRate') : fmtEuro(v))
    const right = { halign: 'right' as const }
    autoTable(doc, {
      head: [[
        t('pdf.col.doctor'),
        { content: t('pdf.col.shifts'), styles: right },
        { content: t('pdf.col.hours'), styles: right },
        { content: t('pdf.col.rate'), styles: right },
        { content: t('pdf.col.amount'), styles: right },
      ]],
      body: payroll.rows.map((r) => [
        r.name,
        { content: String(r.shifts), styles: right },
        { content: String(r.hours), styles: right },
        { content: fmtRates(r.rates, lang), styles: right },
        { content: money(r.amount), styles: { ...right, ...(r.missingRate ? { textColor: [180, 30, 30] as [number, number, number], fontStyle: 'bold' as const } : {}) } },
      ]),
      foot: [[
        t('pdf.total'),
        { content: String(payroll.totals.shifts), styles: right },
        { content: String(payroll.totals.hours), styles: right },
        '',
        { content: money(payroll.totals.amount), styles: right },
      ]],
      showFoot: 'lastPage',
      startY: 22,
      margin: { left: margin, right: margin, top: 22, bottom: 14 },
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 10, cellPadding: 2, textColor: INK, lineColor: [200, 200, 205], lineWidth: 0.2 },
      headStyles: { fillColor: HEAD, textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: GRAY, textColor: INK, fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 90 } },
    })
    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 30
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...MUTED)
    if (payroll.rows.length === 0) doc.text(t('pdf.noShifts'), margin, finalY + 6)
    else if (payroll.totals.missingRate) doc.text(t('pdf.missingRateNote'), margin, finalY + 6)
    doc.text(t('pdf.printedOn', { date: fmtBrusselsDate(printedOn, lang) }), margin, pageHeight - 6)
  }

  return doc.output('blob')
}
