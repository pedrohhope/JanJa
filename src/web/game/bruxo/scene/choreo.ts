/**
 * Coreografia de um lance do Xadrez de bruxo (puro, sem Three): quem anda por onde e quando, o golpe,
 * o instante em que a vítima se despedaça e os sons. A cena só avalia `sample(ator, t)` a cada quadro.
 *
 * Cada tipo de peça briga de um jeito (`STYLE`): o peão chega perto e desce a espada, o cavalo salta e
 * pisa em cima, o bispo lança uma bola de luz do cajado, a torre corre e dá um encontrão, a dama dança
 * girando com as duas espadas e corta em X e o rei desce o martelo. Tempos em segundos, posições em casas (o centro do tabuleiro é 0).
 */
import { colorOf, typeOf, type PieceType } from '../../../../shared/games/chess/rules'
import { fileOf, rankOf, type MovePlan, type Mover } from './plan'

export interface Vec {
  x: number
  z: number
}

/** centro da casa: brancas do lado +z (igual ao xadrez 3D) */
export const posOf = (sq: string): Vec => ({ x: fileOf(sq) - 3.5, z: 3.5 - rankOf(sq) })

export type Style = 'espada' | 'salto' | 'raio' | 'investida' | 'danca' | 'martelo'
export const STYLE: Record<PieceType, Style> = { p: 'espada', n: 'salto', b: 'raio', r: 'investida', q: 'danca', k: 'martelo' }

export type Act = 'stand' | 'walk' | 'run' | 'leap' | 'windup' | 'attack' | 'recoil' | 'cower'

export interface Seg {
  t0: number
  t1: number
  act: Act
  from: Vec
  to: Vec
  yaw0: number
  yaw1: number
  /** altura do salto (só em `leap`) */
  arc: number
}

export interface Actor {
  role: 'mover' | 'rook' | 'victim'
  /** casa onde a peça estava antes do lance */
  sq: string
  piece: string
  segs: Seg[]
}

export type CueKind = 'swing' | 'cast' | 'leap' | 'hit' | 'land' | 'promo'

export interface Cue {
  t: number
  kind: CueKind
}

export interface Choreo {
  actors: Actor[]
  cues: Cue[]
  /** quando tudo terminou */
  end: number
  /** como o golpe é dado (null = lance sem captura) */
  style: Style | null
  /** instante em que a vítima se despedaça */
  hit: number | null
  /** bola de luz do bispo, da ponta do cajado até a vítima */
  shot: { t0: number; t1: number; kind: 'orb' } | null
  victimAt: Vec | null
  /** instante em que o peão vira outra peça */
  promoAt: number | null
}

const WALK_SPEED = 1.7
const RUN_SPEED = 5.5
const TURN_RATE = 9
/** distância do centro da vítima em que cada um para para bater */
const REACH: Partial<Record<Style, number>> = { espada: 0.62, martelo: 0.7, investida: 0.5, danca: 0.66 }
/** duração do golpe e o momento (fração) em que acerta / lança */
const ATTACK: Record<'espada' | 'martelo' | 'raio' | 'danca', { dur: number; at: number }> = {
  espada: { dur: 0.85, at: 0.42 },
  martelo: { dur: 1.05, at: 0.6 },
  raio: { dur: 0.8, at: 0.45 },
  danca: { dur: 1.3, at: 0.72 }
}

/** para onde a peça olha parada: brancas para o lado das pretas (-z) e vice-versa */
export const restYaw = (piece: string): number => (colorOf(piece) === 'w' ? Math.PI : 0)
/** ângulo para olhar de `a` para `b` (rotation.y do Three: 0 olha para +z) */
export const yawTo = (a: Vec, b: Vec): number => Math.atan2(b.x - a.x, b.z - a.z)
const dist = (a: Vec, b: Vec): number => Math.hypot(b.x - a.x, b.z - a.z)
/** menor giro de `from` até `to` (em -PI..PI) */
export function turnDelta(from: number, to: number): number {
  let d = (to - from) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d < -Math.PI) d += 2 * Math.PI
  return d
}

/** Monta os segmentos de um ator, um depois do outro. */
class Track {
  segs: Seg[] = []
  constructor(
    public t: number,
    public p: Vec,
    public yaw: number
  ) {}
  private push(act: Act, dur: number, to: Vec, yaw1: number, arc = 0): Seg {
    const s: Seg = { t0: this.t, t1: this.t + dur, act, from: this.p, to, yaw0: this.yaw, yaw1, arc }
    this.segs.push(s)
    this.t += dur
    this.p = to
    this.yaw = yaw1
    return s
  }
  turn(yaw: number): void {
    const d = turnDelta(this.yaw, yaw)
    if (Math.abs(d) < 0.05) return
    this.push('stand', Math.max(0.1, Math.abs(d) / TURN_RATE), this.p, this.yaw + d)
  }
  face(target: Vec): void {
    if (dist(this.p, target) > 0.01) this.turn(yawTo(this.p, target))
  }
  go(to: Vec, act: 'walk' | 'run' | 'leap', arc = 0): Seg | null {
    const d = dist(this.p, to)
    if (d < 0.02) return null
    this.face(to)
    // de longe anda mais depressa (atravessar o tabuleiro não demora uma eternidade)
    const speed = act === 'run' ? RUN_SPEED : Math.min(3.2, WALK_SPEED + 0.3 * d)
    const dur = act === 'leap' ? 0.42 + 0.09 * d : Math.max(0.3, d / speed)
    return this.push(act, dur, to, this.yaw, arc)
  }
  hold(dur: number, act: Act = 'stand'): Seg {
    return this.push(act, dur, this.p, this.yaw)
  }
}

/** ponto em que quem bate para: a `reach` da vítima, vindo de `from` (ou fica onde está se já está perto) */
function strikePoint(from: Vec, victim: Vec, reach: number): Vec {
  const d = dist(from, victim)
  if (d <= reach) return from
  const k = (d - reach) / d
  return { x: from.x + (victim.x - from.x) * k, z: from.z + (victim.z - from.z) * k }
}

function plainMove(m: Mover, start: number, arc: number): Track {
  const tr = new Track(start, posOf(m.from), restYaw(m.piece))
  tr.go(posOf(m.to), typeOf(m.piece) === 'n' || arc > 0 ? 'leap' : 'walk', typeOf(m.piece) === 'n' ? Math.max(arc, 0.7) : arc)
  return tr
}

export function choreograph(plan: MovePlan): Choreo {
  const { mover, victim } = plan
  const cues: Cue[] = []
  const from = posOf(mover.from)
  const to = posOf(mover.to)
  const tr = new Track(0, from, restYaw(mover.piece))
  let style: Style | null = null
  let hit: number | null = null
  let shot: Choreo['shot'] = null
  const actors: Actor[] = []

  if (!victim) {
    const t = plainMove(mover, 0, 0)
    tr.segs = t.segs
    tr.t = t.t
    tr.p = t.p
    tr.yaw = t.yaw
    cues.push({ t: tr.t, kind: 'land' })
    if (typeOf(mover.piece) === 'n') cues.push({ t: 0, kind: 'leap' })
  } else {
    const vAt = posOf(victim.sq)
    style = STYLE[typeOf(mover.piece)]
    tr.face(vAt)
    if (style === 'espada' || style === 'martelo' || style === 'danca') {
      tr.go(strikePoint(from, vAt, REACH[style]!), 'walk')
      const a = tr.hold(ATTACK[style].dur, 'attack')
      cues.push({ t: a.t0 + 0.05, kind: 'swing' })
      hit = a.t0 + ATTACK[style].dur * ATTACK[style].at
      // a dança corta o ar na volta e de novo no X
      if (style === 'danca') cues.push({ t: a.t0 + 0.35, kind: 'swing' }, { t: hit - 0.1, kind: 'swing' })
      tr.hold(0.15)
      tr.go(to, 'walk')
    } else if (style === 'investida') {
      const w = tr.hold(0.38, 'windup')
      cues.push({ t: w.t1, kind: 'swing' })
      tr.go(strikePoint(from, vAt, REACH.investida!), 'run')
      hit = tr.t
      tr.hold(0.35, 'recoil')
      tr.go(to, 'walk')
    } else if (style === 'salto') {
      tr.hold(0.25, 'windup')
      cues.push({ t: tr.t, kind: 'leap' })
      tr.go(to, 'leap', 1.15)
      hit = tr.t - 0.02
      tr.hold(0.4, 'recoil')
    } else {
      // raio (bispo): de longe
      const k = ATTACK.raio
      const a = tr.hold(k.dur, 'attack')
      const launch = a.t0 + k.dur * k.at
      cues.push({ t: launch, kind: 'cast' })
      hit = launch + 0.16 + 0.06 * dist(from, vAt)
      shot = { t0: launch, t1: hit, kind: 'orb' }
      if (tr.t < hit + 0.2) tr.hold(hit + 0.2 - tr.t)
      tr.go(to, 'walk')
    }
    cues.push({ t: hit, kind: 'hit' })

    // a vítima vira para quem vem e se encolhe de medo pouco antes do golpe
    const attackerFrom = style === 'salto' ? from : strikePoint(from, vAt, REACH[style] ?? 99)
    const vt = new Track(0, vAt, restYaw(victim.piece))
    vt.hold(0.12)
    vt.face(attackerFrom.x === vAt.x && attackerFrom.z === vAt.z ? from : attackerFrom)
    const cowerFrom = Math.max(vt.t, hit - 0.7)
    if (cowerFrom > vt.t) vt.hold(cowerFrom - vt.t)
    if (hit > vt.t) vt.hold(hit - vt.t, 'cower')
    actors.push({ role: 'victim', sq: victim.sq, piece: victim.piece, segs: vt.segs })
  }

  tr.turn(restYaw(mover.piece))
  let promoAt: number | null = null
  if (plan.promo) {
    promoAt = tr.t + 0.1
    cues.push({ t: promoAt, kind: 'promo' })
    tr.hold(0.9)
  }
  actors.unshift({ role: 'mover', sq: mover.from, piece: mover.piece, segs: tr.segs })

  if (plan.rook) {
    // roque: a torre pula por cima do rei
    const rt = plainMove(plan.rook, 0.3, 1.25)
    rt.turn(restYaw(plan.rook.piece))
    actors.push({ role: 'rook', sq: plan.rook.from, piece: plan.rook.piece, segs: rt.segs })
    cues.push({ t: rt.t, kind: 'land' })
  }

  const end = Math.max(...actors.map((a) => a.segs.at(-1)?.t1 ?? 0), (hit ?? 0) + 0.1, (promoAt ?? 0) + 0.9)
  return { actors, cues: cues.sort((a, b) => a.t - b.t), end, style, hit, shot, victimAt: victim ? posOf(victim.sq) : null, promoAt }
}

export interface Sample {
  x: number
  z: number
  /** altura do pé (salto) */
  y: number
  yaw: number
  act: Act
  /** 0..1 dentro do segmento */
  u: number
  /** distância andada no segmento (para o ritmo do passo) */
  travel: number
}

/** curva S: começa e termina devagar */
export const smooth = (u: number): number => u * u * (3 - 2 * u)

/** Onde o ator está no instante `t` (antes do primeiro segmento: no começo; depois do último: no fim, parado). */
export function sample(a: Actor, t: number): Sample {
  const segs = a.segs
  if (!segs.length) return { x: 0, z: 0, y: 0, yaw: 0, act: 'stand', u: 0, travel: 0 }
  const first = segs[0]
  if (t < first.t0) return { x: first.from.x, z: first.from.z, y: 0, yaw: first.yaw0, act: 'stand', u: 0, travel: 0 }
  const s = segs.find((x) => t < x.t1)
  if (!s) {
    const l = segs[segs.length - 1]
    return { x: l.to.x, z: l.to.z, y: 0, yaw: l.yaw1, act: 'stand', u: 1, travel: 0 }
  }
  const u = Math.max(0, Math.min(1, (t - s.t0) / (s.t1 - s.t0)))
  const moving = s.act === 'walk' || s.act === 'run' || s.act === 'leap'
  // andar: acelera e freia (sem dar tranco); salto: reto no chão e parábola no ar
  const e = !moving ? 0 : s.act === 'leap' ? u : s.act === 'run' ? u * u : u - Math.sin(2 * Math.PI * u) / (2 * Math.PI)
  const d = dist(s.from, s.to)
  return {
    x: s.from.x + (s.to.x - s.from.x) * e,
    z: s.from.z + (s.to.z - s.from.z) * e,
    y: s.act === 'leap' ? s.arc * 4 * u * (1 - u) : 0,
    yaw: s.yaw0 + (s.yaw1 - s.yaw0) * smooth(u),
    act: s.act,
    u,
    travel: d * e
  }
}
