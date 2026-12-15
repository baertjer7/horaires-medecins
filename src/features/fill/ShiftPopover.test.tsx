import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Candidate } from '../../domain/suggest'
import type { Doctor } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import ShiftPopover from './ShiftPopover'

const doc = (id: string, shortName: string, isExternal = false, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: shortName, shortName, color: '1', role: 'utilisateur', isExternal, isOccasional: false, fixedDays: false,
  startDate: '2020-01-01', endDate: null, ...over,
})

const cand = (doctorId: string, over: Partial<Candidate> = {}): Candidate => ({
  doctorId, indicator: 'pctWeekend', before: 30.6, after: 33, target: 34.6, holidayAverage: null,
  onLeave: false, hasDesiderata: false, lastMinuteDesiderata: false, alreadyThatDay: false, lastYearSameHoliday: false, holidaysThisYear: 0,
  ...over,
})

const docs = [doc('a', 'Alice'), doc('b', 'Bernard'), doc('c', 'Carole'), doc('d', 'Denis'), doc('z', 'Zoé'), doc('e', 'Étienne')]
const externals = [doc('x', 'Dupont', true)]
const outOfPeriod = [doc('o', 'Olivier', false, { startDate: '2027-06-01' })]
const byId = new Map([...docs, ...externals, ...outOfPeriod].map((d) => [d.id, d]))
// Ordre de classement : Carole, Bernard, Alice (suggestions), puis Zoé, Denis, Étienne.
const candidates = ['c', 'b', 'a', 'z', 'd', 'e'].map((id) => cand(id))

let anchor: HTMLButtonElement
const rect = { left: 0, top: 0, width: 0, height: 0 }
const onChoose = vi.fn()
const onClose = vi.fn()

function renderPopover(over: Partial<Parameters<typeof ShiftPopover>[0]> = {}) {
  return render(
    <I18nProvider>
      <ShiftPopover
        anchor={anchor}
        date="2027-01-09"
        post="J2"
        currentDoctorId={null}
        candidates={candidates}
        externals={externals}
        outOfPeriod={outOfPeriod}
        doctorsById={byId}
        onChoose={onChoose}
        onClose={onClose}
        {...over}
      />
    </I18nProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  anchor = document.createElement('button')
  Object.assign(rect, { left: 0, top: 0, width: 0, height: 0 })
  anchor.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON() {} })
  document.body.appendChild(anchor)
  onChoose.mockReset()
  onClose.mockReset()
})
afterEach(() => anchor.remove())

describe('ShiftPopover', () => {
  it('rôle dialog étiqueté par le titre, rendu dans le body', () => {
    const { container } = renderPopover()
    const dialog = screen.getByRole('dialog', { name: 'samedi 9 janvier — Shift 2 jour' })
    expect(container).not.toContainElement(dialog)
    expect(document.body).toContainElement(dialog)
  })

  it('ordre : titre, Laisser vide, tous les médecins par ordre alphabétique (sans suggestion ni raison), extérieurs', () => {
    renderPopover()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading').textContent).toBe('samedi 9 janvier — Shift 2 jour')
    const names = (el: HTMLElement) => within(el).getAllByRole('button').map((b) => b.textContent)
    expect(within(dialog).queryByRole('group', { name: 'Suggestions' })).toBeNull()
    expect(within(dialog).queryByRole('group', { name: /Même médecin/ })).toBeNull()
    const doctors = within(dialog).getByRole('group', { name: 'Médecins' })
    expect(names(doctors)).toEqual(['Alice', 'Bernard', 'Carole', 'Denis', 'Étienne', 'Olivier · pas encore arrivé', 'Zoé'])
    expect(names(within(dialog).getByRole('group', { name: 'Hors statistiques' }))).toEqual(['Dupont'])
    expect(within(dialog).queryByText(/sous la cible/)).toBeNull()
  })

  it('nuit N2 : le médecin du J2 en tête (24 h), puis les autres par ordre alphabétique', () => {
    renderPopover({ post: 'N2', dayPartnerId: 'z' })
    const dialog = screen.getByRole('dialog')
    const names = (el: HTMLElement) => within(el).getAllByRole('button').map((b) => b.textContent)
    expect(names(within(dialog).getByRole('group', { name: 'Même médecin que le J2 (24 h)' }))).toEqual(['Zoé'])
    expect(names(within(dialog).getByRole('group', { name: 'Autres médecins' }))).toEqual([
      'Alice', 'Bernard', 'Carole', 'Denis', 'Étienne', 'Olivier · pas encore arrivé',
    ])
    const all = within(dialog).getAllByRole('button').map((b) => b.textContent)
    expect(all.slice(0, 2)).toEqual(['Laisser vide', 'Zoé'])
  })

  it('nuit : un médecin hors statistiques titulaire du jour passe en tête (24 h), sans doublon', () => {
    renderPopover({ post: 'N1', dayPartnerId: 'x' })
    const dialog = screen.getByRole('dialog')
    const names = (el: HTMLElement) => within(el).getAllByRole('button').map((b) => b.textContent)
    expect(names(within(dialog).getByRole('group', { name: 'Même médecin que le J1 (24 h)' }))).toEqual(['Dupont'])
    expect(within(dialog).queryByRole('group', { name: 'Hors statistiques' })).toBeNull()
    const all = within(dialog).getAllByRole('button').map((b) => b.textContent)
    expect(all.slice(0, 2)).toEqual(['Laisser vide', 'Dupont'])
  })

  describe('case de long week-end', () => {
    const free = new Map([['a', 2], ['b', 0], ['c', 1], ['d', 3], ['z', 1], ['e', 2]])
    const names = (el: HTMLElement) => within(el).getAllByRole('button').map((b) => b.textContent)

    it('« Hors statistiques » passe en tête et chaque médecin du staff porte « N libres »', () => {
      renderPopover({ date: '2027-03-27', longWeekend: { free } })
      const dialog = screen.getByRole('dialog')
      const groups = within(dialog).getAllByRole('group').map((g) => g.getAttribute('aria-label'))
      expect(groups).toEqual(['Hors statistiques', 'Médecins'])
      expect(names(within(dialog).getByRole('group', { name: 'Hors statistiques' }))).toEqual(['Dupont'])
      expect(names(within(dialog).getByRole('group', { name: 'Médecins' }))).toEqual([
        'Alice · 🏖 2 libres', 'Bernard · 🏖 0 libre', 'Carole · 🏖 1 libre', 'Denis · 🏖 3 libres', 'Étienne · 🏖 2 libres',
        'Olivier · pas encore arrivé', 'Zoé · 🏖 1 libre',
      ])
    })

    it('l’exception 24 h reste tout en haut, avant « Hors statistiques »', () => {
      renderPopover({ date: '2027-03-27', post: 'N2', dayPartnerId: 'z', longWeekend: { free } })
      const dialog = screen.getByRole('dialog')
      const groups = within(dialog).getAllByRole('group').map((g) => g.getAttribute('aria-label'))
      expect(groups).toEqual(['Même médecin que le J2 (24 h)', 'Hors statistiques', 'Autres médecins'])
      expect(names(within(dialog).getByRole('group', { name: 'Même médecin que le J2 (24 h)' }))).toEqual(['Zoé · 🏖 1 libre'])
    })

    describe('médecins déjà présents dans le même long week-end', () => {
      const worked = new Set(['z', 'a', 'o'])

      it('groupe dédié après « Hors statistiques », avant les autres : étiquette « 🏖 déjà ce long week-end », ordre alphabétique', () => {
        renderPopover({ date: '2027-03-27', longWeekend: { free, worked } })
        const dialog = screen.getByRole('dialog')
        const groups = within(dialog).getAllByRole('group').map((g) => g.getAttribute('aria-label'))
        expect(groups).toEqual(['Hors statistiques', 'Déjà ce long week-end', 'Médecins'])
        expect(names(within(dialog).getByRole('group', { name: 'Déjà ce long week-end' }))).toEqual([
          'Alice · 🏖 déjà ce long week-end', 'Olivier · pas encore arrivé · 🏖 déjà ce long week-end', 'Zoé · 🏖 déjà ce long week-end',
        ])
        expect(names(within(dialog).getByRole('group', { name: 'Médecins' }))).toEqual([
          'Bernard · 🏖 0 libre', 'Carole · 🏖 1 libre', 'Denis · 🏖 3 libres', 'Étienne · 🏖 2 libres',
        ])
      })

      it('l’exception 24 h reste tout en haut, même pour un médecin déjà présent dans le bloc', () => {
        renderPopover({ date: '2027-03-27', post: 'N2', dayPartnerId: 'z', longWeekend: { free, worked } })
        const dialog = screen.getByRole('dialog')
        const groups = within(dialog).getAllByRole('group').map((g) => g.getAttribute('aria-label'))
        expect(groups).toEqual(['Même médecin que le J2 (24 h)', 'Hors statistiques', 'Déjà ce long week-end', 'Autres médecins'])
        expect(names(within(dialog).getByRole('group', { name: 'Même médecin que le J2 (24 h)' }))).toHaveLength(1)
        expect(names(within(dialog).getByRole('group', { name: 'Déjà ce long week-end' }))).toEqual([
          'Alice · 🏖 déjà ce long week-end', 'Olivier · pas encore arrivé · 🏖 déjà ce long week-end',
        ])
      })

      it('personne de présent dans le bloc : pas de groupe vide', () => {
        renderPopover({ date: '2027-03-27', longWeekend: { free, worked: new Set() } })
        expect(screen.queryByRole('group', { name: 'Déjà ce long week-end' })).toBeNull()
      })

      it('en néerlandais', () => {
        localStorage.setItem('langue', 'nl')
        renderPopover({ date: '2027-03-27', longWeekend: { free, worked } })
        expect(screen.getByRole('group', { name: 'Al dit lange weekend' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^Alice · .*al dit lange weekend/ })).toBeInTheDocument()
      })
    })

    it('case ordinaire : ordre habituel, pas d’étiquette', () => {
      renderPopover()
      const groups = within(screen.getByRole('dialog')).getAllByRole('group').map((g) => g.getAttribute('aria-label'))
      expect(groups).toEqual(['Médecins', 'Hors statistiques'])
      expect(screen.queryByText(/libre/)).toBeNull()
    })

    it('en néerlandais', () => {
      localStorage.setItem('langue', 'nl')
      renderPopover({ date: '2027-03-27', longWeekend: { free } })
      expect(screen.getByRole('button', { name: /Alice · .*2 vrij/ })).toBeInTheDocument()
    })
  })

  it('jour : pas de médecin en tête, même si un partenaire est donné', () => {
    renderPopover({ post: 'J1', dayPartnerId: 'z' })
    expect(screen.queryByRole('group', { name: /Même médecin/ })).toBeNull()
  })

  it('étiquettes congé / desiderata / déjà ce jour conservées', () => {
    const list = [cand('c', { onLeave: true, hasDesiderata: true, alreadyThatDay: true }), ...candidates.slice(1)]
    renderPopover({ candidates: list })
    expect(screen.getByRole('button', { name: /^Carole · congé · desiderata · déjà ce jour/ })).toBeInTheDocument()
  })

  it('desiderata (campagne ou dernière minute) : le médecin garde sa place alphabétique mais est estompé, étiquette conservée', () => {
    const list = [
      cand('c', { hasDesiderata: true }), cand('b', { lastMinuteDesiderata: true }), cand('a', { onLeave: true }),
      ...candidates.slice(3),
    ]
    renderPopover({ candidates: list })
    const doctors = within(screen.getByRole('group', { name: 'Médecins' }))
    const buttons = doctors.getAllByRole('button')
    expect(buttons.map((b) => b.textContent?.split(' · ')[0])).toEqual([
      'Alice', 'Bernard', 'Carole', 'Denis', 'Étienne', 'Olivier', 'Zoé',
    ])
    const dimmed = (name: RegExp) => doctors.getByRole('button', { name }).getAttribute('data-dimmed')
    expect(dimmed(/^Carole/)).toBe('true')
    expect(dimmed(/^Bernard/)).toBe('true')
    expect(dimmed(/^Alice/)).toBeNull() // un congé seul n'estompe pas
    expect(dimmed(/^Denis/)).toBeNull()
    expect(doctors.getByRole('button', { name: /^Carole · desiderata/ })).toBeEnabled()
    expect(doctors.getByRole('button', { name: /^Bernard · desiderata · dernière minute/ })).toBeEnabled()
  })

  it('desiderata de dernière minute : étiquette ambre « desiderata · dernière minute »', () => {
    const list = [cand('c', { lastMinuteDesiderata: true }), ...candidates.slice(1)]
    renderPopover({ candidates: list })
    const button = screen.getByRole('button', { name: /^Carole · desiderata · dernière minute/ })
    const tag = within(button).getByText('desiderata · dernière minute')
    expect(tag.className).toContain('--color-late')
    expect(tag.className).toContain('--color-late-ink')
  })

  it('desiderata de campagne : étiquette sans la couleur de dernière minute', () => {
    const list = [cand('c', { hasDesiderata: true }), ...candidates.slice(1)]
    renderPopover({ candidates: list })
    const button = screen.getByRole('button', { name: /^Carole · desiderata/ })
    expect(button.innerHTML).not.toContain('--color-late')
    expect(button).not.toHaveTextContent('dernière minute')
  })

  it('le titulaire actuel porte aria-current', () => {
    renderPopover({ currentDoctorId: 'b' })
    expect(screen.getByRole('button', { name: /^Bernard/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: /^Carole/ })).not.toHaveAttribute('aria-current')
  })

  it('clic sur un médecin : onChoose(id) ; Laisser vide : onChoose(null)', async () => {
    renderPopover()
    await userEvent.click(screen.getByRole('button', { name: /^Denis/ }))
    expect(onChoose).toHaveBeenLastCalledWith('d')
    await userEvent.click(screen.getByRole('button', { name: 'Laisser vide' }))
    expect(onChoose).toHaveBeenLastCalledWith(null)
  })

  it('Échap appelle onClose', async () => {
    renderPopover()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('un clic hors de la bulle appelle onClose, pas un clic dedans', async () => {
    renderPopover()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('heading'))
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(document.body)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('le défilement de la page ferme la bulle si la case a bougé, pas celui de la liste ni la barre d’URL iOS', () => {
    renderPopover()
    screen.getByRole('dialog').dispatchEvent(new Event('scroll'))
    expect(onClose).not.toHaveBeenCalled()
    // La case n'a pas bougé (barre d'URL qui se replie) : on garde la bulle.
    document.dispatchEvent(new Event('scroll'))
    expect(onClose).not.toHaveBeenCalled()
    rect.top += 40
    document.dispatchEvent(new Event('scroll'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Échap ne remonte pas aux autres gestionnaires', async () => {
    const outer = vi.fn()
    window.addEventListener('keydown', outer)
    renderPopover()
    await userEvent.keyboard('{Escape}')
    window.removeEventListener('keydown', outer)
    expect(outer).not.toHaveBeenCalled()
  })

  it('le focus revient à la case après un choix, Échap, un clic ailleurs ou la fermeture', async () => {
    const { unmount } = renderPopover()
    await userEvent.click(screen.getByRole('button', { name: /^Denis/ }))
    expect(anchor).toHaveFocus()
    ;(screen.getByRole('button', { name: 'Laisser vide' })).focus()
    await userEvent.keyboard('{Escape}')
    expect(anchor).toHaveFocus()
    ;(screen.getByRole('button', { name: 'Laisser vide' })).focus()
    await userEvent.click(document.body)
    expect(anchor).toHaveFocus()
    ;(screen.getByRole('button', { name: 'Laisser vide' })).focus()
    unmount()
    expect(anchor).toHaveFocus()
  })

  describe('placement et hauteur', () => {
    const docEl = document.documentElement
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(2000)
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(260)
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(2000)
      vi.spyOn(docEl, 'clientWidth', 'get').mockReturnValue(320)
      vi.stubGlobal('innerHeight', 640)
      Object.assign(rect, { left: 60, top: 300, width: 200, height: 30 })
    })
    afterEach(() => {
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
      docEl.style.removeProperty('--nav-height')
      docEl.style.removeProperty('--safe-bottom')
    })

    it('liste longue sur téléphone : le maxHeight final est la hauteur placée, la case reste libre', () => {
      renderPopover()
      const dialog = screen.getByRole('dialog')
      // Sous la case : 640 − (330 + 8) − 8.
      expect(dialog.style.maxHeight).toBe('294px')
      expect(dialog.style.top).toBe('338px')
    })

    it('sous lg, la barre d’onglets et la zone sûre sont retirées de l’écran utilisable', () => {
      docEl.style.setProperty('--nav-height', '56px')
      docEl.style.setProperty('--safe-bottom', '10px')
      renderPopover()
      const dialog = screen.getByRole('dialog')
      // Écran utilisable : 640 − 66 = 574 → sous la case il reste 228, au-dessus 284.
      expect(dialog.style.maxHeight).toBe('284px')
      expect(dialog.style.top).toBe('8px')
    })

    it('à partir de lg, la barre latérale n’enlève rien en bas', () => {
      vi.spyOn(docEl, 'clientWidth', 'get').mockReturnValue(1280)
      docEl.style.setProperty('--nav-height', '56px')
      Object.assign(rect, { left: 100, top: 100 })
      renderPopover()
      expect(screen.getByRole('dialog').style.maxHeight).toBe('624px')
    })
  })

  it('flèches haut/bas déplacent le focus, Entrée choisit', async () => {
    renderPopover()
    expect(screen.getByRole('button', { name: 'Laisser vide' })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: /^Alice/ })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}')
    expect(screen.getByRole('button', { name: /^Bernard/ })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(onChoose).toHaveBeenCalledWith('b')
  })

  it('le focus de départ est sur le titulaire actuel', () => {
    renderPopover({ currentDoctorId: 'd' })
    expect(screen.getByRole('button', { name: /^Denis/ })).toHaveFocus()
  })

  it('chargement : pas de médecins mais « Laisser vide » disponible', () => {
    renderPopover({ candidates: null })
    expect(screen.getByText('Chargement…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Laisser vide' })).toBeInTheDocument()
  })

  it('en néerlandais, les titres de groupe sont traduits', () => {
    localStorage.setItem('langue', 'nl')
    renderPopover()
    expect(screen.getByRole('dialog', { name: 'zaterdag 9 januari — Dagshift 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Leeg laten' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Artsen' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Buiten de statistieken' })).toBeInTheDocument()
  })

  it('en néerlandais, la tête de nuit est traduite', () => {
    localStorage.setItem('langue', 'nl')
    renderPopover({ post: 'N1', dayPartnerId: 'a' })
    expect(screen.getByRole('group', { name: /^Zelfde arts als .*1 \(24 u\)$/ })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Andere artsen' })).toBeInTheDocument()
  })
})
