export type PostCode = 'J1' | 'J2' | 'J3' | 'N1' | 'N2'
export type Part = 'jour' | 'nuit'
/** Date au format YYYY-MM-DD. */
export type IsoDate = string

export interface Doctor {
  id: string
  displayName: string
  shortName: string
  color: string
  role: 'utilisateur' | 'admin1' | 'admin2'
  /** Médecin extérieur (sans login, ex. un remplaçant générique) : hors statistiques. */
  isExternal: boolean
  /** Médecin occasionnel : avec login, hors statistiques. */
  isOccasional: boolean
  /** Possède un login ; renseigné seulement quand la source le sait (listDoctors), sinon déduit de isExternal. */
  hasLogin?: boolean
  fixedDays: boolean
  /** Gardes prévues par mois (14 = temps plein) ; `null` : non renseigné. */
  monthlyShifts?: number | null
  startDate: IsoDate
  endDate: IsoDate | null
}

/** Tarif horaire d'un médecin, valable à partir de `validFrom` (admins seulement). */
export interface DoctorRate {
  id: string
  doctorId: string
  /** Euros par heure. */
  rate: number
  validFrom: IsoDate
}

export interface Assignment {
  id: string
  date: IsoDate
  post: PostCode
  doctorId: string | null
}

export interface Coefficients {
  ferie: number
  weekend: number
  long_weekend: number
  lundi: number
  vendredi: number
  nuit_semaine: number
  mercredi: number
  mardi: number
  jeudi: number
}

export interface Thresholds {
  pct_orange: number
  pct_rouge: number
  pen_orange: number
  pen_rouge: number
}

export interface Settings {
  postHours: Record<PostCode, number>
  coefficients: Coefficients
  holidayOverrides: { added: IsoDate[]; removed: IsoDate[] }
  thresholds: Thresholds
  /** Premier jour compté dans toute statistique (les shifts antérieurs restent visibles au planning). */
  statsStart: IsoDate
}

export const DEFAULT_SETTINGS: Settings = {
  postHours: { J1: 12, J2: 12, J3: 9, N1: 12, N2: 12 },
  coefficients: {
    ferie: 2.0, weekend: 1.5, long_weekend: 1.75, lundi: 1.3, vendredi: 1.2,
    nuit_semaine: 1.2, mercredi: 1.1, mardi: 1.0, jeudi: 1.0,
  },
  holidayOverrides: { added: [], removed: [] },
  thresholds: { pct_orange: 3, pct_rouge: 6, pen_orange: 0.05, pen_rouge: 0.1 },
  statsStart: '2026-12-01',
}

export interface LeaveRequest {
  id: string
  doctorId: string
  startDate: IsoDate
  endDate: IsoDate
  status: 'en_attente' | 'valide' | 'refuse' | 'annule'
  /** Demandé hors campagne (posé par la base). */
  lastMinute: boolean
}

export interface Desideratum {
  doctorId: string
  date: IsoDate
  part: Part
  /** Campagne d'origine ; `null` hors campagne (dernière minute). */
  campaignId?: string | null
  /** Posé hors campagne (posé par la base) : un signal pour l'admin, jamais une priorité. */
  lastMinute: boolean
}

export interface SchoolHoliday {
  label: string
  startDate: IsoDate
  endDate: IsoDate
}
