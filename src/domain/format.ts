/** Pourcentage arrondi à l'unité, « — » si non calculable. */
export function fmtPct(v: number | null): string {
  return v === null ? '—' : `${Math.round(v)} %`
}

/** Score de pénibilité à deux décimales, virgule décimale, « — » si non calculable. */
export function fmtScore(v: number | null): string {
  return v === null ? '—' : v.toFixed(2).replace('.', ',')
}

/** Heures arrondies à l'unité (« 62 h » ; « 62 u » en néerlandais), « — » si non calculable. */
export function fmtHours(h: number | null, lang: 'fr' | 'nl' = 'fr'): string {
  return h === null ? '—' : `${Math.round(h)}\u00a0${lang === 'nl' ? 'u' : 'h'}`
}

/** Écart signé (« +5 », « −0,10 »), virgule décimale ; « ±0 » quand il est nul à l'affichage. */
export function fmtDelta(v: number, digits = 0): string {
  const text = Math.abs(v).toFixed(digits).replace('.', ',')
  if (Number(text.replace(',', '.')) === 0) return '±0'
  return `${v < 0 ? '−' : '+'}${text}`
}

/** Montant en euros au format belge : « 14 820,00 € » (espaces insécables, WinAnsi compatible). */
export function fmtEuro(v: number): string {
  const [int, dec] = Math.abs(v).toFixed(2).split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${v < 0 ? '-' : ''}${grouped},${dec} €`
}

const rateText = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ','))

/** Tarif horaire : « 90 €/h » (« 90,50 €/h » avec centimes ; « 90 €/u » en néerlandais). */
export function fmtRate(v: number, lang: 'fr' | 'nl' = 'fr'): string {
  return fmtRates([v], lang)
}

/** Plusieurs tarifs d'un même mois : « 90 / 95 €/h » ; « — » s'il n'y en a aucun. */
export function fmtRates(list: number[], lang: 'fr' | 'nl' = 'fr'): string {
  if (list.length === 0) return '—'
  return `${list.map(rateText).join(' / ')}\u00a0€/${lang === 'nl' ? 'u' : 'h'}`
}

/** Points de fériés moyens : une décimale au plus, virgule décimale (« 4 », « 4,3 »), « — » si non calculable. */
export function fmtShare(v: number | null): string {
  if (v === null) return '—'
  const text = (Math.round(v * 10) / 10).toFixed(1).replace('.', ',')
  return text.endsWith(',0') ? text.slice(0, -2) : text
}

/** Singulier d'un nombre : jusqu'à 1 en français (« 0 libre »), seulement 1 en néerlandais. */
export function isSingular(n: number, lang: 'fr' | 'nl' = 'fr'): boolean {
  return lang === 'nl' ? n === 1 : n <= 1
}

/** Nombre d'heures au demi près, virgule décimale : « 12 », « 1,5 ». */
export function fmtHalfHours(h: number): string {
  return (Math.round(h * 2) / 2).toString().replace('.', ',')
}

/** Heures d'un don : « 1,5 h » (« 1,5 u » en néerlandais), espace insécable. */
export function fmtGiftHours(h: number, lang: 'fr' | 'nl' = 'fr'): string {
  return `${fmtHalfHours(h)} ${lang === 'nl' ? 'u' : 'h'}`
}

/**
 * Heures signées d'un don : « +2 h », « −1,5 h ». `ascii` : « - » au lieu de « − »
 * (le PDF utilise une police WinAnsi qui n'a pas le vrai signe moins).
 */
export function fmtSignedGiftHours(h: number, lang: 'fr' | 'nl' = 'fr', ascii = false): string {
  const minus = ascii ? '-' : '−'
  return `${h < 0 ? minus : '+'}${fmtGiftHours(Math.abs(h), lang)}`
}
