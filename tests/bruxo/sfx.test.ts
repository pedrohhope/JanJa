import { describe, expect, it } from 'vitest'
import { sfxDuration, sfxPlan } from '../../src/web/game/audio/sfx'
import { bruxoSfxForEvent } from '../../src/web/game/helpers'

describe('sons do Xadrez de bruxo', () => {
  it('golpe, magia e quebra têm som curto', () => {
    for (const n of ['bruxo-golpe', 'bruxo-magia', 'bruxo-quebra'] as const) {
      expect(sfxPlan(n).length).toBeGreaterThan(0)
      expect(sfxDuration(n)).toBeLessThan(1)
    }
  })

  it('o lance não toca som pelo evento (a cena toca no ritmo da animação), mas o xeque toca', () => {
    const move = { type: 'move', color: 'w', san: 'exd5', from: 'e4', to: 'd5', capture: true, check: false, castle: false } as const
    expect(bruxoSfxForEvent(move)).toBeNull()
    expect(bruxoSfxForEvent({ ...move, check: true })).toEqual({ name: 'turn' })
    expect(bruxoSfxForEvent({ type: 'start', white: 'a', black: 'b' })).toEqual({ name: 'shuffle' })
  })
})
