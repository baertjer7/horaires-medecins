// Données fictives et interception réseau pour la vérification de largeur.
// Aucune donnée réelle : noms inventés, adresses en « exemple.test ».

export const SUPABASE_URL = 'https://exemple.supabase.co'
export const TODAY = '2026-12-15T10:00:00'

const ADMIN_ID = 'd01'
const USER_ID = 'u-admin'

const NAMES = [
  'Alba', 'Brisa', 'Cléo', 'Dorian', 'Eliot', 'Fauve', 'Gaspard', 'Héloïse', 'Ilan', 'Jade',
  'Kenzo', 'Lorane', 'Maëlys', 'Nolan', 'Ophélie', 'Perrine', 'Quentin',
  'Vandermeersch-Longuet', // nom long : met la mise en page à l'épreuve
  'Externe Nord', 'Externe Sud', 'Parti Test',
]

const pad = (n, w = 2) => String(n).padStart(w, '0')
const id = (i) => `d${pad(i + 1)}`

export const doctors = NAMES.map((name, i) => {
  const external = name.startsWith('Externe')
  const departed = name === 'Parti Test'
  return {
    id: id(i),
    display_name: name,
    short_name: name,
    color: ['bleu', 'vert', 'orange', 'rose', 'violet', 'turquoise'][i % 6],
    role: i === 0 ? 'admin1' : 'utilisateur',
    is_external: external,
    fixed_days: i === 3,
    start_date: '2020-01-01',
    end_date: departed ? '2026-09-30' : null,
    email: external ? null : `medecin${pad(i + 1)}@exemple.test`,
    user_id: i === 0 ? USER_ID : external ? null : `u${pad(i + 1)}`,
    must_change_password: false,
  }
})

const internal = doctors.filter((d) => !d.is_external && d.end_date === null)
const externals = doctors.filter((d) => d.is_external)
const POSTS = ['J1', 'J2', 'J3', 'N1', 'N2']

function dayIso(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Octobre à décembre 2026 : les 5 postes de chaque jour sont occupés. */
export const assignments = []
{
  let n = 0
  for (const [y, m, last] of [[2026, 10, 31], [2026, 11, 30], [2026, 12, 31]]) {
    for (let d = 1; d <= last; d++) {
      for (const post of POSTS) {
        const ext = (d + post.length + m) % 17 === 0
        const doc = ext ? externals[n % externals.length] : internal[(n * 5 + Math.floor(n / 9)) % internal.length]
        assignments.push({ id: `a-${dayIso(y, m, d)}-${post}`, date: dayIso(y, m, d), post, doctor_id: doc.id })
        n++
      }
    }
  }
}
// Le médecin connecté occupe le premier poste du dernier jour de l'année : la bulle « Échanger / Céder » s'y ouvre (largeur.mjs).
assignments.find((a) => a.date === '2026-12-31' && a.post === 'J1').doctor_id = ADMIN_ID
// Fériés tenus par le médecin connecté : la carte « Mes fériés » et l'onglet « Médailles » ne sont pas vides.
// Armistice (fait), Noël (prévu) ; un Noël de l'an dernier, dans un mois publié (dernier Noël travaillé).
for (const [date, post] of [['2026-11-11', 'J2'], ['2026-11-01', 'N2'], ['2026-12-25', 'N1']]) {
  assignments.find((a) => a.date === date && a.post === post).doctor_id = ADMIN_ID
}
// Un médecin extérieur tient aussi des fériés : la section « Hors statistiques » de l'onglet « Médailles » existe.
for (const [date, post] of [['2026-11-01', 'J1'], ['2026-12-24', 'J2']]) {
  assignments.find((a) => a.date === date && a.post === post).doctor_id = externals[0].id
}
for (const [date, post, doc] of [['2025-12-24', 'N1', ADMIN_ID], ['2025-12-25', 'J1', ADMIN_ID], ['2025-12-25', 'J2', 'd02']]) {
  assignments.push({ id: `a-${date}-${post}`, date, post, doctor_id: doc })
}
const postRow = (date, post) => ({ id: `a-${date}-${post}`, date, post })

const months = [
  { year: 2025, month: 12, status: 'cloture', closed_at: '2025-12-31T20:00:00Z', corrected_after_close: false },
  { year: 2026, month: 10, status: 'publie', closed_at: null, corrected_after_close: false },
  { year: 2026, month: 11, status: 'cloture', closed_at: '2026-11-30T20:00:00Z', corrected_after_close: false },
  { year: 2026, month: 12, status: 'publie', closed_at: null, corrected_after_close: false },
]

const settings = [{ key: 'stats_start', value: '2026-10-01' }]

const leave_requests = [
  ['d02', '2026-12-21', '2026-12-27', 'valide'],
  ['d03', '2026-12-28', '2027-01-03', 'en_attente'],
  ['d04', '2026-12-07', '2026-12-09', 'refuse'],
  ['d05', '2026-10-26', '2026-11-01', 'valide'],
  ['d06', '2026-12-22', '2026-12-24', 'en_attente'],
  ['d18', '2026-12-29', '2026-12-31', 'valide'],
].map(([doctor_id, start_date, end_date, status], i) => ({
  id: `l${i + 1}`, doctor_id, start_date, end_date, status, admin_comment: status === 'refuse' ? 'Effectif insuffisant' : null,
  campaign_id: 'c1',
}))

const campaigns = [
  { id: 'c1', kind: 'conges', first_month: '2027-01-01', last_month: '2027-03-01', deadline: '2026-12-31', status: 'ouverte' },
  { id: 'c2', kind: 'desiderata', first_month: '2027-01-01', last_month: '2027-01-01', deadline: '2026-12-20', status: 'ouverte' },
]

const desiderata = [
  { id: 'x1', doctor_id: 'd02', date: '2026-12-24', part: 'nuit' },
  { id: 'x2', doctor_id: 'd03', date: '2026-12-25', part: 'jour' },
]

const school_holidays = [
  { id: 'h1', label: 'Vacances de Noël', start_date: '2026-12-21', end_date: '2027-01-03' },
  { id: 'h2', label: 'Congé de détente', start_date: '2026-11-02', end_date: '2026-11-08' },
]

const exchange_requests = [
  // Reçue par l'admin (échange ciblé).
  {
    id: 'e1', kind: 'echange', mode: 'cible', status: 'ouverte', requester_id: 'd02', target_doctor_id: ADMIN_ID,
    taker_id: null, created_at: '2026-12-10T09:00:00Z', concluded_at: null,
    post: postRow('2026-12-20', 'J1'), target_post: postRow('2026-12-22', 'N1'), taken_post: null, offers: [],
  },
  // Envoyée par l'admin.
  {
    id: 'e2', kind: 'cession', mode: 'cible', status: 'ouverte', requester_id: ADMIN_ID, target_doctor_id: 'd03',
    taker_id: null, created_at: '2026-12-11T09:00:00Z', concluded_at: null,
    post: postRow('2026-12-23', 'J2'), target_post: null, taken_post: null, offers: [],
  },
  // Ouverte à tous, avec une offre.
  {
    id: 'e3', kind: 'echange', mode: 'cantonade', status: 'ouverte', requester_id: 'd04', target_doctor_id: null,
    taker_id: null, created_at: '2026-12-12T09:00:00Z', concluded_at: null,
    post: postRow('2026-12-26', 'N2'), target_post: null, taken_post: null,
    offers: [{ id: 'o1', offerer_id: 'd05', status: 'proposee', offered: postRow('2026-12-27', 'J3') }],
  },
  // Historique.
  {
    id: 'e4', kind: 'echange', mode: 'cible', status: 'conclue', requester_id: 'd06', target_doctor_id: 'd07',
    taker_id: 'd07', created_at: '2026-12-01T09:00:00Z', concluded_at: '2026-12-02T09:00:00Z',
    post: postRow('2026-12-18', 'J1'), target_post: postRow('2026-12-19', 'J1'), taken_post: postRow('2026-12-19', 'J1'), offers: [],
  },
  {
    id: 'e5', kind: 'cession', mode: 'cantonade', status: 'refusee', requester_id: 'd08', target_doctor_id: 'd09',
    taker_id: null, created_at: '2026-12-03T09:00:00Z', concluded_at: '2026-12-04T09:00:00Z',
    post: postRow('2026-12-30', 'N1'), target_post: null, taken_post: null, offers: [],
  },
]

const audit_log = Array.from({ length: 12 }, (_, i) => ({
  id: 100 - i,
  at: `2026-12-${pad(14 - (i % 5))}T${pad(8 + i)}:00:00Z`,
  actor: USER_ID,
  actor_doctor_id: ADMIN_ID,
  table_name: i % 3 === 0 ? 'assignments' : i % 3 === 1 ? 'months' : 'leave_requests',
  row_id: `a-2026-12-${pad(i + 1)}-J1`,
  action: i % 3 === 0 ? 'UPDATE' : 'INSERT',
  before: i % 3 === 0 ? { doctor_id: 'd02' } : null,
  after: { doctor_id: 'd03' },
}))

// Tarifs horaires fictifs (admins) : un historique de trois lignes pour le premier médecin.
const doctor_rates = [
  { id: 'r1', doctor_id: 'd01', rate: 95.5, valid_from: '2027-03-01' },
  { id: 'r2', doctor_id: 'd01', rate: 90, valid_from: '2026-12-01' },
  { id: 'r3', doctor_id: 'd01', rate: 85, valid_from: '2026-01-01' },
]

// Dons d'heures fictifs : un reçu en attente par l'admin, un donné et un reçu acceptés (mention sur le planning).
const gift = (id, date, post, giver, receiver, hours, status) => ({
  id, assignment_id: `a-${date}-${post}`, date, post, giver_id: giver, receiver_id: receiver, hours, status,
  created_at: '2026-12-12T09:00:00Z', decided_at: status === 'en_attente' ? null : '2026-12-13T09:00:00Z',
})
const hour_gifts = [
  gift('g1', '2026-12-18', 'J1', 'd03', ADMIN_ID, 1.5, 'en_attente'),
  gift('g2', '2026-12-17', 'N1', ADMIN_ID, 'd04', 2, 'acceptee'),
  gift('g3', '2026-12-17', 'J2', 'd05', ADMIN_ID, 0.5, 'acceptee'),
  gift('g4', '2026-12-19', 'J3', ADMIN_ID, 'd18', 3, 'refusee'),
]

const TABLES = {
  doctors, assignments, months, settings, leave_requests, campaigns, desiderata, school_holidays,
  exchange_requests, audit_log, notifications: [], alert_dismissals: [], doctor_rates, hour_gifts,
}

function matches(row, key, expr) {
  if (!(key in row)) return true
  const v = row[key]
  const dot = expr.indexOf('.')
  const op = expr.slice(0, dot)
  const arg = expr.slice(dot + 1)
  switch (op) {
    case 'eq': return String(v) === arg
    case 'neq': return String(v) !== arg
    case 'gte': return String(v) >= arg
    case 'lte': return String(v) <= arg
    case 'gt': return String(v) > arg
    case 'lt': return String(v) < arg
    case 'is': return arg === 'null' ? v === null : v !== null
    case 'in': return arg.replace(/^\(|\)$/g, '').split(',').includes(String(v))
    default: return true
  }
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'or', 'and'])

function rowsFor(table, url, range) {
  let rows = TABLES[table] ?? []
  for (const [key, expr] of url.searchParams) {
    if (RESERVED.has(key)) continue
    rows = rows.filter((r) => matches(r, key, expr))
  }
  if (range) {
    const [from, to] = range
    rows = rows.slice(from, to + 1)
  }
  return rows
}

export const session = {
  access_token: 'jeton-fictif',
  refresh_token: 'rafraichissement-fictif',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 4102444800,
  user: { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'medecin01@exemple.test', app_metadata: {}, user_metadata: {}, created_at: '2020-01-01T00:00:00Z' },
}

export const storageKey = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': '*',
}

/** Répond à toute requête vers l'origine Supabase (REST, auth, RPC) avec les données fictives. */
export async function interceptSupabase(context) {
  // Filet : rien ne sort vers un autre hôte que le serveur local (pas de DNS réel en CI) ;
  // déclaré en premier, donc moins prioritaire que les routes ci-dessous.
  await context.route((url) => !['127.0.0.1', 'localhost'].includes(url.hostname) && url.hostname !== new URL(SUPABASE_URL).hostname, (route) => route.abort())
  // Realtime (WebSocket) : refusé proprement, l'app fonctionne sans.
  await context.routeWebSocket(/exemple\.supabase\.co/, (ws) => ws.close())
  await context.route(`${SUPABASE_URL}/**`, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const json = (body, status = 200, headers = {}) =>
      route.fulfill({ status, contentType: 'application/json', headers: { ...CORS, ...headers }, body: JSON.stringify(body) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = url.pathname
    if (path.startsWith('/auth/v1/user')) return json(session.user)
    if (path.startsWith('/auth/v1/')) return json(session)
    if (path.startsWith('/functions/v1/')) return json({})
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/').pop()
      return json(fn === 'current_doctor_id' ? ADMIN_ID : null)
    }
    if (path.startsWith('/rest/v1/')) {
      if (req.method() !== 'GET' && req.method() !== 'HEAD') return route.fulfill({ status: 204, headers: CORS })
      const table = path.split('/').pop()
      const range = /^(\d+)-(\d+)$/.exec(req.headers()['range'] ?? '')
      const rows = rowsFor(table, url, range ? [Number(range[1]), Number(range[2])] : null)
      if ((req.headers()['accept'] ?? '').includes('vnd.pgrst.object')) {
        return rows.length === 1
          ? json(rows[0])
          : json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: null, hint: null }, 406)
      }
      return json(rows)
    }
    return json({})
  })
}
