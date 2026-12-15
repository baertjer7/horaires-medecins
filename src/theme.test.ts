import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/theme.css', 'utf8')

describe('palette des médecins', () => {
  it.each(Array.from({ length: 20 }, (_, i) => i + 1))('--doctor-%i a une couleur et une encre', (n) => {
    expect(css).toMatch(new RegExp(`--doctor-${n}:\\s*#[0-9a-f]{6};`))
    expect(css).toMatch(new RegExp(`--doctor-${n}-ink:\\s*(#ffffff|#1d1d1f);`))
  })
})

const darkStart = css.indexOf('@media (prefers-color-scheme: dark)')
const lightCss = css.slice(0, darkStart)
const darkCss = css.slice(darkStart)

function varIn(block: string, name: string): string {
  const m = block.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`))
  if (!m) throw new Error(`${name} introuvable`)
  return m[1]
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('rouge d’erreur en mode sombre', () => {
  it('--color-danger a un contraste >= 4,5:1 sur la surface sombre', () => {
    expect(contrast(varIn(darkCss, '--color-danger'), varIn(darkCss, '--color-surface'))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('paliers d’excès', () => {
  const kinds = ['over', 'under']
  const modes = { clair: lightCss, sombre: darkCss }
  for (const [mode, block] of Object.entries(modes)) {
    for (const kind of kinds) {
      for (const n of [1, 2, 3]) {
        it(`--excess-${kind}-${n} (${mode}) : encre lisible, contraste >= 4,5:1`, () => {
          const bg = varIn(block, `--excess-${kind}-${n}`)
          const ink = varIn(block, `--excess-${kind}-${n}-ink`)
          expect(contrast(ink, bg)).toBeGreaterThanOrEqual(4.5)
        })
      }
    }
  }
})

describe('cases estompées du mode Excès', () => {
  it.each(['over', 'under'].flatMap((k) => [1, 2, 3].map((n) => `--excess-${k}-${n}`)))('%s : même couleur en clair et en sombre', (name) => {
    expect(varIn(darkCss, name)).toBe(varIn(lightCss, name))
    expect(varIn(darkCss, `${name}-ink`)).toBe(varIn(lightCss, `${name}-ink`))
  })

  it.each([['clair', lightCss], ['sombre', darkCss]])('--excess-dimmed-ink (%s) : contraste >= 3:1 sur fond et surface', (_mode, block) => {
    const ink = varIn(block, '--excess-dimmed-ink')
    expect(contrast(ink, varIn(block, '--color-surface'))).toBeGreaterThanOrEqual(3)
    // En clair, --color-bg est défini avant les paliers ; en sombre aussi.
    expect(contrast(ink, varIn(block, '--color-bg'))).toBeGreaterThanOrEqual(3)
  })
})

describe('couleur « dernière minute »', () => {
  it.each([['clair', lightCss], ['sombre', darkCss]])('--color-late et --color-late-ink existent (%s)', (_mode, block) => {
    expect(varIn(block, '--color-late')).toMatch(/^#[0-9a-f]{6}$/)
    expect(varIn(block, '--color-late-ink')).toMatch(/^#[0-9a-f]{6}$/)
  })
  it.each([['clair', lightCss], ['sombre', darkCss]])('--color-late-ink (%s) : contraste >= 4,5:1 sur fond et surface', (_mode, block) => {
    const ink = varIn(block, '--color-late-ink')
    expect(contrast(ink, varIn(block, '--color-bg'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(ink, varIn(block, '--color-surface'))).toBeGreaterThanOrEqual(4.5)
  })
  it('l’ambre est distinct de l’orange des desiderata', () => {
    expect(varIn(lightCss, '--color-late')).not.toBe(varIn(lightCss, '--color-desideratum'))
    expect(varIn(darkCss, '--color-late')).not.toBe(varIn(darkCss, '--color-desideratum'))
  })
})
