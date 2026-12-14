/** Nombre de lignes par page : le plafond de réponse de PostgREST (« max rows ») chez Supabase. */
export const PAGE_SIZE = 1000

type PageResult = PromiseLike<{ data: unknown; error: unknown }>

/**
 * Lit toutes les lignes d'une requête, page par page. `page(from, to)` doit renvoyer la requête
 * bornée par `.range(from, to)` et triée sur une clé unique (sinon une ligne peut être lue deux fois
 * ou sautée d'une page à l'autre). S'arrête à la première page incomplète.
 */
export async function fetchAllPages<T>(page: (from: number, to: number) => PageResult): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1)
    if (error) throw error
    const chunk = (data ?? []) as T[]
    rows.push(...chunk)
    if (chunk.length < PAGE_SIZE) return rows
  }
}
