import { createClient } from '@supabase/supabase-js'

// Valeurs de repli : permet d'importer le module (tests, build sans .env) sans erreur.
const url = import.meta.env.VITE_SUPABASE_URL || 'http://localhost:54321'
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'anon-key-manquante'

export const supabase = createClient(url, anonKey)
