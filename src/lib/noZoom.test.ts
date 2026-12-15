import { afterEach, describe, expect, it } from 'vitest'
import { blockZoom } from './noZoom'

let undo: () => void = () => undefined
afterEach(() => undo())

function touch(type: string, touches: number, timeStamp = 0, target: EventTarget = document.body) {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(e, 'touches', { value: Array.from({ length: touches }) })
  Object.defineProperty(e, 'timeStamp', { value: timeStamp })
  target.dispatchEvent(e)
  return e
}

describe('blockZoom', () => {
  it('bloque un mouvement dont l’échelle change (iOS), pas un défilement à échelle 1', () => {
    undo = blockZoom()
    const ev = (scale: number) => {
      const e = new Event('touchmove', { bubbles: true, cancelable: true })
      Object.defineProperty(e, 'touches', { value: [{}] })
      Object.defineProperty(e, 'scale', { value: scale })
      document.body.dispatchEvent(e)
      return e
    }
    expect(ev(1.3).defaultPrevented).toBe(true)
    expect(ev(1).defaultPrevented).toBe(false)
  })

  it('bloque le pincement (geste iOS et deux doigts), laisse défiler à un doigt', () => {
    undo = blockZoom()
    const g = new Event('gesturestart', { cancelable: true })
    document.dispatchEvent(g)
    expect(g.defaultPrevented).toBe(true)
    expect(touch('touchstart', 2).defaultPrevented).toBe(true)
    expect(touch('touchmove', 2).defaultPrevented).toBe(true)
    expect(touch('touchstart', 1).defaultPrevented).toBe(false)
    expect(touch('touchmove', 1).defaultPrevented).toBe(false)
  })

})
