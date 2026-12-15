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
  it('bloque le pincement (geste iOS et deux doigts), laisse défiler à un doigt', () => {
    undo = blockZoom()
    const g = new Event('gesturestart', { cancelable: true })
    document.dispatchEvent(g)
    expect(g.defaultPrevented).toBe(true)
    expect(touch('touchmove', 2).defaultPrevented).toBe(true)
    expect(touch('touchmove', 1).defaultPrevented).toBe(false)
  })

})
