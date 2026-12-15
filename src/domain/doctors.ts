import { datesOfMonth } from './calendar'
import type { Doctor, IsoDate } from './types'

/** Nombre de teintes de la palette des médecins (--doctor-1 … --doctor-20 dans theme.css). */
export const PALETTE_SIZE = 20
export const PALETTE_KEYS = Array.from({ length: PALETTE_SIZE }, (_, i) => String(i + 1))

/** Valeur CSS d'une clé de palette ('1'..'20'). */
export function colorVar(key: string): string {
  return `var(--doctor-${key})`
}

/**
 * Première teinte non utilisée par les médecins actifs ; si toutes le sont,
 * la teinte la moins utilisée (la première en cas d'égalité) : le cycle recommence.
 */
export function nextColorKey(usedKeys: string[]): string {
  const counts = new Map(PALETTE_KEYS.map((k) => [k, 0]))
  for (const k of usedKeys) if (counts.has(k)) counts.set(k, counts.get(k)! + 1)
  let best = PALETTE_KEYS[0]
  for (const k of PALETTE_KEYS) if (counts.get(k)! < counts.get(best)!) best = k
  return best
}

/** Alphabet sans caractères ambigus (pas de 0/O, 1/l/I). */
export const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'

/** Mot de passe provisoire aléatoire (crypto), 12 caractères. */
export function generateTempPassword(length = 12): string {
  const n = PASSWORD_ALPHABET.length
  const limit = 256 - (256 % n) // rejet pour éviter le biais modulo
  let out = ''
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2))
    for (const b of bytes) {
      if (b < limit && out.length < length) out += PASSWORD_ALPHABET[b % n]
    }
  }
  return out
}

export const NAME_TAKEN = 'Ce nom est déjà utilisé, ajoutez une initiale'
export const ADMIN_ONLY = 'Accès réservé aux admins'
export const SELF_FORBIDDEN = 'Vous ne pouvez pas modifier votre propre compte ainsi'

/** Date du jour (heure locale) au format YYYY-MM-DD. */
export function todayIso(now = new Date()): IsoDate {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Entre dans les statistiques (équité, congés, balance, cibles, moyennes) : ni extérieur (sans login), ni occasionnel. */
export function countsInStats(d: Pick<Doctor, 'isExternal' | 'isOccasional'>): boolean {
  return !d.isExternal && !d.isOccasional
}

export type DoctorGroup = 'actif' | 'exterieur' | 'occasionnel' | 'parti'

/** Parti = date de départ passée ; sinon extérieur, occasionnel ou actif. */
export function doctorGroup(d: Doctor, today: IsoDate): DoctorGroup {
  if (d.endDate !== null && d.endDate < today) return 'parti'
  if (d.isExternal) return 'exterieur'
  return d.isOccasional ? 'occasionnel' : 'actif'
}

/** Nom de grille déjà pris (sans tenir compte de la casse ni des espaces autour). */
export function isShortNameTaken(name: string, doctors: Doctor[], exceptId?: string): boolean {
  const n = name.trim().toLocaleLowerCase('fr')
  return doctors.some((d) => d.id !== exceptId && d.shortName.trim().toLocaleLowerCase('fr') === n)
}

/** En poste pendant le mois (arrivé avant sa fin, pas parti avant son début). */
export function isActiveInMonth(d: Pick<Doctor, 'startDate' | 'endDate'>, year: number, month: number): boolean {
  const days = datesOfMonth(year, month)
  return d.startDate <= days[days.length - 1] && (d.endDate === null || d.endDate >= days[0])
}
