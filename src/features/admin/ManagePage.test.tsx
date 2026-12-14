import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import ManagePage from './ManagePage'

const alerts = vi.hoisted(() => ({ loadActiveAlerts: vi.fn(), ALERTS_CHANGED_EVENT: 'alerts-changed' }))
vi.mock('../../lib/activeAlerts', () => alerts)

describe('ManagePage', () => {
  it('liste les six entrées et la pastille des alertes', async () => {
    alerts.loadActiveAlerts.mockResolvedValue([{}, {}, {}])
    render(<MemoryRouter><ManagePage /></MemoryRouter>)
    for (const label of ['Statistiques', 'Congés et campagnes', 'Alertes', 'Médecins', 'Réglages', 'Journal et export']) {
      expect(screen.getByRole('link', { name: new RegExp(`^${label}`) })).toBeTruthy()
    }
    expect((await screen.findByLabelText('3 à traiter')).textContent).toBe('3')
  })
})

describe('ManagePage (néerlandais)', () => {
  it('toont Beheer en de zes ingangen met de badge van de meldingen', async () => {
    localStorage.setItem('langue', 'nl')
    alerts.loadActiveAlerts.mockResolvedValue([{}, {}, {}])
    render(<I18nProvider><MemoryRouter><ManagePage /></MemoryRouter></I18nProvider>)
    expect(screen.getByRole('heading', { name: 'Beheer' })).toBeTruthy()
    for (const label of ['Statistieken', 'Verlof en aanvraagrondes', 'Meldingen', 'Artsen', 'Instellingen', 'Logboek en export']) {
      expect(screen.getByRole('link', { name: new RegExp(`^${label}`) })).toBeTruthy()
    }
    expect((await screen.findByLabelText('3 te behandelen')).textContent).toBe('3')
    localStorage.removeItem('langue')
  })
})
