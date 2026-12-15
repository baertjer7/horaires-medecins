import { describe, expect, it } from 'vitest'
import { placePopover } from './placePopover'
import type { Rect } from './placePopover'

const desktop = { width: 1280, height: 800 }
const phone = { width: 320, height: 640 }
const pop = { width: 320, height: 300 }
const cell = (left: number, top: number, width = 80, height = 28): Rect => ({ left, top, width, height })

const overlaps = (a: Rect, b: Rect) =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height

describe('placePopover', () => {
  it('à droite de la case quand il y a la place', () => {
    const r = placePopover(cell(400, 300), pop, desktop)
    expect(r.side).toBe('right')
    expect(r.left).toBe(400 + 80 + 8)
    expect(r.top).toBe(300)
  })

  it('à gauche quand la case touche le bord droit', () => {
    const r = placePopover(cell(1190, 300), pop, desktop)
    expect(r.side).toBe('left')
    expect(r.left).toBe(1190 - 8 - 320)
  })

  it('bord exact : à droite si cell.right + marge + largeur = largeur de vue − marge', () => {
    const r = placePopover(cell(1280 - 8 - 320 - 8 - 80, 100), pop, desktop)
    expect(r.side).toBe('right')
  })

  it('320 px, case large au milieu : au-dessus/en dessous, sans couvrir la case', () => {
    const c = cell(60, 200, 200)
    const r = placePopover(c, { width: 260, height: 260 }, phone)
    expect(r.side).toBe('over')
    expect(r.left).toBeGreaterThanOrEqual(8)
    expect(r.left + 260).toBeLessThanOrEqual(320 - 8)
    expect(overlaps({ left: r.left, top: r.top, width: 260, height: r.height }, c)).toBe(false)
  })

  it('over : sous la case s’il y a la place, sinon au-dessus', () => {
    const below = placePopover(cell(60, 100, 200), { width: 260, height: 260 }, phone)
    expect(below.top).toBe(100 + 28 + 8)
    const above = placePopover(cell(60, 560, 200), { width: 260, height: 260 }, phone)
    expect(above.top + above.height).toBe(560 - 8)
  })

  it('over : trop haute pour tenir d’un côté, la bulle se réduit sans couvrir la case', () => {
    const c = cell(60, 300, 200)
    const r = placePopover(c, { width: 260, height: 600 }, phone)
    expect(r.side).toBe('over')
    expect(r.top).toBeGreaterThanOrEqual(8)
    expect(r.top + r.height).toBeLessThanOrEqual(640 - 8)
    expect(overlaps({ left: r.left, top: r.top, width: 260, height: r.height }, c)).toBe(false)
  })

  it('case en bas de l’écran : la bulle remonte', () => {
    const r = placePopover(cell(400, 620), pop, { width: 1280, height: 640 })
    expect(r.top + pop.height).toBeLessThanOrEqual(640 - 8)
  })

  it('case en haut : top ≥ marge', () => {
    const r = placePopover(cell(400, 0), pop, desktop)
    expect(r.top).toBeGreaterThanOrEqual(8)
  })

  it('hauteur limitée à la vue moins deux marges', () => {
    const r = placePopover(cell(400, 300), { width: 320, height: 2000 }, desktop)
    expect(r.height).toBe(800 - 16)
    expect(r.top).toBe(8)
  })

  it('flèche au centre de la case', () => {
    const r = placePopover(cell(400, 300, 80, 28), pop, desktop)
    expect(r.arrowTop).toBe(300 + 14 - r.top)
    const bottom = placePopover(cell(400, 760, 80, 28), pop, desktop)
    expect(bottom.top + bottom.arrowTop).toBe(760 + 14)
  })

  it('première colonne à 390 px : la bulle reste dans la vue', () => {
    const r = placePopover(cell(46, 300, 110), { width: 320, height: 400 }, { width: 390, height: 780 })
    expect(r.left).toBeGreaterThanOrEqual(8)
    expect(r.left + 320).toBeLessThanOrEqual(390 - 8)
  })

  it.each([
    ['X à 390 px, tout en bas', 390, cell(317.19, 754, 64.81, 30), 738],
    ['X à 390 px, bulle plus haute que la place', 390, cell(317.19, 754, 64.81, 30), 900],
    ['X à 390 px, au milieu', 390, cell(317.19, 400, 64.81, 30), 700],
    ['première colonne à 390 px', 390, cell(46, 754, 110, 30), 738],
    ['première colonne à 320 px', 320, cell(46, 300, 80, 30), 700],
    ['X à 320 px, en haut', 320, cell(236, 20, 64, 30), 700],
  ])('ne couvre jamais la case : %s', (_nom, width, c, popHeight) => {
    const popWidth = Math.min(320, width - 16)
    const r = placePopover(c, { width: popWidth, height: popHeight }, { width, height: 788 })
    expect(overlaps({ left: r.left, top: r.top, width: popWidth, height: r.height }, c)).toBe(false)
    expect(r.top).toBeGreaterThanOrEqual(8)
    expect(r.top + r.height).toBeLessThanOrEqual(788 - 8)
  })
})
