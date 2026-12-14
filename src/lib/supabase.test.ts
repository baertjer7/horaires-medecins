import { supabaseOrigin } from './supabase'

describe('supabaseOrigin', () => {
  it('retire /rest/v1/ et les espaces', () => {
    expect(supabaseOrigin(' https://abc.supabase.co/rest/v1/ ')).toBe('https://abc.supabase.co')
  })
  it('garde une adresse déjà correcte', () => {
    expect(supabaseOrigin('https://abc.supabase.co')).toBe('https://abc.supabase.co')
  })
  it('repli local si vide', () => {
    expect(supabaseOrigin('')).toBe('http://localhost:54321')
  })
})
