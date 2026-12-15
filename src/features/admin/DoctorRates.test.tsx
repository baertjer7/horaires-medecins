import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider, LocalizedError } from '../../i18n'
import DoctorRates from './DoctorRates'

const api = vi.hoisted(() => ({ listRates: vi.fn(), addRate: vi.fn(), deleteRate: vi.fn() }))
vi.mock('../../lib/api/rates', () => api)

const rates = [
  { id: 'r2', doctorId: 'd1', rate: 95.5, validFrom: '2027-03-01' },
  { id: 'r1', doctorId: 'd1', rate: 90, validFrom: '2026-12-01' },
]

function renderRates(lang?: 'nl') {
  if (lang) localStorage.setItem('langue', lang)
  return render(
    <I18nProvider>
      <DoctorRates doctorId="d1" today="2027-01-15" />
    </I18nProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  api.listRates.mockResolvedValue(rates)
  api.addRate.mockResolvedValue(undefined)
  api.deleteRate.mockResolvedValue(undefined)
})

describe('DoctorRates', () => {
  it('liste l’historique du plus récent au plus ancien, « depuis le » puis « du … au … »', async () => {
    renderRates()
    const section = await screen.findByRole('region', { name: 'Tarif horaire' })
    const items = await within(section).findAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('95,50 €/h')
    expect(items[0]).toHaveTextContent('depuis le 01/03/2027')
    expect(items[1]).toHaveTextContent('90 €/h')
    expect(items[1]).toHaveTextContent('du 01/12/2026 au 28/02/2027')
    expect(api.listRates).toHaveBeenCalledWith('d1')
  })

  it('sans tarif : message vide', async () => {
    api.listRates.mockResolvedValue([])
    renderRates()
    expect(await screen.findByText('Aucun tarif enregistré.')).toBeInTheDocument()
  })

  it('ajoute un tarif (virgule décimale acceptée) puis recharge', async () => {
    renderRates()
    await screen.findAllByRole('listitem')
    await userEvent.type(screen.getByLabelText('Montant (€/h)'), '92,5')
    const date = screen.getByLabelText('À partir du')
    expect(date).toHaveValue('2027-01-15')
    await userEvent.clear(date)
    await userEvent.type(date, '2027-06-01')
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter ce tarif' }))
    await waitFor(() => expect(api.addRate).toHaveBeenCalledWith('d1', 92.5, '2027-06-01'))
    await waitFor(() => expect(api.listRates).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('Montant (€/h)')).toHaveValue('')
  })

  it('refuse un montant nul ou illisible, sans appeler la base', async () => {
    renderRates()
    await screen.findAllByRole('listitem')
    await userEvent.type(screen.getByLabelText('Montant (€/h)'), '0')
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter ce tarif' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Indiquez un montant supérieur à 0 et une date.')
    expect(api.addRate).not.toHaveBeenCalled()
  })

  it('affiche l’erreur de doublon de date', async () => {
    api.addRate.mockRejectedValue(new LocalizedError('rates.error.duplicate'))
    renderRates()
    await screen.findAllByRole('listitem')
    await userEvent.type(screen.getByLabelText('Montant (€/h)'), '100')
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter ce tarif' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Un tarif commence déjà à cette date pour ce médecin.')
  })

  it('supprime une ligne par erreur', async () => {
    renderRates()
    const items = await screen.findAllByRole('listitem')
    await userEvent.click(within(items[1]).getByRole('button', { name: /Supprimer/ }))
    await waitFor(() => expect(api.deleteRate).toHaveBeenCalledWith('r1'))
    await waitFor(() => expect(api.listRates).toHaveBeenCalledTimes(2))
  })

  it('erreur de chargement', async () => {
    api.listRates.mockRejectedValue(new Error('x'))
    renderRates()
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger les tarifs. Réessayez.')
  })

  it('en néerlandais', async () => {
    renderRates('nl')
    const section = await screen.findByRole('region', { name: 'Uurtarief' })
    const items = await within(section).findAllByRole('listitem')
    expect(items[0]).toHaveTextContent('95,50 €/u')
    expect(items[0]).toHaveTextContent('sinds 01/03/2027')
    expect(items[1]).toHaveTextContent('van 01/12/2026 tot 28/02/2027')
    expect(screen.getByLabelText('Bedrag (€/u)')).toBeInTheDocument()
  })
})
