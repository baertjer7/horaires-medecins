import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/theme.css', 'utf8')

describe('palette des médecins', () => {
  it.each(Array.from({ length: 20 }, (_, i) => i + 1))('--doctor-%i a une couleur et une encre', (n) => {
    expect(css).toMatch(new RegExp(`--doctor-${n}:\\s*#[0-9a-f]{6};`))
    expect(css).toMatch(new RegExp(`--doctor-${n}-ink:\\s*(#ffffff|#1d1d1f);`))
  })
})
