/** Vrai si l'application a été construite sans l'adresse ou la clé publique de Supabase. */
export function configMissing(): boolean {
  return !import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY
}
