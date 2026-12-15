import { weekday } from '../../domain/calendar'
import { fmtScore } from '../../domain/format'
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

function holidayReason(c: Candidate, lang: Lang): string {
  const count = translate(lang, c.holidaysThisYear > 1 ? 'fill.holidaysThisYear.other' : 'fill.holidaysThisYear.one', {
    n: c.holidaysThisYear,
  })
  const average = c.holidayAverage === null
    ? ''
    : ` ${translate(lang, 'reason.holidayAverage', { avg: oneDecimal(c.holidayAverage) })}`
  const lastYear = c.lastYearSameHoliday ? ` · ${translate(lang, 'reason.lastYearSameHoliday')}` : ''
  return `${count}${average}${lastYear}`
}

/** La raison en mots : « 4 % de week-ends sous la cible », « pénibilité sous la cible (1,22 pour 1,29) »… */
export function reasonLabel(c: Candidate, lang: Lang = 'fr'): string {
  if (c.indicator === 'pctHoliday' && c.before !== null) return holidayReason(c, lang)
  const gap = candidateGap(c)
  if (gap === null || c.target === null) return translate(lang, 'reason.noHistory')
  const side = gap < 0 ? 'below' : 'above'
  if (c.indicator === 'penibilite') {
    if (Math.abs(gap) < 0.005) return translate(lang, 'reason.inTarget')
    return translate(lang, `reason.penibilite.${side}`, { before: fmtScore(c.before), target: fmtScore(c.target) })
  }
  const n = Math.round(Math.abs(gap))
  if (n === 0) return translate(lang, 'reason.inTarget')
  const indicator = translate(lang, c.indicator === 'pctNight' ? 'reason.night' : 'reason.weekend')
  return translate(lang, `reason.pct.${side}`, { n, indicator })
}

/** Libellé d'une entrée du menu : « Dupont · congé · desiderata ». La raison a sa propre ligne. */
export function optionLabel(name: string, c: Candidate, lang: Lang = 'fr'): string {
  const tags: string[] = []
  if (c.onLeave) tags.push(translate(lang, 'candidates.tag.leave'))
  if (c.hasDesiderata) tags.push(translate(lang, 'candidates.tag.desiderata'))
  if (c.alreadyThatDay) tags.push(translate(lang, 'candidates.tag.alreadyThatDay'))
  if (c.lastYearSameHoliday) tags.push(translate(lang, 'candidates.tag.lastYearSameHoliday'))
  return [name, ...tags].join(' · ')
}
