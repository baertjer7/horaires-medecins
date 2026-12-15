import type { DoctorRate, IsoDate } from '../../domain/types'
import { LocalizedError } from '../../i18n'
import { supabase } from '../supabase'

interface RateRow {
  id: string
  doctor_id: string
  rate: number | string
  valid_from: string
}

const COLUMNS = 'id, doctor_id, rate, valid_from'

const toRate = (r: RateRow): DoctorRate => ({
  id: r.id,
  doctorId: r.doctor_id,
  rate: Number(r.rate),
  validFrom: r.valid_from,
})

/** Tarifs horaires (admins seulement : pour un autre utilisateur, la base ne renvoie rien). */
export async function listRates(doctorId?: string): Promise<DoctorRate[]> {
  let query = supabase.from('doctor_rates').select(COLUMNS).order('valid_from', { ascending: false })
  if (doctorId) query = query.eq('doctor_id', doctorId)
  const { data, error } = await query
  if (error) throw error
  return (data as RateRow[]).map(toRate)
}

/** Ajoute un tarif valable à partir de `validFrom` ; refuse une date déjà utilisée pour ce médecin. */
export async function addRate(doctorId: string, rate: number, validFrom: IsoDate): Promise<void> {
  const { error } = await supabase.from('doctor_rates').insert({ doctor_id: doctorId, rate, valid_from: validFrom })
  if (error) {
    if (error.code === '23505') throw new LocalizedError('rates.error.duplicate')
    throw error
  }
}

export async function deleteRate(id: string): Promise<void> {
  const { error } = await supabase.from('doctor_rates').delete().eq('id', id)
  if (error) throw error
}
