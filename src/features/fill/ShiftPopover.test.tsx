import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Candidate } from '../../domain/suggest'
import type { Doctor } from '../../domain/types'
import { I18nProvider } from '../../i18n'
import ShiftPopover from './ShiftPopover'

const doc = (id: string, shortName: string, isExternal = false, over: Partial<Doctor> = {}): Doctor => ({
  id, displayName: shortName, shortName, color: '1', role: 'utilisateur', isExternal, fixedDays: false,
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

  it('ordre : titre, Laisser vide, 3 suggestions avec raison, autres par ordre alphabétique, extérieurs', () => {
    renderPopover()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading').textContent).toBe('samedi 9 janvier — Shift 2 jour')
    const names = (el: HTMLElement) => within(el).getAllByRole('button').map((b) => b.textContent)
    const suggestions = within(dialog).getByRole('group', { name: 'Suggestions' })
    expect(names(suggestions)).toEqual([
      'Carole4 % de week-ends sous la cible',
      'Bernard4 % de week-ends sous la cible',
      'Alice4 % de week-ends sous la cible',
    ])
    const others = within(dialog).getByRole('group', { name: 'Autres médecins' })
    expect(names(others)).toEqual(['Denis', 'Étienne', 'Olivier · pas encore arrivé', 'Zoé'])
    expect(names(within(dialog).getByRole('group', { name: 'Médecins extérieurs' }))).toEqual(['Dupont'])
    const all = within(dialog).getAllByRole('button').map((b) => b.textContent?.slice(0, 6))
    expect(all[0]).toBe('Laisse')
    expect(all[1]).toBe('Carole')
    expect(all[all.length - 1]).toBe('Dupont')
  })

  it('« l’an dernier » n’apparaît qu’une fois (dans la raison)', () => {
    const list = [cand('c', { indicator: 'pctHoliday', before: 0, lastYearSameHoliday: true }), ...candidates.slice(1)]
    renderPopover({ candidates: list })
    expect(screen.getAllByText(/l’an dernier/)).toHaveLength(1)
    expect(screen.getByRole('button', { name: /^Carole/ }).textContent)
      .toBe('Carole0 férié cette année · a fait ce férié l’an dernier')
  })

  it('étiquettes congé / desiderata / déjà ce jour conservées', () => {
    const list = [cand('c', { onLeave: true, hasDesiderata: true, alreadyThatDay: true }), ...candidates.slice(1)]
    renderPopover({ candidates: list })
    expect(screen.getByRole('button', { name: /^Carole · congé · desiderata · déjà ce jour/ })).toBeInTheDocument()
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
    expect(screen.getByRole('button', { name: /^Carole/ })).toHaveFocus()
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
    expect(screen.getByRole('group', { name: 'Suggesties' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Andere artsen' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Toegelaten artsen' })).toBeInTheDocument()
  })
})
