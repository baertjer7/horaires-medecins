// Sauvegarde quotidienne : télécharge toutes les tables Supabase et écrit JSON, CSV, classeur Excel
// et grilles des mois clôturés. Variables : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PAGE = 1000
const BOM = '﻿'
const POSTS = ['J1', 'J2', 'J3', 'N1', 'N2']

// Tables sauvegardées et ordre stable (clé primaire) pour la pagination.
export const TABLES = [
  { name: 'doctors', order: ['id'] },
  { name: 'months', order: ['year', 'month'] },
  { name: 'assignments', order: ['id'] },
  { name: 'leave_requests', order: ['id'] },
  { name: 'desiderata', order: ['id'] },
  { name: 'campaigns', order: ['id'] },
  { name: 'exchange_requests', order: ['id'] },
  { name: 'exchange_offers', order: ['id'] },
  { name: 'alert_dismissals', order: ['signature'] },
  { name: 'school_holidays', order: ['id'] },
  { name: 'settings', order: ['key'] },
  { name: 'audit_log', order: ['id'] },
  { name: 'notifications', order: ['id'] },
]

const RETRIES = 2
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** Une page, avec 2 nouvelles tentatives (pause 1 s puis 3 s) sur erreur réseau ou 5xx ; une 4xx échoue tout de suite. */
async function fetchPage(url, key, table, fetchFn, sleep) {
  for (let essai = 0; ; essai++) {
    let res
    try {
      res = await fetchFn(url, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    } catch (e) {
      if (essai >= RETRIES) throw new Error(`Table ${table} : réseau (${e.message})`)
      await sleep(1000 * (2 * essai + 1))
      continue
    }
    if (res.ok) return res.json()
    const detail = `Table ${table} : HTTP ${res.status} ${(await res.text()).slice(0, 200)}`
    if (res.status < 500 || essai >= RETRIES) throw new Error(detail)
    await sleep(1000 * (2 * essai + 1))
  }
}

/** Lit toutes les lignes d'une table par pages de 1000 (PostgREST plafonne chaque réponse). */
export async function fetchAll(baseUrl, key, table, fetchFn = fetch, sleep = wait) {
  const order = (TABLES.find((t) => t.name === table)?.order ?? ['id']).join(',')
  const rows = []
  for (let offset = 0; ; offset += PAGE) {
    const url = `${baseUrl.replace(/\/+$/, '')}/rest/v1/${table}?select=*&order=${order}&limit=${PAGE}&offset=${offset}`
    const page = await fetchPage(url, key, table, fetchFn, sleep)
    rows.push(...page)
    if (page.length < PAGE) return rows
  }
}

function cell(v) {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const csvText = (lines) => BOM + lines.map((l) => l.map(cell).join(';') + '\r\n').join('')

/** CSV Excel FR : BOM UTF-8, séparateur « ; », en-tête = union des colonnes (JSON sérialisé). */
export function toRows(_table, records) {
  const cols = []
  for (const r of records) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k)
  if (!cols.length) return BOM
  return csvText([cols, ...records.map((r) => cols.map((c) => r[c]))])
}

/** Grille d'un mois : une ligne par date, colonnes J1 J2 J3 N1 N2 (la nuit de D est sur la ligne D). */
export function monthGrid(year, month, assignments, doctors) {
  const names = new Map(doctors.map((d) => [d.id, d.short_name]))
  const prefix = `${year}-${String(month).padStart(2, '0')}-`
  const byKey = new Map()
  for (const a of assignments) if (a.date.startsWith(prefix) && a.doctor_id) byKey.set(`${a.date}|${a.post}`, a.doctor_id)
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const lines = [['Date', ...POSTS]]
  for (let d = 1; d <= days; d++) {
    const date = prefix + String(d).padStart(2, '0')
    lines.push([date, ...POSTS.map((p) => {
      const id = byKey.get(`${date}|${p}`)
      return id ? (names.get(id) ?? 'inconnu') : ''
    })])
  }
  return csvText(lines)
}

/** Écrit le fichier seulement si son contenu a changé ; renvoie true s'il a été écrit. */
async function writeIfChanged(path, content) {
  await mkdir(dirname(path), { recursive: true })
  const old = await readFile(path).catch(() => null)
  const next = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
  if (old && old.equals(next)) return false
  await writeFile(path, next)
  return true
}

/**
 * Exporte tout. Les fichiers de données sont écrits d'abord ; si le classeur Excel échoue, le reste est
 * quand même écrit (et le témoin de sauvegarde mis à jour) puis l'erreur est relancée à la fin.
 * Renvoie la liste des fichiers réellement écrits.
 */
export async function run({
  url, key, root = '.', fetchFn = fetch, log = console.log, sleep = wait,
  build, now = () => new Date(),
} = {}) {
  const data = {}
  for (const { name } of TABLES) {
    data[name] = await fetchAll(url, key, name, fetchFn, sleep)
    log(`${name} : ${data[name].length} lignes`)
  }
  const written = []
  const put = async (rel, content) => {
    if (await writeIfChanged(join(root, rel), content)) written.push(rel)
    return written.includes(rel)
  }
  let jsonChanged = false
  for (const { name } of TABLES) {
    const j = await put(`donnees/json/${name}.json`, JSON.stringify(data[name], null, 2) + '\n')
    await put(`donnees/csv/${name}.csv`, toRows(name, data[name]))
    jsonChanged ||= j
  }
  for (const m of data.months.filter((x) => x.status === 'cloture')) {
    const file = `${m.year}-${String(m.month).padStart(2, '0')}.csv`
    await put(`mois-clotures/${file}`, monthGrid(m.year, m.month, data.assignments, data.doctors))
  }

  // Le classeur xlsx n'est pas reproductible octet pour octet : on ne le réécrit que si les données ont changé.
  let xlsxError = null
  const hasXlsx = await readFile(join(root, 'donnees/horaires.xlsx')).then(() => true, () => false)
  if (jsonChanged || !hasXlsx) {
    try {
      const buildWorkbook = build ?? (await import('./exportWorkbook.mjs')).buildWorkbook
      const buf = await buildWorkbook({
        doctors: data.doctors, months: data.months, assignments: data.assignments,
        leaveRequests: data.leave_requests, desiderata: data.desiderata,
        exchangeRequests: data.exchange_requests, auditLog: data.audit_log,
        campaigns: data.campaigns, exchangeOffers: data.exchange_offers, settings: data.settings,
        schoolHolidays: data.school_holidays, alertDismissals: data.alert_dismissals,
      })
      await put('donnees/horaires.xlsx', Buffer.from(buf))
    } catch (e) {
      xlsxError = e
    }
  }

  // Témoin : modifié à chaque réussite, donc un commit par jour (évite que GitHub désactive le workflow
  // planifié après 60 jours sans activité, et rend visible une sauvegarde manquante).
  const temoin = [
    `Dernière sauvegarde (UTC) : ${now().toISOString()}`,
    ...TABLES.map((t) => `${t.name} : ${data[t.name].length} lignes`),
    ...(xlsxError ? [`ATTENTION : classeur Excel non généré (${xlsxError.message})`] : []),
  ]
  await put('donnees/derniere-sauvegarde.txt', temoin.join('\n') + '\n')
  if (xlsxError) throw new Error(`Classeur Excel : ${xlsxError.message}`, { cause: xlsxError })
  return written
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.error('SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont obligatoires.')
    process.exit(1)
  }
  run({ url, key }).catch((e) => {
    console.error('Échec de la sauvegarde :', e.message)
    process.exit(1)
  })
}
