import { describe, expect, it } from 'vitest'
import { fromFen, legalMoves, makeMove, squareName, START_FEN, type Position } from '../../src/shared/games/chess/rules'
import { choreograph, posOf, restYaw, sample, STYLE, turnDelta } from '../../src/web/game/bruxo/scene/choreo'
import { planMove } from '../../src/web/game/bruxo/scene/plan'
import { kf, poseOf } from '../../src/web/game/bruxo/scene/poses'
import { seededRng } from '../../src/shared/games/types'

/** joga o lance `from-to` (promoção opcional) e devolve os tabuleiros de antes e depois */
function play(fen: string, from: string, to: string, promo?: string) {
  const pos = fromFen(fen)
  const m = legalMoves(pos).find((x) => squareName(x.from) === from && squareName(x.to) === to && (!x.promo || x.promo === (promo ?? 'q')))
  if (!m) throw new Error(`lance inválido ${from}${to}`)
  return { prev: pos.board.slice(), next: makeMove(pos, m).board.slice(), last: { from, to } }
}

describe('plano do lance', () => {
  it('lance simples, sem captura', () => {
    const { prev, next, last } = play(START_FEN, 'e2', 'e4')
    expect(planMove(prev, next, last)).toEqual({ mover: { piece: 'P', from: 'e2', to: 'e4' }, rook: null, victim: null, promo: null })
  })

  it('captura comum', () => {
    const { prev, next, last } = play('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4', 'd5')
    expect(planMove(prev, next, last)?.victim).toEqual({ piece: 'p', sq: 'd5' })
  })

  it('en passant: a vítima está do lado, não na casa de destino', () => {
    const { prev, next, last } = play('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5', 'd6')
    expect(planMove(prev, next, last)?.victim).toEqual({ piece: 'p', sq: 'd5' })
  })

  it('roque pequeno e grande levam a torre junto', () => {
    const short = play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1', 'g1')
    expect(planMove(short.prev, short.next, short.last)?.rook).toEqual({ piece: 'R', from: 'h1', to: 'f1' })
    const long = play('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8', 'c8')
    expect(planMove(long.prev, long.next, long.last)?.rook).toEqual({ piece: 'r', from: 'a8', to: 'd8' })
  })

  it('promoção com captura', () => {
    const { prev, next, last } = play('1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7', 'b8', 'n')
    const p = planMove(prev, next, last)
    expect(p?.promo).toBe('N')
    expect(p?.victim).toEqual({ piece: 'n', sq: 'b8' })
  })

  it('tabuleiro que não bate com o lance não anima', () => {
    const a = play(START_FEN, 'e2', 'e4')
    const b = play(fromFenAfter(START_FEN, ['e2e4']), 'e7', 'e5')
    // pulou um lance (entrou no meio): do tabuleiro inicial direto para depois de e5
    expect(planMove(a.prev, b.next, b.last)).toBeNull()
    expect(planMove(a.prev, a.next, { from: 'd2', to: 'd4' })).toBeNull()
  })
})

function fromFenAfter(fen: string, moves: string[]): string {
  let pos: Position = fromFen(fen)
  for (const mv of moves) {
    const m = legalMoves(pos).find((x) => squareName(x.from) === mv.slice(0, 2) && squareName(x.to) === mv.slice(2, 4))!
    pos = makeMove(pos, m)
  }
  // monta o FEN só com o que o teste usa (tabuleiro e vez)
  const rows: string[] = []
  for (let r = 7; r >= 0; r--) {
    let row = ''
    let empty = 0
    for (let f = 0; f < 8; f++) {
      const c = pos.board[r * 8 + f]
      if (c === '.') empty++
      else {
        if (empty) row += empty
        empty = 0
        row += c
      }
    }
    rows.push(row + (empty ? empty : ''))
  }
  return `${rows.join('/')} ${pos.turn} - - 0 1`
}

describe('coreografia', () => {
  it('cada peça briga do seu jeito', () => {
    expect(STYLE).toEqual({ p: 'espada', n: 'salto', b: 'raio', r: 'investida', q: 'feitico', k: 'martelo' })
  })

  it('quem captura chega, bate e termina na casa de destino olhando para o outro lado', () => {
    const cases: [string, string, string][] = [
      ['4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4', 'd5'],
      ['4k3/8/8/3p4/8/4N3/8/4K3 w - - 0 1', 'e3', 'd5'],
      ['4k3/8/8/8/3p4/8/8/B3K3 w - - 0 1', 'a1', 'd4'],
      ['4k3/8/8/8/3p4/8/8/3RK3 w - - 0 1', 'd1', 'd4'],
      ['4k3/8/8/8/3p4/8/8/3QK3 w - - 0 1', 'd1', 'd4'],
      ['4k3/8/8/8/8/8/3p4/4K3 w - - 0 1', 'e1', 'd2']
    ]
    for (const [fen, from, to] of cases) {
      const { prev, next, last } = play(fen, from, to)
      const ch = choreograph(planMove(prev, next, last)!)
      const mover = ch.actors.find((a) => a.role === 'mover')!
      const victim = ch.actors.find((a) => a.role === 'victim')!
      expect(ch.hit, from + to).not.toBeNull()
      expect(ch.cues.some((c) => c.kind === 'hit' && c.t === ch.hit)).toBe(true)
      // a vítima some no golpe: o último segmento dela acaba nele
      expect(victim.segs.at(-1)!.t1).toBeCloseTo(ch.hit!, 5)
      // termina na casa certa, parada, olhando para o lado do adversário
      const end = sample(mover, ch.end + 1)
      expect(end.x).toBeCloseTo(posOf(to).x, 5)
      expect(end.z).toBeCloseTo(posOf(to).z, 5)
      expect(Math.abs(turnDelta(end.yaw, restYaw('P')))).toBeLessThan(1e-6)
      // os segmentos são contínuos no tempo e no espaço
      for (let i = 1; i < mover.segs.length; i++) {
        expect(mover.segs[i].t0).toBeCloseTo(mover.segs[i - 1].t1, 9)
        expect(mover.segs[i].from).toEqual(mover.segs[i - 1].to)
      }
      // na hora do golpe, quem bate de perto já está perto (de longe: bispo e dama)
      const at = sample(mover, ch.hit!)
      const d = Math.hypot(at.x - posOf(to).x, at.z - posOf(to).z)
      if (ch.style === 'raio' || ch.style === 'feitico') expect(ch.shot).not.toBeNull()
      else expect(d, `${ch.style} longe demais`).toBeLessThan(0.8)
      expect(ch.end).toBeLessThan(5)
    }
  })

  it('lance sem captura: anda, chega e faz o som da chegada', () => {
    const { prev, next, last } = play(START_FEN, 'g1', 'f3')
    const ch = choreograph(planMove(prev, next, last)!)
    expect(ch.hit).toBeNull()
    expect(ch.actors).toHaveLength(1)
    expect(ch.actors[0].segs.some((s) => s.act === 'leap')).toBe(true)
    expect(ch.cues.map((c) => c.kind)).toContain('land')
  })

  it('roque: a torre pula por cima e as duas terminam nas casas certas', () => {
    const { prev, next, last } = play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1', 'g1')
    const ch = choreograph(planMove(prev, next, last)!)
    const rook = ch.actors.find((a) => a.role === 'rook')!
    const end = sample(rook, ch.end + 1)
    expect([end.x, end.z]).toEqual([posOf('f1').x, posOf('f1').z])
    expect(rook.segs.some((s) => s.act === 'leap' && s.arc > 1)).toBe(true)
  })

  it('promoção: marca a hora em que o peão vira outra peça', () => {
    const { prev, next, last } = play('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7', 'a8', 'q')
    const ch = choreograph(planMove(prev, next, last)!)
    expect(ch.promoAt).not.toBeNull()
    expect(ch.end).toBeGreaterThan(ch.promoAt!)
  })

  it('partidas aleatórias: todo lance tem plano e coreografia sem números quebrados', () => {
    const rng = seededRng(7)
    for (let game = 0; game < 12; game++) {
      let pos = fromFen(START_FEN)
      for (let ply = 0; ply < 120; ply++) {
        const legal = legalMoves(pos)
        if (!legal.length) break
        const m = legal[rng.int(legal.length)]
        const next = makeMove(pos, m)
        const plan = planMove(pos.board, next.board, { from: squareName(m.from), to: squareName(m.to) })
        expect(plan).not.toBeNull()
        const ch = choreograph(plan!)
        expect(Number.isFinite(ch.end)).toBe(true)
        for (const a of ch.actors)
          for (let t = 0; t <= ch.end; t += 0.1) {
            const s = sample(a, t)
            for (const v of [s.x, s.z, s.y, s.yaw, s.u, s.travel]) expect(Number.isFinite(v)).toBe(true)
            const pose = poseOf({ type: a.piece.toLowerCase() as 'p', act: s.act, u: s.u, travel: s.travel, time: t, seed: 1, style: ch.style ?? 'espada', mood: 'calm' })
            for (const j of Object.values(pose)) for (const v of Object.values(j!)) expect(Number.isFinite(v)).toBe(true)
          }
        pos = next
      }
    }
  })
})

describe('poses', () => {
  it('pontos-chave: passa pelos pontos e fica nos extremos', () => {
    const keys = [
      [0, 0],
      [0.5, 2],
      [1, 1]
    ] as const
    expect(kf(-1, keys)).toBe(0)
    expect(kf(0.5, keys)).toBe(2)
    expect(kf(0.25, keys)).toBeCloseTo(1)
    expect(kf(2, keys)).toBe(1)
  })

  it('o golpe da espada ergue o braço acima da cabeça antes de descer', () => {
    const at = (u: number) => poseOf({ type: 'p', act: 'attack', u, travel: 0, time: 0, seed: 0, style: 'espada', mood: 'calm' }).armR!.x!
    expect(at(0.3)).toBeLessThan(-2.3)
    expect(at(0.42)).toBeGreaterThan(-1)
  })

  it('peça na mira treme; parada e calma, quase não se mexe', () => {
    const base = { type: 'p' as const, act: 'stand' as const, u: 0, travel: 0, seed: 0, style: 'espada' as const }
    const calm = poseOf({ ...base, time: 1, mood: 'calm' })
    const scared = poseOf({ ...base, time: 1, mood: 'scared' })
    expect(Math.abs(calm.body?.x ?? 0)).toBeLessThan(0.01)
    expect(scared.body!.x!).toBeLessThan(-0.1)
  })
})
