import { describe, expect, it } from 'vitest'
import { mailTone, paintMail } from '../../src/web/game/bruxo/scene/mail'

describe('cota de malha', () => {
  it('tem anel e vão, e repete em fileiras desencontradas', () => {
    let rings = 0
    let gaps = 0
    for (let y = 0; y < 48; y++)
      for (let x = 0; x < 48; x++) {
        const t = mailTone(x, y, 8)
        expect(t).toBeGreaterThanOrEqual(0)
        expect(t).toBeLessThanOrEqual(1)
        if (t > 0.3) rings++
        else gaps++
      }
    expect(rings).toBeGreaterThan(200)
    expect(gaps).toBeGreaterThan(200)
    // a cada duas fileiras (12 px) o desenho se repete; a cada anel (8 px) também
    expect(mailTone(13, 17, 8)).toBeCloseTo(mailTone(21, 29, 8), 6)
  })

  it('pinta entre a cor do vão e a do anel', () => {
    const out = new Uint8ClampedArray(16 * 16 * 4)
    paintMail(out, 16, 16, '#000000', '#FFFFFF')
    expect(Math.max(...out.filter((_, i) => i % 4 === 0))).toBeGreaterThan(150)
    expect(Math.min(...out.filter((_, i) => i % 4 === 0))).toBe(0)
  })
})
