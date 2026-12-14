import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import SettingsPage from './SettingsPage'

const settingsApi = vi.hoisted(() => ({ getSettings: vi.fn(), saveSettings: vi.fn() }))
const leaveApi = vi.hoisted(() => ({
  getSchoolHolidayRows: vi.fn(),
  createSchoolHoliday: vi.fn(),
  updateSchoolHoliday: vi.fn(),
  deleteSchoolHoliday: vi.fn(),
}))
vi.mock('../../lib/api/settings', () => settingsApi)
vi.mock('../../lib/api/leave', () => leaveApi)

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-14T12:00:00') })
  settingsApi.getSettings.mockResolvedValue(structuredClone(DEFAULT_SETTINGS))
  settingsApi.saveSettings.mockResolvedValue(undefined)
  leaveApi.getSchoolHolidayRows.mockResolvedValue([
    { id: 'h1', label: 'Noël', startDate: '2026-12-21', endDate: '2027-01-03' },
  ])
  leaveApi.createSchoolHoliday.mockResolvedValue(undefined)
  leaveApi.updateSchoolHoliday.mockResolvedValue(undefined)
  leaveApi.deleteSchoolHoliday.mockResolvedValue(undefined)
})

afterEach(() => vi.useRealTimers())

async function renderPage() {
  const user = userEvent.setup({ advanceTimers: () => undefined })
  render(<SettingsPage />)
  await screen.findByRole('heading', { name: 'Durées des shifts' })
  return user
}

const section = (name: string) => screen.getByRole('region', { name })

describe('SettingsPage', () => {
  it('le début des statistiques s’affiche (défaut 1/12/2026) et s’enregistre', async () => {
    const user = await renderPage()
    const sec = within(section('Début des statistiques'))
    const field = sec.getByLabelText('Début des statistiques') as HTMLInputElement
    expect(field.value).toBe('2026-12-01')
    fireEvent.change(field, { target: { value: '2027-01-01' } })
    await user.click(sec.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(settingsApi.saveSettings).toHaveBeenCalledWith({ statsStart: '2027-01-01' }))
  })

  it('une date impossible (2026-13-45) désactive l’enregistrement du début des statistiques', async () => {
    await renderPage()
    const sec = within(section('Début des statistiques'))
    fireEvent.change(sec.getByLabelText('Début des statistiques'), { target: { value: '2026-13-45' } })
    expect(sec.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
  })

  it('modifier le coefficient du lundi enregistre la nouvelle valeur (virgule décimale acceptée)', async () => {
    const user = await renderPage()
    const field = screen.getByLabelText('Lundi (jour)')
    await user.clear(field)
    await user.type(field, '1,4')
    await user.click(within(section('Coefficients de pénibilité')).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() =>
      expect(settingsApi.saveSettings).toHaveBeenCalledWith({
        coefficients: { ...DEFAULT_SETTINGS.coefficients, lundi: 1.4 },
      }),
    )
  })

  it('une durée de 30 affiche « Entre 1 et 24 heures » et n’enregistre pas', async () => {
    const user = await renderPage()
    const field = screen.getByLabelText('J1 · Shift 1 jour')
    await user.clear(field)
    await user.type(field, '30')
    expect(within(section('Durées des shifts')).getByText('Entre 1 et 24 heures')).toBeInTheDocument()
    const save = within(section('Durées des shifts')).getByRole('button', { name: 'Enregistrer' })
    expect(save).toBeDisabled()
    await user.click(save)
    expect(settingsApi.saveSettings).not.toHaveBeenCalled()
  })

  it('un coefficient hors 0,5–5 affiche « Entre 0,5 et 5 » et n’enregistre pas', async () => {
    const user = await renderPage()
    const field = screen.getByLabelText('Mardi (jour)')
    await user.clear(field)
    await user.type(field, '6')
    expect(within(section('Coefficients de pénibilité')).getByText('Entre 0,5 et 5')).toBeInTheDocument()
    expect(within(section('Coefficients de pénibilité')).getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
  })

  it('retirer le 24/12 l’ajoute à « removed »', async () => {
    const user = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Retirer le 24 décembre' }))
    await waitFor(() =>
      expect(settingsApi.saveSettings).toHaveBeenCalledWith({
        holidayOverrides: { added: [], removed: ['2026-12-24'] },
      }),
    )
    expect(screen.queryByRole('button', { name: 'Retirer le 24 décembre' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rétablir le 24 décembre' })).toBeInTheDocument()
  })

  it('ajouter une date l’ajoute à « added »', async () => {
    const user = await renderPage()
    await user.type(screen.getByLabelText('Date à ajouter'), '2026-06-15')
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    await waitFor(() =>
      expect(settingsApi.saveSettings).toHaveBeenCalledWith({
        holidayOverrides: { added: ['2026-06-15'], removed: [] },
      }),
    )
    expect(screen.getByRole('button', { name: 'Retirer le 15 juin' })).toBeInTheDocument()
  })

  it('crée, modifie et supprime des vacances scolaires', async () => {
    const user = await renderPage()
    const sec = within(section('Vacances scolaires'))
    expect(await sec.findByText('Noël')).toBeInTheDocument()

    await user.type(sec.getByLabelText('Nom des vacances'), 'Carnaval')
    await user.type(sec.getByLabelText('Début'), '2027-02-08')
    await user.type(sec.getByLabelText('Fin'), '2027-02-14')
    await user.click(sec.getByRole('button', { name: 'Ajouter les vacances' }))
    await waitFor(() =>
      expect(leaveApi.createSchoolHoliday).toHaveBeenCalledWith({
        label: 'Carnaval', startDate: '2027-02-08', endDate: '2027-02-14',
      }),
    )

    await user.click(sec.getByRole('button', { name: 'Modifier Noël' }))
    const label = sec.getByLabelText('Nom des vacances')
    await user.clear(label)
    await user.type(label, 'Noël 2026')
    await user.click(sec.getByRole('button', { name: 'Enregistrer les vacances' }))
    await waitFor(() =>
      expect(leaveApi.updateSchoolHoliday).toHaveBeenCalledWith('h1', {
        label: 'Noël 2026', startDate: '2026-12-21', endDate: '2027-01-03',
      }),
    )

    await user.click(sec.getByRole('button', { name: 'Supprimer Noël' }))
    await waitFor(() => expect(leaveApi.deleteSchoolHoliday).toHaveBeenCalledWith('h1'))
  })

  it('refuse des vacances dont la fin précède le début', async () => {
    const user = await renderPage()
    const sec = within(section('Vacances scolaires'))
    await user.type(sec.getByLabelText('Nom des vacances'), 'Test')
    await user.type(sec.getByLabelText('Début'), '2027-02-14')
    await user.type(sec.getByLabelText('Fin'), '2027-02-08')
    expect(sec.getByText('La fin doit suivre le début')).toBeInTheDocument()
    expect(sec.getByRole('button', { name: 'Ajouter les vacances' })).toBeDisabled()
  })

  it('enregistre les seuils de couleur', async () => {
    const user = await renderPage()
    const field = screen.getByLabelText('Écart en points de % · orange')
    await user.clear(field)
    await user.type(field, '2,5')
    await user.click(within(section('Seuils de couleur')).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() =>
      expect(settingsApi.saveSettings).toHaveBeenCalledWith({
        thresholds: { ...DEFAULT_SETTINGS.thresholds, pct_orange: 2.5 },
      }),
    )
  })

  it('signale un échec d’enregistrement', async () => {
    settingsApi.saveSettings.mockRejectedValue(new Error('boom'))
    const user = await renderPage()
    const field = screen.getByLabelText('X · X-shift')
    await user.clear(field)
    await user.type(field, '8')
    await user.click(within(section('Durées des shifts')).getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible d’enregistrer')
  })
})

describe('SettingsPage (néerlandais)', () => {
  it('toont instellingen, coëfficiënten en feestdagen in het Nederlands', async () => {
    localStorage.setItem('langue', 'nl')
    const user = userEvent.setup({ advanceTimers: () => undefined })
    render(<I18nProvider><SettingsPage /></I18nProvider>)
    await screen.findByRole('heading', { name: 'Duur van de shifts' })
    expect(screen.getByRole('heading', { name: 'Instellingen' })).toBeTruthy()
    expect(screen.getByLabelText('D1 · Dagshift 1')).toBeTruthy()
    expect(screen.getByLabelText('X · X-shift')).toBeTruthy()
    const field = screen.getByLabelText('Maandag (dag)')
    await user.clear(field)
    await user.type(field, '9')
    expect(within(section('Zwaarte-coëfficiënten')).getByText('Tussen 0,5 en 5')).toBeInTheDocument()
    expect(within(section('Feestdagen')).getByText('· Nieuwjaar')).toBeInTheDocument()
    expect(within(section('Schoolvakanties')).getByText(/21 december 2026 → 3 januari 2027/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Kleurdrempels' })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\b(Médecin|Médecins|Chargement|Retirer|Statistiques|Alertes?|Journal|Réglages|Enregistrer|Annuler|Fermer|Supprimer|Modifier|Groupe|Poste|Gestion)\b/)
    localStorage.removeItem('langue')
  })
})
