// Restauration : réinjecte donnees/json/*.json dans une base Supabase vierge dont les migrations
// ont déjà été appliquées. Usage : DATABASE_URL="postgresql://..." node scripts/restaurer.mjs
// (nécessite le paquet « pg » : npm install --no-save pg). Tout est fait dans une seule transaction.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Ordre qui respecte les clés étrangères. audit_log passe en dernier.
export const ORDRE = [
  'doctors', 'months', 'settings', 'campaigns', 'school_holidays', 'assignments', 'leave_requests',
  'desiderata', 'exchange_requests', 'exchange_offers', 'alert_dismissals', 'notifications', 'audit_log',
]

// Tables déjà remplies dans un projet neuf : vidées avant réinsertion.
const VIDER_AVANT = ['settings', 'school_holidays', 'audit_log']

export async function restaurer(client, dossier) {
  await client.query('begin')
  try {
    // Désactive les triggers (journal, notifications, garde des mois clôturés) : on réinjecte l'état tel quel.
    await client.query("set local session_replication_role = 'replica'")
    for (const table of ORDRE) {
      let lignes = JSON.parse(await readFile(join(dossier, `${table}.json`), 'utf8'))
      // Les comptes de connexion (auth.users) ne sont pas sauvegardés : les médecins seront reliés à un
      // nouveau compte depuis l'application (Gestion > Médecins).
      if (table === 'doctors') lignes = lignes.map((l) => ({ ...l, user_id: null }))
      // Tables pré-remplies par les migrations (réglages initiaux, vacances scolaires du seed, journal
      // de ces insertions) : on les vide pour ne garder que la sauvegarde, sans doublons.
      if (VIDER_AVANT.includes(table)) await client.query(`delete from public.${table}`)
      if (!lignes.length) continue
      await client.query(
        `insert into public.${table} select * from json_populate_recordset(null::public.${table}, $1::json)`,
        [JSON.stringify(lignes)],
      )
      console.log(`${table} : ${lignes.length} lignes`)
    }
    // Recale toute séquence / identité (colonne serial ou identity) après l'insertion d'identifiants explicites.
    const { rows } = await client.query(
      `select table_name, column_name from information_schema.columns
       where table_schema = 'public' and table_name = any($1) and (column_default like 'nextval(%' or is_identity = 'YES')`,
      [ORDRE],
    )
    for (const { table_name: t, column_name: c } of rows) {
      await client.query(
        `select setval(pg_get_serial_sequence('public.${t}', '${c}'), greatest((select max(${c}) from public.${t}), 1))`,
      )
    }
    await client.query('commit')
  } catch (e) {
    // Un échec du rollback ne doit pas masquer l'erreur d'origine.
    await client.query('rollback').catch(() => {})
    throw e
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL est obligatoire (chaîne de connexion Postgres du projet Supabase).')
    process.exit(1)
  }
  const { default: pg } = await import('pg')
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await restaurer(client, join(dirname(fileURLToPath(import.meta.url)), '..', 'donnees', 'json'))
  } catch (e) {
    console.error('Échec de la restauration (rien n’a été modifié) :', e.message)
    process.exitCode = 1
  } finally {
    await client.end()
  }
}
