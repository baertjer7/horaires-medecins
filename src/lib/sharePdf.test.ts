import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sharePdf } from './sharePdf'

const blob = new Blob(['%PDF'], { type: 'application/pdf' })

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
})

function stubShare(canShare: boolean, share = vi.fn().mockResolvedValue(undefined)) {
  Object.defineProperty(navigator, 'canShare', { value: vi.fn(() => canShare), configurable: true })
  Object.defineProperty(navigator, 'share', { value: share, configurable: true })
  return share
}

describe('sharePdf', () => {
  it('partage le fichier quand le navigateur sait partager des fichiers', async () => {
    const share = stubShare(true)
    await sharePdf(blob, 'Planning-2027-02.pdf', 'Planning février 2027')
    const arg = share.mock.calls[0][0]
    expect(arg.title).toBe('Planning février 2027')
    expect(arg.files).toHaveLength(1)
    expect(arg.files[0]).toBeInstanceOf(File)
    expect(arg.files[0].name).toBe('Planning-2027-02.pdf')
    expect(arg.files[0].type).toBe('application/pdf')
  })

  it('ignore l’annulation du partage (AbortError)', async () => {
    const share = stubShare(true, vi.fn().mockRejectedValue(new DOMException('annulé', 'AbortError')))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    await expect(sharePdf(blob, 'a.pdf', 't')).resolves.toBeUndefined()
    expect(share).toHaveBeenCalled()
    expect(click).not.toHaveBeenCalled()
  })

  it('propage les autres erreurs de partage', async () => {
    stubShare(true, vi.fn().mockRejectedValue(new Error('boom')))
    await expect(sharePdf(blob, 'a.pdf', 't')).rejects.toThrow('boom')
  })

  it('télécharge quand le partage de fichiers n’est pas possible', async () => {
    stubShare(false)
    let download = ''
    let href = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      download = this.download
      href = this.href
    })
    await sharePdf(blob, 'Planning-2027-02.pdf', 't')
    expect(download).toBe('Planning-2027-02.pdf')
    expect(href).toBe('blob:x')
  })

  it('télécharge aussi sans navigator.canShare', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    await sharePdf(blob, 'a.pdf', 't')
    expect(click).toHaveBeenCalledOnce()
  })
})
