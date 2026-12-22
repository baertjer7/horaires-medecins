import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminDoctor } from '../../lib/api/doctors'
import { I18nProvider, LocalizedError } from '../../i18n'
import DoctorsPage from './DoctorsPage'

const api = vi.hoisted(() => ({
  listDoctorsForAdmin: vi.fn(),
  createDoctor: vi.fn(),
  createExternal: vi.fn(),
  deleteDoctor: vi.fn(),
  removeLogin: vi.fn(),
  resetPassword: vi.fn(),
  updateDoctor: vi.fn(),
  markDeparted: vi.fn(),
}))
vi.mock('../../lib/api/doctors', () => api)
const ratesApi = vi.hoisted(() => ({ listRates: vi.fn(), addRate: vi.fn(), deleteRate: vi.fn() }))
vi.mock('../../lib/api/rates', () => ratesApi)
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ doctor: { id: 'd0' }, isAdmin: true }) }))
vi.mock('../../domain/doctors', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../domain/doctors')>()),
  generateTempPassword: () => 'Xk7pQm3rTw9z',
}))

function doctor(over: Partial<AdminDoctor>): AdminDoctor {
  return {
    id: 'd1',
    displayName: 'Jeanne Martin',
    shortName: 'Martin',
    color: '1',
    role: 'utilisateur',
    isExternal: false, isOccasional: false,
    fixedDays: false,
    startDate: '2024-01-01',
    endDate: null,
    email: 'jeanne@example.be',
    hasLogin: true,
    ...over,
  }
}

const doctors = [
  doctor({ id: 'd0', displayName: 'Moi Admin', shortName: 'Admin', color: '4', role: 'admin1', email: 'moi@example.be' }),
  doctor({}),
  doctor({ id: 'd2', displayName: 'Paul Durand', shortName: 'Durand', color: '2', isExternal: true, email: null, hasLogin: false }),
  doctor({ id: 'd4', displayName: 'Luc Occasionnel', shortName: 'Occ', color: '5', isOccasional: true, email: 'luc@exemple.test' }),
  doctor({ id: 'd3', displayName: 'Anne Leroy', shortName: 'Leroy', color: '3', endDate: '2020-06-30', hasLogin: false }),
]

function renderPage() {
  return render(
    <MemoryRouter>
      <DoctorsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  api.listDoctorsForAdmin.mockResolvedValue(doctors)
  api.createDoctor.mockResolvedValue('d9')
  api.removeLogin.mockResolvedValue(undefined)
  api.resetPassword.mockResolvedValue(undefined)
  api.createExternal.mockResolvedValue('d8')
  api.markDeparted.mockResolvedValue(undefined)
  api.deleteDoctor.mockResolvedValue(undefined)
  ratesApi.listRates.mockResolvedValue([])
})

async function openDoctor(name: string) {
  await userEvent.click(await screen.findByText(name))
  return screen.getByText(name).closest('li')!
}

describe('DoctorsPage', () => {
  it('fiche : section « Tarif horaire » pour un médecin avec login comme pour un extérieur', async () => {
    ratesApi.listRates.mockImplementation(async (id: string) =>
      id === 'd2' ? [{ id: 'r1', doctorId: 'd2', rate: 80, validFrom: '2027-01-01' }] : [],
    )
    renderPage()
    const row = await openDoctor('Jeanne Martin')
    expect(within(row).getByRole('region', { name: 'Tarif horaire' })).toBeInTheDocument()
    expect(ratesApi.listRates).toHaveBeenCalledWith('d1')
    const ext = await openDoctor('Paul Durand')
    expect(await within(ext).findByText('80 €/h', { exact: false })).toBeInTheDocument()
  })

  it('liste actifs, extérieurs et partis', async () => {
    renderPage()
    const actifs = await screen.findByRole('region', { name: 'Actifs' })
    expect(within(actifs).getByText('Jeanne Martin')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Extérieurs' })).getByText('Paul Durand')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Partis' })).getByText('Anne Leroy')).toBeInTheDocument()
  })

  it('classe les médecins occasionnels (avec login) dans « Occasionnels » et affiche leur catégorie', async () => {
    renderPage()
    const occ = await screen.findByRole('region', { name: 'Occasionnels' })
    expect(within(occ).getByText('Luc Occasionnel')).toBeInTheDocument()
    expect(within(occ).getByText(/Occ · utilisateur · occasionnel · luc@exemple.test/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Extérieurs' })).getByText(/Durand · extérieur/)).toBeInTheDocument()
  })

  it('fiche : une seule case « Médecin occasionnel », avec « Hors statistiques » quand elle est cochée', async () => {
    api.updateDoctor.mockResolvedValue(undefined)
    renderPage()
    const row = await openDoctor('Jeanne Martin')
    expect(within(row).queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(within(row).queryByText(/Médecin autorisé|Médecin classique|Catégorie/)).not.toBeInTheDocument()
    const box = within(row).getByRole('checkbox', { name: 'Médecin occasionnel' })
    expect(box).not.toBeChecked()
    expect(within(row).queryByText('Hors statistiques')).not.toBeInTheDocument()
    await userEvent.click(box)
    expect(within(row).getByText('Hors statistiques')).toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(api.updateDoctor).toHaveBeenCalledWith('d1', expect.objectContaining({ isOccasional: true })))
    expect(api.updateDoctor.mock.calls[0][1]).not.toHaveProperty('isExternal')
    expect(await within(row).findByRole('status')).toHaveTextContent('Enregistré')
  })

  it('fiche : gardes par mois, avec les jours de congé qui en découlent ; pas pour un occasionnel', async () => {
    api.updateDoctor.mockResolvedValue(undefined)
    renderPage()
    const row = await openDoctor('Jeanne Martin')
    const input = within(row).getByRole('spinbutton', { name: /Gardes par mois \(temps plein : 14\)/ })
    await userEvent.type(input, '10')
    expect(within(row).getByText('30 jours de congé par an')).toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(api.updateDoctor).toHaveBeenCalledWith('d1', expect.objectContaining({ monthlyShifts: 10 })))
    await userEvent.click(within(row).getByRole('checkbox', { name: 'Médecin occasionnel' }))
    expect(within(row).queryByRole('spinbutton', { name: /Gardes par mois/ })).toBeNull()
  })

  it('fiche d’un médecin occasionnel : case cochée, rôle et actions de login conservés ; décocher le remet classique', async () => {
    api.updateDoctor.mockResolvedValue(undefined)
    renderPage()
    const row = await openDoctor('Luc Occasionnel')
    const box = within(row).getByRole('checkbox', { name: 'Médecin occasionnel' })
    expect(box).toBeChecked()
    expect(within(row).getByLabelText('Rôle')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Supprimer le login' })).toBeInTheDocument()
    await userEvent.click(box)
    await userEvent.click(within(row).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(api.updateDoctor).toHaveBeenCalledWith('d4', expect.objectContaining({ isOccasional: false })))
  })

  it('un parti est en rouge avec son dernier mois', async () => {
    renderPage()
    const partis = await screen.findByRole('region', { name: 'Partis' })
    expect(within(partis).getByText('Anne Leroy')).toHaveClass('text-[var(--color-danger)]')
    expect(within(partis).getByText(/Parti · dernier mois : juin 2020/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Actifs' })).getByText('Jeanne Martin')).not.toHaveClass('text-[var(--color-danger)]')
  })

  it('affiche le mot de passe provisoire après création', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Nouveau médecin' }))
    await userEvent.type(screen.getByLabelText('Prénom'), 'Luc')
    await userEvent.type(screen.getByLabelText('Nom'), 'Bernard')
    expect(screen.getByLabelText('Nom dans la grille')).toHaveValue('Bernard')
    await userEvent.type(screen.getByLabelText('E-mail'), 'luc@example.be')
    await userEvent.click(screen.getByRole('button', { name: 'Créer' }))
    await waitFor(() => expect(api.createDoctor).toHaveBeenCalled())
    expect(api.createDoctor.mock.calls[0][0]).toMatchObject({
      displayName: 'Luc Bernard',
      shortName: 'Bernard',
      email: 'luc@example.be',
      role: 'utilisateur',
      color: '3', // 1, 2 et 4 pris par des actifs ; 3 libéré par un parti
      tempPassword: 'Xk7pQm3rTw9z',
    })
    expect(await screen.findByText('Xk7pQm3rTw9z')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copier' })).toBeInTheDocument()
  })

  it('refuse un nom de grille déjà utilisé', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Nouveau médecin' }))
    await userEvent.type(screen.getByLabelText('Prénom'), 'Marc')
    await userEvent.type(screen.getByLabelText('Nom'), 'Martin')
    await userEvent.type(screen.getByLabelText('E-mail'), 'marc@example.be')
    await userEvent.click(screen.getByRole('button', { name: 'Créer' }))
    expect(await screen.findByText('Ce nom est déjà utilisé, ajoutez une initiale')).toBeInTheDocument()
    expect(api.createDoctor).not.toHaveBeenCalled()
  })

  it('« Supprimer le login » demande une confirmation et transmet la date choisie', async () => {
    renderPage()
    const actifs = await screen.findByRole('region', { name: 'Actifs' })
    await userEvent.click(within(actifs).getByText('Jeanne Martin'))
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer le login' }))
    expect(api.removeLogin).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    const date = within(dialog).getByLabelText('Date de départ')
    await userEvent.clear(date)
    await userEvent.type(date, '2027-03-31')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer la suppression' }))
    await waitFor(() => expect(api.removeLogin).toHaveBeenCalledWith('d1', '2027-03-31'))
  })

  it('création d’un extérieur : pas de login ni de mot de passe', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Nouveau médecin' }))
    await userEvent.click(screen.getByLabelText('Médecin extérieur (sans login)'))
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Prénom'), 'Eva')
    await userEvent.type(screen.getByLabelText('Nom'), 'Peeters')
    await userEvent.click(screen.getByRole('button', { name: 'Créer' }))
    await waitFor(() => expect(api.createExternal).toHaveBeenCalled())
    expect(api.createExternal.mock.calls[0][0]).toMatchObject({
      displayName: 'Eva Peeters',
      shortName: 'Peeters',
      color: '3',
    })
    expect(api.createDoctor).not.toHaveBeenCalled()
    await waitFor(() => expect(api.listDoctorsForAdmin).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('button', { name: 'Copier' })).not.toBeInTheDocument()
  })

  it('le mot de passe réinitialisé s’affiche dans la fiche du médecin', async () => {
    renderPage()
    const row = await openDoctor('Jeanne Martin')
    await userEvent.click(within(row).getByRole('button', { name: 'Réinitialiser le mot de passe' }))
    await waitFor(() => expect(api.resetPassword).toHaveBeenCalledWith('d1', 'Xk7pQm3rTw9z'))
    expect(await within(row).findByText('Xk7pQm3rTw9z')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Copier' })).toBeInTheDocument()
  })

  it('renommer : les deux noms sont envoyés et « Enregistré » confirme', async () => {
    api.updateDoctor.mockResolvedValue(undefined)
    renderPage()
    const row = await openDoctor('Jeanne Martin')
    const full = within(row).getByLabelText('Nom complet')
    await userEvent.clear(full)
    await userEvent.type(full, 'Jeanne de Leu')
    const short = within(row).getByLabelText('Nom dans la grille')
    await userEvent.clear(short)
    await userEvent.type(short, 'de Leu')
    await userEvent.click(within(row).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() =>
      expect(api.updateDoctor).toHaveBeenCalledWith('d1', expect.objectContaining({ displayName: 'Jeanne de Leu', shortName: 'de Leu' })),
    )
    expect(await within(row).findByRole('status')).toHaveTextContent('Enregistré')
  })

  it('renommer refusé : message d’erreur, pas de « Enregistré »', async () => {
    api.updateDoctor.mockRejectedValue(new LocalizedError('doctors.error.notSaved'))
    renderPage()
    const row = await openDoctor('Jeanne Martin')
    await userEvent.click(within(row).getByRole('button', { name: 'Enregistrer' }))
    expect(await within(row).findByText(/Modification non enregistrée/)).toBeInTheDocument()
    expect(within(row).queryByRole('status')).toBeNull()
  })

  it('un admin ne peut ni supprimer son propre login ni changer son propre rôle', async () => {
    renderPage()
    const row = await openDoctor('Moi Admin')
    expect(within(row).getByRole('button', { name: 'Supprimer le login' })).toBeDisabled()
    expect(within(row).getByLabelText('Rôle')).toBeDisabled()
  })

  it('« Marquer comme parti » pour un extérieur : confirmation puis date de départ', async () => {
    renderPage()
    const row = await openDoctor('Paul Durand')
    expect(within(row).queryByRole('button', { name: 'Supprimer le login' })).not.toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: 'Marquer comme parti' }))
    expect(api.markDeparted).not.toHaveBeenCalled()
    const dialog = within(row).getByRole('alertdialog')
    const date = within(dialog).getByLabelText('Date de départ')
    await userEvent.clear(date)
    await userEvent.type(date, '2027-02-28')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer le départ' }))
    await waitFor(() => expect(api.markDeparted).toHaveBeenCalledWith('d2', '2027-02-28'))
  })

  it('« Supprimer définitivement » : confirmation, puis appel et rechargement de la liste', async () => {
    renderPage()
    const row = await openDoctor('Jeanne Martin')
    await userEvent.click(within(row).getByRole('button', { name: 'Supprimer définitivement' }))
    expect(api.deleteDoctor).not.toHaveBeenCalled()
    const dialog = within(row).getByRole('alertdialog')
    expect(within(dialog).getByText('Supprimer définitivement Jeanne Martin ? Cette action est irréversible.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer la suppression définitive' }))
    await waitFor(() => expect(api.deleteDoctor).toHaveBeenCalledWith('d1'))
    await waitFor(() => expect(api.listDoctorsForAdmin).toHaveBeenCalledTimes(2))
  })

  it('annuler la confirmation n’appelle rien ; disponible aussi pour un extérieur ou un parti', async () => {
    renderPage()
    const row = await openDoctor('Jeanne Martin')
    await userEvent.click(within(row).getByRole('button', { name: 'Supprimer définitivement' }))
    await userEvent.click(within(row).getByRole('button', { name: 'Annuler' }))
    expect(within(row).queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(api.deleteDoctor).not.toHaveBeenCalled()
    expect(within(await openDoctor('Paul Durand')).getByRole('button', { name: 'Supprimer définitivement' })).toBeInTheDocument()
    expect(within(await openDoctor('Anne Leroy')).getByRole('button', { name: 'Supprimer définitivement' })).toBeInTheDocument()
  })

  it('refus pour historique : le message s’affiche et la fiche reste', async () => {
    const message = 'Ce médecin a un historique : utilisez « Marquer comme parti » ou « Supprimer le login ».'
    api.deleteDoctor.mockRejectedValue(new LocalizedError('doctors.error.hasHistory'))
    renderPage()
    const row = await openDoctor('Jeanne Martin')
    await userEvent.click(within(row).getByRole('button', { name: 'Supprimer définitivement' }))
    await userEvent.click(within(row).getByRole('button', { name: 'Confirmer la suppression définitive' }))
    expect(await within(row).findByText(message)).toBeInTheDocument()
    expect(within(row).queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(api.listDoctorsForAdmin).toHaveBeenCalledTimes(1)
  })

  it('pas de suppression définitive sur la fiche de l’admin connecté', async () => {
    renderPage()
    const row = await openDoctor('Moi Admin')
    expect(within(row).queryByRole('button', { name: 'Supprimer définitivement' })).not.toBeInTheDocument()
  })
})

describe('DoctorsPage (néerlandais)', () => {
  it('een vertrokken arts is rood met zijn laatste maand', async () => {
    localStorage.setItem('langue', 'nl')
    render(<I18nProvider><MemoryRouter><DoctorsPage /></MemoryRouter></I18nProvider>)
    const vertrokken = await screen.findByRole('region', { name: 'Vertrokken' })
    expect(within(vertrokken).getByText('Anne Leroy')).toHaveClass('text-[var(--color-danger)]')
    expect(within(vertrokken).getByText(/Vertrokken · laatste maand: juni 2020/)).toBeInTheDocument()
    localStorage.removeItem('langue')
  })


  it('toont groepen, verwijderbevestiging en een vertaalde fout', async () => {
    localStorage.setItem('langue', 'nl')
    api.deleteDoctor.mockRejectedValue(new LocalizedError('doctors.error.hasHistory'))
    render(<I18nProvider><MemoryRouter><DoctorsPage /></MemoryRouter></I18nProvider>)
    expect(await screen.findByRole('heading', { name: 'Artsen' })).toBeTruthy()
    expect(within(await screen.findByRole('region', { name: 'Actief' })).getByText('Jeanne Martin')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Toegelaten artsen' })).getByText('Paul Durand')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Vertrokken' })).getByText('Anne Leroy')).toBeInTheDocument()
    expect(screen.getAllByText(/Gebruiker · jeanne@example.be/).length).toBeGreaterThan(0)
    const li = await openDoctor('Jeanne Martin')
    expect(within(li).getByRole('button', { name: 'Login verwijderen' })).toBeInTheDocument()
    await userEvent.click(within(li).getByRole('button', { name: 'Definitief verwijderen' }))
    expect(within(li).getByRole('alertdialog')).toHaveTextContent('Jeanne Martin definitief verwijderen? Deze actie kan niet ongedaan worden gemaakt.')
    expect(li.textContent).not.toMatch(/\b(Supprimer|Marquer|Confirmer|Annuler|Enregistrer|Rôle|Nom|Couleur|Jours fixes|Réinitialiser)\b/)
    await userEvent.click(within(li).getByRole('button', { name: 'Definitieve verwijdering bevestigen' }))
    expect(await within(li).findByRole('alert')).toHaveTextContent('Deze arts heeft een geschiedenis: gebruik "Als vertrokken markeren" of "Login verwijderen".')
    localStorage.removeItem('langue')
  })

  it('nieuwe arts: formulier in het Nederlands', async () => {
    localStorage.setItem('langue', 'nl')
    render(<I18nProvider><MemoryRouter><DoctorsPage /></MemoryRouter></I18nProvider>)
    await userEvent.click(await screen.findByRole('button', { name: 'Nieuwe arts' }))
    expect(screen.getByLabelText('Voornaam')).toBeInTheDocument()
    expect(screen.getByLabelText('Naam in de planning')).toBeInTheDocument()
    expect(screen.getByLabelText('Toegelaten arts (zonder login)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Kleur 3' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aanmaken' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\b(Médecin|Médecins|Chargement|Retirer|Statistiques|Alertes?|Journal|Réglages|Enregistrer|Annuler|Fermer|Supprimer|Modifier|Groupe|Poste|Gestion)\b/)
    localStorage.removeItem('langue')
  })
})
