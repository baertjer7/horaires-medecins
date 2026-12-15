import { weekday } from '../../domain/calendar'
import { fmtScore, fmtShare } from '../../domain/format'
import { candidateGap, type Candidate } from '../../domain/suggest'
import type { Doctor, IsoDate, PostCode } from '../../domain/types'
import { monthNames, postName, translate, weekdayNames } from '../../i18n'
import type { Lang } from '../../i18n'

/** « · pas encore arrivé » / « · parti » si le médecin est hors de sa période à cette date. */
export function periodSuffix(d: Doctor, date: IsoDate, lang: Lang = 'fr'): string {
  if (d.startDate > date) return translate(lang, 'candidates.notYetArrived')
  if (d.endDate !== null && d.endDate < date) return translate(lang, 'candidates.left')
  return ''
}

/** « samedi 9 janvier — Shift 2 jour ». */
export function postTitle(date: IsoDate, post: PostCode, lang: Lang = 'fr'): string {
  const day = Number(date.slice(8))
  const month = monthNames(lang)[Number(date.slice(5, 7)) - 1]
  return `${weekdayNames(lang)[weekday(date) - 1]} ${day} ${month} — ${postName(post, lang)}`
}

const oneDecimal = (v: number): string => v.toFixed(1).replace('.', ',')

/** « 0 férié sur 12 mois » (FR : singulier jusqu'à 1) ; « 0 feestdagen in 12 maanden » (NL : singulier seulement pour 1). */
export function holidaysThisYearLabel(n: number, lang: Lang = 'fr'): string {
  const plural = lang === 'nl' ? n !== 1 : n > 1
  return translate(lang, plural ? 'fill.holidaysThisYear.other' : 'fill.holidaysThisYear.one', { n })
}

const lastYearSuffix = (c: Candidate, lang: Lang): string =>
  c.lastYearSameHoliday ? ` · ${translate(lang, 'reason.lastYearSameHoliday')}` : ''

/** Férié Or : la rotation (dernier shift ce jour-là, ou jamais) puis les points des 12 derniers mois. */
function orReason(c: Candidate, lang: Lang): string {
  const rotation = c.orLastYear === null || c.orLastYear === undefined
    ? translate(lang, 'reason.orNever')
    : translate(lang, 'reason.orLast', { year: c.orLastYear })
  return `${rotation} · ${translate(lang, 'reason.holidayPoints', { n: fmtShare(c.holidayPoints ?? 0) })}`
}

function holidayReason(c: Candidate, lang: Lang): string {
  if (c.orLastYear !== undefined) return orReason(c, lang)
  const count = holidaysThisYearLabel(c.holidaysThisYear, lang)
  const average = c.holidayAverage === null
    ? ''
    : ` ${translate(lang, 'reason.holidayAverage', { avg: oneDecimal(c.holidayAverage) })}`
  return `${count}${average}${lastYearSuffix(c, lang)}`
}

/** La raison en mots : « 4 % de week-ends sous la cible », « pénibilité sous la cible (1,22 pour 1,29) »… */
export function reasonLabel(c: Candidate, lang: Lang = 'fr'): string {
  if (c.indicator === 'pctHoliday' && (c.before !== null || c.orLastYear !== undefined)) return holidayReason(c, lang)
  const gap = candidateGap(c)
  if (gap === null || c.target === null) {
    const suffix = c.indicator === 'pctHoliday' ? lastYearSuffix(c, lang) : ''
    return `${translate(lang, 'reason.noHistory')}${suffix}`
  }
  const side = gap < 0 ? 'below' : 'above'
  if (c.indicator === 'penibilite') {
    if (c.before!.toFixed(2) === c.target.toFixed(2)) return translate(lang, 'reason.inTarget')
    return translate(lang, `reason.penibilite.${side}`, { before: fmtScore(c.before), target: fmtScore(c.target) })
  }
  const n = Math.round(Math.abs(gap))
  if (n === 0) return translate(lang, 'reason.inTarget')
  const indicator = translate(lang, c.indicator === 'pctNight' ? 'reason.night' : 'reason.weekend')
  return translate(lang, `reason.pct.${side}`, { n, indicator })
}

/** Libellé d'une entrée du menu : « Dupont · congé · desiderata ». La raison, avec « l'an dernier », a sa propre ligne. */
export function optionLabel(name: string, c: Candidate, lang: Lang = 'fr'): string {
  const tags: string[] = []
  if (c.onLeave) tags.push(translate(lang, 'candidates.tag.leave'))
  if (c.hasDesiderata) tags.push(translate(lang, 'candidates.tag.desiderata'))
  if (c.alreadyThatDay) tags.push(translate(lang, 'candidates.tag.alreadyThatDay'))
  return [name, ...tags].join(' · ')
}

/** Étiquette ambre « desiderata · dernière minute » : un signal pour l'admin, jamais une priorité. */
export function lastMinuteTag(c: Candidate, lang: Lang = 'fr'): string | null {
  return c.lastMinuteDesiderata ? translate(lang, 'candidates.tag.lastMinuteDesiderata') : null
}
