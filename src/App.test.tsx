import { render, screen } from '@testing-library/react'
import App from './App'

describe('App', () => {
  it('sans session, affiche la page de connexion', () => {
    render(<App />)
    expect(screen.getByText('Connexion')).toBeInTheDocument()
  })
})
