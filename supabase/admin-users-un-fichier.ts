// Fonction admin-users en UN seul fichier, à coller dans Supabase > Edge Functions > éditeur.
// Générée à partir de supabase/functions/admin-users/{logic.ts,index.ts} : ne pas modifier à la main.
import { createClient } from 'npm:@supabase/supabase-js@2'

// Validation pure des requêtes de la fonction admin-users.
// Aucune dépendance Deno : importable par Vitest et par index.ts.

export const ADMIN_ONLY = 'Accès réservé aux admins'
export const NAME_TAKEN = 'Ce nom est déjà utilisé, ajoutez une initiale'
export const SELF_FORBIDDEN = 'Vous ne pouvez pas modifier votre propre compte ainsi'
export const HAS_HISTORY =
  'Ce médecin a un historique : utilisez « Marquer comme parti » ou « Supprimer le login ».'
export const LOGIN_NOT_DELETED =
  'Le médecin a été supprimé, mais son login n’a pas pu l’être : supprimez-le dans Supabase (Authentication > Users).'

export const ROLES = ['utilisateur', 'admin1', 'admin2'] as const
export type Role = (typeof ROLES)[number]

export const MIN_PASSWORD_LENGTH = 8

interface Identity {
  displayName: string
  shortName: string
  color: string
  startDate: string
}

export type AdminRequest =
  | ({ action: 'create'; email: string; role: Role; tempPassword: string } & Identity)
  | ({ action: 'create_external' } & Identity)
  | { action: 'remove_login'; doctorId: string; endDate: string }
  | { action: 'reset_password'; doctorId: string; tempPassword: string }
  | { action: 'delete_doctor'; doctorId: string }

export type Validation = { ok: true; req: AdminRequest } | { ok: false; error: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

type Body = Record<string, unknown>

function str(b: Body, key: string): string | null {
  const v = b[key]
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

function isDate(v: string | null): v is string {
  return v !== null && ISO_DATE.test(v) && !Number.isNaN(Date.parse(v))
}

function checkPassword(p: string | null): string | null {
  return p !== null && p.length >= MIN_PASSWORD_LENGTH
    ? null
    : `Le mot de passe provisoire doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères`
}

function identity(b: Body): Identity | string {
  const displayName = str(b, 'displayName')
  const shortName = str(b, 'shortName')
  const color = str(b, 'color')
  const startDate = str(b, 'startDate')
  if (!displayName) return 'Nom manquant'
  if (!shortName || shortName.trim().length > 30) return 'Nom dans la grille manquant ou trop long (30 caractères maximum)'
  if (!color || !/^(?:[1-9]|1[0-9]|20)$/.test(color)) return 'Couleur invalide'
  if (!isDate(startDate)) return "Date d'arrivée invalide"
  return { displayName, shortName, color, startDate }
}

export function validateRequest(body: unknown): Validation {
  if (typeof body !== 'object' || body === null) return { ok: false, error: ADMIN_ONLY }
  const b = body as Body
  const fail = (error: string): Validation => ({ ok: false, error })

  switch (b.action) {
    case 'create': {
      const id = identity(b)
      if (typeof id === 'string') return fail(id)
      const email = str(b, 'email')
      if (!email || !EMAIL.test(email)) return fail('E-mail invalide')
      const role = b.role
      if (!ROLES.includes(role as Role)) return fail('Rôle invalide')
      const tempPassword = str(b, 'tempPassword')
      const pwError = checkPassword(tempPassword)
      if (pwError) return fail(pwError)
      return { ok: true, req: { action: 'create', ...id, email, role: role as Role, tempPassword: tempPassword! } }
    }
    case 'create_external': {
      const id = identity(b)
      if (typeof id === 'string') return fail(id)
      return { ok: true, req: { action: 'create_external', ...id } }
    }
    case 'remove_login': {
      const doctorId = str(b, 'doctorId')
      const endDate = str(b, 'endDate')
      if (!doctorId) return fail('Médecin manquant')
      if (!isDate(endDate)) return fail('Date de départ invalide')
      return { ok: true, req: { action: 'remove_login', doctorId, endDate } }
    }
    case 'reset_password': {
      const doctorId = str(b, 'doctorId')
      const tempPassword = str(b, 'tempPassword')
      if (!doctorId) return fail('Médecin manquant')
      const pwError = checkPassword(tempPassword)
      if (pwError) return fail(pwError)
      return { ok: true, req: { action: 'reset_password', doctorId, tempPassword: tempPassword! } }
    }
    case 'delete_doctor': {
      const doctorId = str(b, 'doctorId')
      if (!doctorId) return fail('Médecin manquant')
      return { ok: true, req: { action: 'delete_doctor', doctorId } }
    }
    default:
      return fail(ADMIN_ONLY)
  }
}

/** Statut HTTP d'un refus de validation : 403 pour une action non reconnue, 400 sinon. */
export function rejectionStatus(error: string): 400 | 403 {
  return error === ADMIN_ONLY ? 403 : 400
}

export function isAdminRole(role: unknown): boolean {
  return role === 'admin1' || role === 'admin2'
}

/** Un admin ne supprime pas son propre login (il se couperait l'accès). */
export function selfActionError(req: AdminRequest, callerDoctorId: string): string | null {
  return (req.action === 'remove_login' || req.action === 'delete_doctor') && req.doctorId === callerDoctorId
    ? SELF_FORBIDDEN
    : null
}

/** Erreur de la fonction SQL delete_doctor → statut HTTP et message pour l'appelant. */
export function deleteDoctorError(message: string): { status: 403 | 404 | 409 | 500; error: string } {
  if (message.includes('historique')) return { status: 409, error: HAS_HISTORY }
  if (message.includes('soi_meme')) return { status: 403, error: SELF_FORBIDDEN }
  if (message.includes('inconnu')) return { status: 404, error: 'Médecin introuvable' }
  if (message.includes('Réservé aux admins')) return { status: 403, error: ADMIN_ONLY }
  return { status: 500, error: 'Suppression impossible' }
}

// Edge Function (Deno) : création de médecins, suppression de login,
// réinitialisation de mot de passe. Réservée aux admins.
//
// Deux clients :
// - `caller` porte le JWT de l'admin : toutes les écritures dans public.doctors passent
//   par lui (RLS doctors_admin_insert/update), pour que le journal nomme l'admin ;
// - `admin` (clé service) ne sert qu'à auth.admin.* et à lire le rôle de l'appelant.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

const UNIQUE_VIOLATION = '23505'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (request.method !== 'POST') return json(403, { error: ADMIN_ONLY })

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  // 1. Appelant : JWT vérifié par Supabase Auth, puis rôle lu dans doctors.
  const authorization = request.headers.get('Authorization')
  if (!authorization) return json(403, { error: ADMIN_ONLY })
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
  const { data: userData, error: userError } = await caller.auth.getUser()
  if (userError || !userData.user) return json(403, { error: ADMIN_ONLY })

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
  const { data: me } = await admin
    .from('doctors')
    .select('id, role')
    .eq('user_id', userData.user.id)
    .maybeSingle()
  if (!me || !isAdminRole(me.role)) return json(403, { error: ADMIN_ONLY })

  // 2. Requête.
  let body: unknown
  try {
    body = await request.json()
  } catch {
    body = null
  }
  const v = validateRequest(body)
  if (!v.ok) return json(rejectionStatus(v.error), { error: v.error })
  const req = v.req
  const selfError = selfActionError(req, me.id)
  if (selfError) return json(403, { error: selfError })

  switch (req.action) {
    case 'create': {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: req.email,
        password: req.tempPassword,
        email_confirm: true,
      })
      if (createError || !created.user) {
        return json(400, { error: 'Impossible de créer le login (e-mail déjà utilisé ?)' })
      }
      const { data: row, error: insertError } = await caller
        .from('doctors')
        .insert({
          user_id: created.user.id,
          display_name: req.displayName,
          short_name: req.shortName.trim(),
          color: req.color,
          email: req.email,
          role: req.role,
          start_date: req.startDate,
          must_change_password: true,
        })
        .select('id')
        .single()
      if (insertError || !row) {
        // Pas de login orphelin : on retire le compte auth créé juste avant.
        const { error: rollbackError } = await admin.auth.admin.deleteUser(created.user.id)
        if (rollbackError) {
          console.error('admin-users: rollback createUser impossible', created.user.id, rollbackError)
          return json(500, {
            error: `Création impossible ; le login ${req.email} a été créé sans fiche et doit être supprimé dans Supabase`,
          })
        }
        return insertError?.code === UNIQUE_VIOLATION
          ? json(409, { error: NAME_TAKEN })
          : json(500, { error: 'Création impossible' })
      }
      return json(200, { doctorId: row.id })
    }

    case 'create_external': {
      const { data: row, error } = await caller
        .from('doctors')
        .insert({
          display_name: req.displayName,
          short_name: req.shortName.trim(),
          color: req.color,
          start_date: req.startDate,
          is_external: true,
          must_change_password: false,
        })
        .select('id')
        .single()
      if (error || !row) {
        return error?.code === UNIQUE_VIOLATION
          ? json(409, { error: NAME_TAKEN })
          : json(500, { error: 'Création impossible' })
      }
      return json(200, { doctorId: row.id })
    }

    case 'remove_login': {
      const { data: doc } = await caller
        .from('doctors')
        .select('user_id')
        .eq('id', req.doctorId)
        .maybeSingle()
      if (!doc) return json(404, { error: 'Médecin introuvable' })
      // D'abord la date de départ (tracée au nom de l'admin), ensuite le login.
      const { error: endError } = await caller
        .from('doctors')
        .update({ end_date: req.endDate })
        .eq('id', req.doctorId)
      if (endError) return json(500, { error: 'Enregistrement de la date de départ impossible' })
      if (doc.user_id) {
        // Le FK « on delete set null » détache le médecin ; sa ligne et son historique restent.
        const { error } = await admin.auth.admin.deleteUser(doc.user_id)
        if (error) return json(500, { error: 'Suppression du login impossible' })
      }
      return json(200, { ok: true })
    }

    case 'delete_doctor': {
      // La RPC (appelée avec le JWT de l'admin : journal à son nom) vérifie l'absence d'historique
      // et supprime la fiche en une transaction ; elle renvoie l'ancien user_id.
      // Si la suppression du login échoue ensuite, la fiche est déjà partie (l'opération ne peut
      // pas être rejouée : le médecin est « introuvable ») ; on réessaie une fois, puis on signale
      // clairement que le login orphelin doit être supprimé dans Supabase.
      const { data: userId, error: rpcError } = await caller.rpc('delete_doctor', {
        p_doctor_id: req.doctorId,
      })
      if (rpcError) {
        const e = deleteDoctorError(rpcError.message)
        return json(e.status, { error: e.error })
      }
      if (userId) {
        let { error } = await admin.auth.admin.deleteUser(userId as string)
        if (error) ({ error } = await admin.auth.admin.deleteUser(userId as string))
        if (error) {
          console.error('admin-users: login orphelin après delete_doctor', userId, error)
          return json(500, { error: LOGIN_NOT_DELETED })
        }
      }
      return json(200, { ok: true })
    }

    case 'reset_password': {
      const { data: doc } = await caller
        .from('doctors')
        .select('user_id')
        .eq('id', req.doctorId)
        .maybeSingle()
      if (!doc?.user_id) return json(404, { error: "Ce médecin n'a pas de login" })
      const { error } = await admin.auth.admin.updateUserById(doc.user_id, {
        password: req.tempPassword,
      })
      if (error) return json(500, { error: 'Réinitialisation impossible' })
      const { error: markError } = await caller
        .from('doctors')
        .update({ must_change_password: true })
        .eq('id', req.doctorId)
      if (markError) return json(500, { error: 'Réinitialisation impossible' })
      return json(200, { ok: true })
    }
  }
})
