import { createClient } from '@supabase/supabase-js'

// Ne garde que « https://xxx.supabase.co » : tolère une adresse recopiée avec /rest/v1/ ou des espaces.
export function supabaseOrigin(raw: string | undefined): string {
  const value = (raw ?? '').trim()
  if (!value) return 'http://localhost:54321'
  try {
    return new URL(value).origin
  } catch {
    return value
  }
}

// Valeurs de repli : permet d'importer le module (tests, build sans .env) sans erreur.
const url = supabaseOrigin(import.meta.env.VITE_SUPABASE_URL)
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || 'anon-key-manquante').trim()

export const supabase = createClient(url, anonKey)
