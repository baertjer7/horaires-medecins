import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import ExcessSwitch from './ExcessSwitch'
import type { ExcessChoice } from './ExcessSwitch'

function renderSwitch(props: { complete: boolean; value?: ExcessChoice }, lang: 'fr' | 'nl' = 'fr') {
  localStorage.setItem('langue', lang)
  const onChange = vi.fn()
  render(
    <I18nProvider>
      <ExcessSwitch complete={props.complete} value={props.value ?? 'none'} onChange={onChange} />
    </I18nProvider>,
  )
  return onChange
}

beforeEach(() => localStorage.clear())

describe('ExcessSwitch', () => {
  it('mois incomplet : désactivé, avec le texte d’attente', () => {
    renderSwitch({ complete: false })
    expect(screen.getByText('Disponible quand le mois est complet')).toBeInTheDocument()
    for (const r of screen.getAllByRole('radio')) expect(r).toBeDisabled()
  })

  it('mois complet : 4 positions dans l’ordre, « Aucun » choisi par défaut', () => {
    renderSwitch({ complete: true })
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(['Aucun', 'Week-ends', 'Nuits', 'Pénibilité'])
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText('Disponible quand le mois est complet')).not.toBeInTheDocument()
  })

  it('choisir « Nuits » appelle onChange', async () => {
    const onChange = renderSwitch({ complete: true })
    await userEvent.click(screen.getByRole('radio', { name: 'Nuits' }))
    expect(onChange).toHaveBeenCalledWith('pctNight')
  })

  it('la légende suit la position choisie ; aucune légende avec « Aucun »', () => {
    renderSwitch({ complete: true, value: 'pctWeekend' })
    expect(screen.getByText('Mauve foncé = beaucoup de week-ends en trop · Bleu foncé = il en manque beaucoup')).toBeInTheDocument()
  })

  it('légende de la pénibilité', () => {
    renderSwitch({ complete: true, value: 'penibilite' })
    expect(
      screen.getByText('Mauve foncé = beaucoup trop de shifts lourds · Bleu foncé = il en manque beaucoup'),
    ).toBeInTheDocument()
  })

  it('en NL', () => {
    renderSwitch({ complete: true, value: 'pctNight' }, 'nl')
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Geen', 'Weekends', 'Nachten', 'Zwaarte'])
    expect(screen.getByText('Teveel')).toBeInTheDocument()
    expect(screen.getByText('Donkerpaars = veel te veel nachten · Donkerblauw = er ontbreken er veel')).toBeInTheDocument()
  })

  it('tabindex itinérant : seul le choix courant est dans l’ordre de tabulation', () => {
    renderSwitch({ complete: true, value: 'pctNight' })
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '-1', '0', '-1'])
  })

  it('clavier : flèches, Haut/Bas, Début et Fin déplacent le focus et choisissent', async () => {
    const onChange = renderSwitch({ complete: true, value: 'pctWeekend' })
    const [none, weekend, night, penib] = screen.getAllByRole('radio')
    weekend.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('pctNight')
    expect(night).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(onChange).toHaveBeenLastCalledWith('penibilite')
    expect(penib).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('none') // boucle
    expect(none).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(onChange).toHaveBeenLastCalledWith('penibilite')
    await userEvent.keyboard('{ArrowUp}')
    expect(onChange).toHaveBeenLastCalledWith('pctNight')
    await userEvent.keyboard('{Home}')
    expect(onChange).toHaveBeenLastCalledWith('none')
    await userEvent.keyboard('{End}')
    expect(onChange).toHaveBeenLastCalledWith('penibilite')
  })
})
