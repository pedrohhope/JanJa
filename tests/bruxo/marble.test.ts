import { describe, expect, it } from 'vitest'
import { marbleTone, paintMarble } from '../../src/web/game/bruxo/scene/marble'

describe('mármore', () => {
  it('tom entre 0 e 1, igual para a mesma semente e com veio de verdade', () => {
    const o = { seed: 3 }
    let veins = 0
    for (let y = 0; y < 128; y += 2)
      for (let x = 0; x < 128; x += 2) {
        const t = marbleTone(x, y, o)
        expect(t).toBeGreaterThanOrEqual(0)
        expect(t).toBeLessThanOrEqual(1)
        expect(marbleTone(x, y, o)).toBe(t)
        if (t > 0.5) veins++
      }
    // veio aparece, mas é fino: a maior parte é base
    expect(veins).toBeGreaterThan(0)
    expect(veins / (64 * 64)).toBeLessThan(0.35)
  })

  it('pinta o retângulo entre a cor da base e a do veio', () => {
    const w = 16
    const out = new Uint8ClampedArray(w * w * 4)
    paintMarble(out, w, 0, 0, w, w, '#FFFFFF', '#000000', { seed: 1 })
    for (let i = 0; i < out.length; i += 4) {
      expect(out[i]).toBe(out[i + 1])
      expect(out[i + 3]).toBe(255)
    }
  })
})
