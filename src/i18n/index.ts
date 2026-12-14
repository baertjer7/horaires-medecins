import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { PostCode } from '../domain/types'
import { fr } from './fr'
import type { Dictionary, MessageKey } from './fr'
import { nl } from './nl'

export type { MessageKey } from './fr'

export type Lang = 'fr' | 'nl'
export type Params = Record<string, string | number>
export type TFunction = (key: MessageKey, params?: Params) => string

/** Clé `localStorage` du choix manuel de langue. */
export const LANG_STORAGE_KEY = 'langue'

const DICTIONARIES: Record<Lang, Dictionary> = { fr, nl }

/** Locale des dates et du `<html lang>`. */
export const LOCALES: Record<Lang, string> = { fr: 'fr-BE', nl: 'nl-BE' }

/** Traduit hors composant ; `{nom}` est remplacé par `params.nom`. */
export function translate(lang: Lang, key: MessageKey, params?: Params): string {
  const text = DICTIONARIES[lang][key]
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match))
}

/** Message à afficher, gardé sous forme de clé : il suit un changement de langue. */
export interface Message {
  key: MessageKey
  params?: Params
}

/**
 * Erreur dont le texte est une clé du dictionnaire (traduite à l'affichage).
 * `message` reste le texte français, pour les journaux et les outils.
 */
export class LocalizedError extends Error {
  readonly key: MessageKey
  readonly params?: Params

  constructor(key: MessageKey, params?: Params) {
    super(translate('fr', key, params))
    this.name = 'LocalizedError'
    this.key = key
    this.params = params
  }
}

/** Clé d'une erreur traduisible, sinon `fallback`. */
export function errorKey(error: unknown, fallback: MessageKey): MessageKey {
  return error instanceof LocalizedError ? error.key : fallback
}

/** Message à afficher pour une erreur : celui de l'erreur traduisible, sinon `fallback`. */
export function errorMessage(error: unknown, fallback: MessageKey): Message {
  return error instanceof LocalizedError ? { key: error.key, params: error.params } : { key: fallback }
}

/** Langue du navigateur : le premier code français ou néerlandais décide ; par défaut le français. */
export function detectLang(languages: readonly string[]): Lang {
  for (const code of languages) {
    const lower = code.toLowerCase()
    if (lower.startsWith('nl')) return 'nl'
    if (lower.startsWith('fr')) return 'fr'
  }
  return 'fr'
}

function storedLang(): Lang | null {
  try {
    const v = localStorage.getItem(LANG_STORAGE_KEY)
    return v === 'fr' || v === 'nl' ? v : null
  } catch {
    return null
  }
}

/** Choix mémorisé, sinon langue du téléphone / navigateur. */
export function initialLang(): Lang {
  const stored = storedLang()
  if (stored) return stored
  if (typeof navigator === 'undefined') return 'fr'
  return detectLang(navigator.languages ?? (navigator.language ? [navigator.language] : []))
}

interface I18nValue {
  lang: Lang
  setLang(lang: Lang): void
}

// Sans fournisseur (tests de composants isolés) : français, sans changement possible.
const I18nContext = createContext<I18nValue>({ lang: 'fr', setLang: () => undefined })

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)

  useEffect(() => {
    document.documentElement.lang = LOCALES[lang]
  }, [lang])

  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next)
    } catch {
      // Stockage indisponible (navigation privée) : le choix vaut pour la session en cours.
    }
  }, [])

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang])
  return createElement(I18nContext.Provider, { value }, children)
}

/** Langue affichée et changement de langue. */
export function useLang(): I18nValue {
  return useContext(I18nContext)
}

/** `t(clé, paramètres)` dans la langue affichée. */
export function useT(): TFunction {
  const { lang } = useLang()
  return useCallback((key, params) => translate(lang, key, params), [lang])
}

// --- Dates -----------------------------------------------------------------

const cache = new Map<string, string[]>()

function names(lang: Lang, kind: string, build: (locale: string) => string[]): string[] {
  const id = `${lang}|${kind}`
  let list = cache.get(id)
  if (!list) {
    list = build(LOCALES[lang])
    cache.set(id, list)
  }
  return list
}

const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 12))

/** « janvier » … « décembre » / « januari » … « december ». */
export function monthNames(lang: Lang): string[] {
  return names(lang, 'month', (locale) => {
    const f = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' })
    return Array.from({ length: 12 }, (_, i) => f.format(utc(2021, i, 1)))
  })
}

/** Du lundi au dimanche : « lundi » / « maandag ». */
export function weekdayNames(lang: Lang): string[] {
  return names(lang, 'weekday', (locale) => {
    const f = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' })
    // Le 4 janvier 2021 est un lundi.
    return Array.from({ length: 7 }, (_, i) => f.format(utc(2021, 0, 4 + i)))
  })
}

/** Du lundi au dimanche, abrégé sans point : « lun » / « ma ». */
export function weekdayShortNames(lang: Lang): string[] {
  return names(lang, 'weekday-short', (locale) => {
    const f = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
    return Array.from({ length: 7 }, (_, i) => f.format(utc(2021, 0, 4 + i)).replace('.', ''))
  })
}

/** Du lundi au dimanche, deux lettres : « lu » / « ma ». */
export function weekdayTinyNames(lang: Lang): string[] {
  return weekdayShortNames(lang).map((d) => d.slice(0, 2))
}

/** Date et heure en JJ/MM/AAAA, fuseau Europe/Brussels. */
export function fmtBrusselsDate(date: Date, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    timeZone: 'Europe/Brussels',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

// --- Shifts et fériés --------------------------------------------------------

/** Code affiché d'un shift : J1 J2 X N1 N2 (FR), D1 D2 X N1 N2 (NL). Les codes en base ne changent pas. */
export function postLabel(post: PostCode, lang: Lang): string {
  return translate(lang, `code.${post}`)
}

/** Nom complet d'un shift : « Shift 1 jour » / « Dagshift 1 », « X-shift ». */
export function postName(post: PostCode, lang: Lang): string {
  return translate(lang, `post.${post}`)
}

/** Libellés français des fériés (`domain/calendar`), qui servent aussi d'identifiants. */
const HOLIDAY_KEYS: Record<string, MessageKey> = {
  "Jour de l'An": 'holiday.newYear',
  'Lundi de Pâques': 'holiday.easterMonday',
  'Fête du Travail': 'holiday.labourDay',
  Ascension: 'holiday.ascension',
  'Lundi de Pentecôte': 'holiday.whitMonday',
  'Fête nationale': 'holiday.nationalDay',
  Assomption: 'holiday.assumption',
  Toussaint: 'holiday.allSaints',
  Armistice: 'holiday.armistice',
  Noël: 'holiday.christmas',
  'Réveillon de Noël': 'holiday.christmasEve',
  'Réveillon du Nouvel An': 'holiday.newYearsEve',
  'Jour férié': 'holiday.other',
}

/** Nom affiché d'un férié ; un libellé inconnu est rendu tel quel. */
export function holidayName(label: string, lang: Lang): string {
  const key = HOLIDAY_KEYS[label]
  return key ? translate(lang, key) : label
}
