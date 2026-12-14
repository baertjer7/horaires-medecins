// Edge Function (Deno) : création de médecins, suppression de login,
// réinitialisation de mot de passe. Réservée aux admins.
//
// Deux clients :
// - `caller` porte le JWT de l'admin : toutes les écritures dans public.doctors passent
//   par lui (RLS doctors_admin_insert/update), pour que le journal nomme l'admin ;
// - `admin` (clé service) ne sert qu'à auth.admin.* et à lire le rôle de l'appelant.
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  ADMIN_ONLY,
  deleteDoctorError,
  isAdminRole,
  LOGIN_NOT_DELETED,
  NAME_TAKEN,
  rejectionStatus,
  selfActionError,
  validateRequest,
} from './logic.ts'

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
