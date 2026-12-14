/** Pourcentage arrondi à l'unité, « — » si non calculable. */
export function fmtPct(v: number | null): string {
  return v === null ? '—' : `${Math.round(v)} %`
}

/** Score de pénibilité à deux décimales, virgule décimale, « — » si non calculable. */
export function fmtScore(v: number | null): string {
  return v === null ? '—' : v.toFixed(2).replace('.', ',')
}
