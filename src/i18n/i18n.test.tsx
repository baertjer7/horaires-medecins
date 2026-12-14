import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fr } from './fr'
import { nl } from './nl'
import {
  I18nProvider,
  detectLang,
  initialLang,
  monthNames,
  postLabel,
  postName,
  translate,
  useT,
  weekdayNames,
} from './index'
import LanguageSwitch from './LanguageSwitch'

vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ isAdmin: true }) }))
vi.mock('../features/notifications/useBadges', () => ({ useBadges: () => ({}) }))

afterEach(() => vi.unstubAllGlobals())

describe('dictionnaires', () => {
  it('FR et NL ont exactement les mêmes clés, sans valeur vide', () => {
    expect(Object.keys(nl).sort()).toEqual(Object.keys(fr).sort())
    for (const dict of [fr, nl]) {
      for (const [key, value] of Object.entries(dict)) expect(value.trim(), key).not.toBe('')
    }
  })

  it('NL utilise les mêmes paramètres {…} que FR', () => {
    const params = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
    for (const key of Object.keys(fr) as (keyof typeof fr)[]) expect(params(nl[key]), key).toEqual(params(fr[key]))
  })

  it('interpole les paramètres', () => {
    expect(translate('fr', 'print.printedOn', { date: '01/03/2027' })).toBe('Imprimé le 01/03/2027')
    expect(translate('nl', 'print.printedOn', { date: '01/03/2027' })).toBe('Afgedrukt op 01/03/2027')
  })
})

describe('détection de la langue', () => {
  it('néerlandais si le premier code fr/nl du navigateur est nl', () => {
    expect(detectLang(['nl-BE', 'fr-BE'])).toBe('nl')
    expect(detectLang(['en-US', 'NL'])).toBe('nl')
    expect(detectLang(['fr-BE', 'nl-BE'])).toBe('fr')
    expect(detectLang(['en-US'])).toBe('fr')
    expect(detectLang([])).toBe('fr')
  })

  it('le choix mémorisé l’emporte sur le navigateur', () => {
    vi.stubGlobal('navigator', { ...navigator, languages: ['nl-BE'] })
    expect(initialLang()).toBe('nl')
    localStorage.setItem('langue', 'fr')
    expect(initialLang()).toBe('fr')
    localStorage.setItem('langue', 'xx')
    expect(initialLang()).toBe('nl')
  })
})

describe('libellés partagés', () => {
  it('codes affichés : J1 J2 X N1 N2 / D1 D2 X N1 N2', () => {
    expect((['J1', 'J2', 'J3', 'N1', 'N2'] as const).map((p) => postLabel(p, 'fr'))).toEqual(['J1', 'J2', 'X', 'N1', 'N2'])
    expect((['J1', 'J2', 'J3', 'N1', 'N2'] as const).map((p) => postLabel(p, 'nl'))).toEqual(['D1', 'D2', 'X', 'N1', 'N2'])
    expect(postName('J3', 'fr')).toBe('X-shift')
    expect(postName('N2', 'nl')).toBe('Nachtshift 2')
  })

  it('mois et jours selon la langue', () => {
    expect(monthNames('fr')[0]).toBe('janvier')
    expect(monthNames('nl')[2]).toBe('maart')
    expect(weekdayNames('fr')[0]).toBe('lundi')
    expect(weekdayNames('nl')[6]).toBe('zondag')
  })
})

function Greeting() {
  const t = useT()
  return <p>{t('login.submit')}</p>
}

describe('sélecteur FR | NL', () => {
  it('change la langue immédiatement, la mémorise et met à jour <html lang>', async () => {
    render(
      <I18nProvider>
        <LanguageSwitch />
        <Greeting />
      </I18nProvider>,
    )
    expect(screen.getByText('Se connecter')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('fr-BE')
    await userEvent.click(screen.getByRole('button', { name: 'NL — Nederlands' }))
    expect(screen.getByText('Aanmelden')).toBeInTheDocument()
    expect(localStorage.getItem('langue')).toBe('nl')
    expect(document.documentElement.lang).toBe('nl-BE')
    expect(screen.getByRole('button', { name: 'NL — Nederlands' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('la barre de l’app en néerlandais', async () => {
    localStorage.setItem('langue', 'nl')
    const { default: Layout } = await import('../components/Layout')
    render(
      <I18nProvider>
        <MemoryRouter>
          <Layout badges={{ echanges: 2 }} />
        </MemoryRouter>
      </I18nProvider>,
    )
    expect(screen.getByRole('link', { name: /^Planning/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Ruilen/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Mijn verlof/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Beheer/ })).toBeInTheDocument()
    // Pastille : le chiffre est masqué aux lecteurs d'écran, le lien est annoncé « Ruilen 2 te behandelen ».
    const exchanges = screen.getByRole('link', { name: 'Ruilen 2 te behandelen' })
    expect(within(exchanges).getByText('2')).toHaveAttribute('aria-hidden', 'true')
    // FR | NL hors de la barre d'onglets sur mobile : un bandeau en haut du contenu, et la barre latérale (lg).
    const nav = screen.getByRole('navigation', { name: 'Hoofdnavigatie' })
    const inNav = within(nav).getByRole('group', { name: 'Taal' })
    expect(inNav).toHaveClass('hidden', 'lg:flex')
    const inMain = within(screen.getByRole('main')).getByRole('group', { name: 'Taal' })
    expect(inMain.closest('.lg\\:hidden')).not.toBeNull()
    expect(within(inMain).getByRole('button', { name: 'NL — Nederlands' })).toHaveAttribute('aria-pressed', 'true')
  })
})
