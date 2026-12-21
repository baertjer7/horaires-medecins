import { describe, expect, it } from 'vitest'
import { placeAnchored } from './placeAnchored'
import type { Rect } from './placeAnchored'

// Écran 390×844 dont la barre d'onglets commence à 760.
const view = { width: 390, top: 0, bottom: 760 }
const pop = { width: 352, height: 380 }
const cell = (top: number, left = 100, width = 60, height = 28): Rect => ({ left, top, width, height })

describe('placeAnchored', () => {
  it('en dessous de la case quand la place suffit', () => {
    const r = placeAnchored(cell(200), pop, view)
    expect(r).toMatchObject({ side: 'below', top: 200 + 28 + 8, height: 380, scrollBy: 0 })
  })

  it('au-dessus quand la case est près du bas (derniers jours du mois)', () => {
    const r = placeAnchored(cell(700), pop, view)
    expect(r.side).toBe('above')
    expect(r.top).toBe(700 - 8 - 380)
    expect(r.top + r.height).toBeLessThanOrEqual(700)
    expect(r.scrollBy).toBe(0)
  })

  it('ne passe jamais derrière la zone basse réservée (barre d’onglets, barre des médecins)', () => {
    for (const top of [100, 300, 450, 600, 700]) {
      const r = placeAnchored(cell(top), pop, { ...view, bottom: 700 })
      if (r.side === 'below') expect(r.top + r.height).toBeLessThanOrEqual(700 - 8)
    }
  })

  it('reste dans la largeur : centrée sur la case, décalée à gauche ou à droite aux bords', () => {
    expect(placeAnchored(cell(200, 0), pop, view).left).toBe(8)
    expect(placeAnchored(cell(200, 330), pop, view).left).toBe(390 - 8 - 352)
    expect(placeAnchored(cell(200, 165), pop, view).left).toBe(165 + 30 - 176)
  })

  it('ni dessus ni dessous : défile pour que case et bulle tiennent', () => {
    const tall = { width: 352, height: 500 }
    // Case au milieu : 340 px de chaque côté, la bulle de 500 px ne tient ni en haut ni en bas.
    const r = placeAnchored(cell(380), tall, view, 8, { up: 400, down: 400 })
    expect(r.scrollBy).not.toBe(0)
    const after = 380 - r.scrollBy
    expect(after).toBeGreaterThanOrEqual(8)
    expect(after + 28).toBeLessThanOrEqual(760 - 8)
    if (r.side === 'below') expect(r.top + r.height).toBeLessThanOrEqual(760 - 8)
    else expect(r.top).toBeGreaterThanOrEqual(8)
  })

  it('dernier recours : la bulle se réduit à la plus grande place et défile en interne', () => {
    const tall = { width: 352, height: 900 }
    const r = placeAnchored(cell(380), tall, view, 8, { up: 400, down: 400 })
    expect(r.scrollBy).toBe(0)
    expect(r.height).toBeLessThan(900)
    expect(r.top).toBeGreaterThanOrEqual(8 - 1)
    expect(r.top + r.height).toBeLessThanOrEqual(760)
  })

  it('pas de défilement possible : réduction interne', () => {
    const r = placeAnchored(cell(380), { width: 352, height: 500 }, view)
    expect(r.scrollBy).toBe(0)
    expect(r.height).toBeLessThan(500)
  })
})

it('prefer « above » : au-dessus si la place suffit, sinon dessous', () => {
  const view = { width: 390, top: 0, bottom: 700 }
  const pop = { width: 300, height: 120 }
  const none = { up: 0, down: 0 }
  expect(placeAnchored({ left: 50, top: 300, width: 40, height: 40 }, pop, view, 8, none, 'above').side).toBe('above')
  expect(placeAnchored({ left: 50, top: 60, width: 40, height: 40 }, pop, view, 8, none, 'above').side).toBe('below')
})
