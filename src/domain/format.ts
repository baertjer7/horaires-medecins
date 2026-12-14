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
