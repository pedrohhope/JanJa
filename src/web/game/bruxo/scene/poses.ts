/**
 * Poses dos bonecos do Xadrez de bruxo (puro, sem Three): para cada ação, o quanto cada junta gira.
 * Os valores somam em cima da pose de descanso do boneco (`figures.ts`).
 *
 * Convenções (o boneco olha para +z): `x` positivo inclina para a frente (corpo) e braço/perna com `x`
 * negativo vão para a frente (braço em -PI fica para cima). `py`/`pz` deslocam a junta (pulo, avanço).
 */
import type { PieceType } from '../../../../shared/games/chess/rules'
import { smooth, type Act, type Style } from './choreo'

export type JointName = 'body' | 'head' | 'armR' | 'armL' | 'legR' | 'legL' | 'legFR' | 'legFL' | 'legBR' | 'legBL' | 'weapon'

export interface JointPose {
  x?: number
  y?: number
  z?: number
  py?: number
  pz?: number
}

export type Pose = Partial<Record<JointName, JointPose>>

/** humor de quem está parado: escolhida (pronta para brigar), na mira (tremendo) ou rei em xeque */
export type Mood = 'calm' | 'ready' | 'scared' | 'check'

export interface PoseInput {
  type: PieceType
  act: Act
  u: number
  travel: number
  /** relógio da cena (s), para respirar e tremer */
  time: number
  /** cada peça respira num ritmo diferente */
  seed: number
  /** como bate (vale para `attack`, `windup` e `recoil`) */
  style: Style
  mood: Mood
}

/** Curva por pontos-chave [u, valor], com curva S entre eles. */
export function kf(u: number, keys: readonly (readonly [number, number])[]): number {
  if (u <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    const [u1, v1] = keys[i]
    if (u <= u1) {
      const [u0, v0] = keys[i - 1]
      const k = u1 === u0 ? 1 : smooth((u - u0) / (u1 - u0))
      return v0 + (v1 - v0) * k
    }
  }
  return keys[keys.length - 1][1]
}

const HORSE = (t: PieceType) => t === 'n'
/** dama, bispo e rei vestem manto até o chão: deslizam em vez de dar passos */
const ROBED = (t: PieceType) => t === 'b' || t === 'q' || t === 'k'
/** a dama flutua um pouco acima do chão (fantasma) */
const GHOST = (t: PieceType) => t === 'q'

function add(p: Pose, j: JointName, v: JointPose): void {
  const o = (p[j] ??= {})
  for (const k of ['x', 'y', 'z', 'py', 'pz'] as const) if (v[k] !== undefined) o[k] = (o[k] ?? 0) + v[k]!
}

function idle(i: PoseInput, p: Pose): void {
  const b = Math.sin(i.time * 2.1 + i.seed)
  const look = Math.sin(i.time * 0.43 + i.seed * 3.1)
  add(p, 'body', { py: 0.006 * b })
  if (GHOST(i.type)) add(p, 'body', { py: 0.012 + 0.012 * Math.sin(i.time * 1.4 + i.seed), z: 0.03 * Math.sin(i.time * 0.9 + i.seed) })
  if (HORSE(i.type)) {
    add(p, 'head', { x: 0.06 * Math.sin(i.time * 1.7 + i.seed) })
    return
  }
  add(p, 'head', { y: 0.22 * look * look * look })
  add(p, 'armR', { x: -0.04 * b })
  add(p, 'armL', { x: 0.04 * b })
  if (i.mood === 'ready') {
    // escolhida: arma em guarda e um pulinho
    const hop = Math.abs(Math.sin(i.time * 6))
    add(p, 'body', { py: 0.025 * hop, x: 0.06 })
    add(p, 'armR', { x: -0.9 })
    add(p, 'armL', { x: -0.4 })
  }
  if (i.mood === 'scared' || i.mood === 'check') tremble(i, p, i.mood === 'check' ? 0.5 : 1)
}

function tremble(i: PoseInput, p: Pose, k: number): void {
  const s = Math.sin(i.time * 55 + i.seed * 7)
  add(p, 'body', { z: 0.035 * s * k, x: -0.12 * k })
  if (HORSE(i.type)) {
    add(p, 'head', { x: -0.35 * k })
    add(p, 'legFR', { x: -0.4 * k })
    return
  }
  add(p, 'head', { x: 0.2 * k })
  add(p, 'armR', { x: -0.9 * k })
  add(p, 'armL', { x: -1.1 * k })
}

function gait(i: PoseInput, p: Pose, run: boolean): void {
  const phase = i.travel * Math.PI * 2 * (run ? 1.1 : 1.6)
  const s = Math.sin(phase)
  const bob = Math.abs(Math.sin(phase))
  if (HORSE(i.type)) {
    add(p, 'legFR', { x: 0.6 * s })
    add(p, 'legBL', { x: 0.6 * s })
    add(p, 'legFL', { x: -0.6 * s })
    add(p, 'legBR', { x: -0.6 * s })
    add(p, 'body', { py: 0.03 * bob })
    add(p, 'head', { x: 0.12 * s })
    return
  }
  if (ROBED(i.type)) {
    add(p, 'body', { py: 0.02 * bob, z: 0.05 * s, x: 0.1 })
    add(p, 'armR', { x: -0.22 * s })
    add(p, 'armL', { x: 0.22 * s })
    return
  }
  const a = run ? 0.95 : 0.55
  add(p, 'legR', { x: a * s })
  add(p, 'legL', { x: -a * s })
  add(p, 'body', { py: (run ? 0.04 : 0.025) * bob, x: run ? 0.42 : 0.08 })
  if (run) {
    // a torre corre com os punhos para a frente (vai dar um encontrão)
    add(p, 'armR', { x: -1.35 })
    add(p, 'armL', { x: -1.35 })
  } else {
    add(p, 'armR', { x: -0.4 * s })
    add(p, 'armL', { x: 0.4 * s })
  }
}

function leap(i: PoseInput, p: Pose): void {
  const u = i.u
  const air = Math.sin(Math.PI * u)
  if (HORSE(i.type)) {
    add(p, 'body', { x: kf(u, [[0, -0.55], [0.45, 0.05], [1, 0.3]]) })
    add(p, 'legFR', { x: kf(u, [[0, -1], [0.5, -0.8], [1, 0.35]]) })
    add(p, 'legFL', { x: kf(u, [[0, -1.1], [0.5, -0.7], [1, 0.3]]) })
    add(p, 'legBR', { x: kf(u, [[0, 0.7], [0.5, 0.9], [1, 0.1]]) })
    add(p, 'legBL', { x: kf(u, [[0, 0.8], [0.5, 1], [1, 0.1]]) })
    add(p, 'head', { x: kf(u, [[0, -0.3], [0.5, 0], [1, 0.25]]) })
    return
  }
  add(p, 'legR', { x: -0.7 * air })
  add(p, 'legL', { x: -0.3 * air })
  add(p, 'armR', { z: -1.4 * air })
  add(p, 'armL', { z: 1.4 * air })
  add(p, 'body', { x: 0.25 * air })
}

function windup(i: PoseInput, p: Pose): void {
  const e = smooth(i.u)
  if (HORSE(i.type)) {
    // empina antes de saltar
    add(p, 'body', { x: -0.5 * e, py: 0.04 * e })
    add(p, 'legFR', { x: -1 * e })
    add(p, 'legFL', { x: -1.1 * e })
    add(p, 'head', { x: -0.3 * e })
    return
  }
  // a torre se abaixa e puxa os punhos para trás
  add(p, 'body', { x: -0.25 * e, py: -0.03 * e })
  add(p, 'armR', { x: 0.8 * e })
  add(p, 'armL', { x: 0.8 * e })
  add(p, 'legR', { x: 0.3 * e })
  add(p, 'legL', { x: -0.3 * e })
}

function recoil(i: PoseInput, p: Pose): void {
  const u = i.u
  if (HORSE(i.type)) {
    // pisou: as patas da frente batem e voltam
    add(p, 'body', { x: kf(u, [[0, 0.3], [0.35, -0.12], [1, 0]]) })
    add(p, 'legFR', { x: kf(u, [[0, 0.35], [0.3, -0.5], [1, 0]]) })
    add(p, 'legFL', { x: kf(u, [[0, 0.3], [0.3, -0.4], [1, 0]]) })
    add(p, 'head', { x: kf(u, [[0, 0.25], [0.4, -0.25], [1, 0]]) })
    return
  }
  add(p, 'body', { x: kf(u, [[0, 0.42], [0.25, -0.2], [1, 0]]), pz: kf(u, [[0, 0], [0.25, -0.08], [1, 0]]) })
  add(p, 'armR', { x: kf(u, [[0, -1.35], [1, 0]]) })
  add(p, 'armL', { x: kf(u, [[0, -1.35], [1, 0]]) })
}

function attack(i: PoseInput, p: Pose): void {
  const u = i.u
  switch (i.style) {
    case 'espada':
      // ergue a espada por cima da cabeça e desce com tudo dando um passo à frente
      add(p, 'armR', { x: kf(u, [[0, 0], [0.3, -2.55], [0.42, -0.45], [0.66, -0.45], [1, 0]]) })
      add(p, 'weapon', { x: kf(u, [[0, 0], [0.3, -0.35], [0.42, 0.55], [0.66, 0.55], [1, 0]]) })
      add(p, 'armL', { x: kf(u, [[0, 0], [0.3, -0.7], [0.42, 0.25], [1, 0]]) })
      add(p, 'body', {
        x: kf(u, [[0, 0], [0.3, -0.2], [0.42, 0.34], [0.66, 0.26], [1, 0]]),
        pz: kf(u, [[0, 0], [0.3, -0.04], [0.42, 0.12], [0.66, 0.12], [1, 0]]),
        y: kf(u, [[0, 0], [0.3, 0.25], [0.42, -0.15], [1, 0]])
      })
      add(p, 'legR', { x: kf(u, [[0, 0], [0.3, 0.2], [0.42, -0.55], [0.66, -0.55], [1, 0]]) })
      add(p, 'legL', { x: kf(u, [[0, 0], [0.42, 0.35], [0.66, 0.35], [1, 0]]) })
      return
    case 'martelo':
      // martelo com as duas mãos, de cima para baixo
      for (const [arm, side] of [['armR', 1], ['armL', -1]] as const) {
        add(p, arm, { x: kf(u, [[0, 0], [0.45, -2.95], [0.6, -0.75], [0.82, -0.75], [1, 0]]), z: side * kf(u, [[0, 0], [0.45, 0.3], [0.6, 0.35], [0.82, 0.35], [1, 0]]) })
      }
      add(p, 'body', {
        x: kf(u, [[0, 0], [0.45, -0.28], [0.6, 0.38], [0.82, 0.3], [1, 0]]),
        py: kf(u, [[0, 0], [0.45, 0.04], [0.6, -0.05], [0.82, -0.04], [1, 0]])
      })
      add(p, 'head', { x: kf(u, [[0, 0], [0.45, -0.25], [0.6, 0.2], [1, 0]]) })
      return
    case 'raio':
      // levanta o cajado, a bola de luz cresce e ele aponta para a vítima
      add(p, 'armR', { x: kf(u, [[0, 0], [0.33, -2.7], [0.45, -1.45], [0.75, -1.45], [1, 0]]) })
      add(p, 'armL', { x: kf(u, [[0, 0], [0.33, -1.3], [0.45, -0.9], [1, 0]]), z: kf(u, [[0, 0], [0.33, 0.5], [1, 0]]) })
      add(p, 'body', { x: kf(u, [[0, 0], [0.33, -0.18], [0.45, 0.18], [0.75, 0.12], [1, 0]]), py: kf(u, [[0, 0], [0.33, 0.04], [0.5, 0], [1, 0]]) })
      add(p, 'head', { x: kf(u, [[0, 0], [0.33, -0.3], [0.45, 0.1], [1, 0]]) })
      return
    case 'danca':
      // dança: duas voltas flutuando com as espadas abertas, cruza as duas no alto e corta em X
      add(p, 'body', {
        y: kf(u, [[0, 0], [0.48, Math.PI * 4]]),
        py: kf(u, [[0, 0], [0.2, 0.08], [0.5, 0.1], [0.62, 0.06], [0.72, 0], [1, 0]]),
        x: kf(u, [[0, 0], [0.5, -0.08], [0.6, -0.2], [0.72, 0.32], [0.86, 0.25], [1, 0]])
      })
      for (const [arm, side] of [['armR', -1], ['armL', 1]] as const) {
        add(p, arm, {
          z: side * kf(u, [[0, 0], [0.15, 1.35], [0.48, 1.35], [0.6, 0.35], [0.72, -0.5], [0.86, -0.5], [1, 0]]),
          x: kf(u, [[0, 0], [0.15, -0.2], [0.48, -0.2], [0.6, -2.7], [0.72, -1.3], [0.86, -1.3], [1, 0]])
        })
      }
      add(p, 'head', { x: kf(u, [[0, 0], [0.48, -0.15], [0.6, -0.3], [0.72, 0.15], [1, 0]]) })
      return
    default:
      return
  }
}

export function poseOf(i: PoseInput): Pose {
  const p: Pose = {}
  switch (i.act) {
    case 'stand':
      idle(i, p)
      break
    case 'walk':
      gait(i, p, false)
      break
    case 'run':
      gait(i, p, true)
      break
    case 'leap':
      leap(i, p)
      break
    case 'windup':
      windup(i, p)
      break
    case 'recoil':
      recoil(i, p)
      break
    case 'attack':
      attack(i, p)
      break
    case 'cower':
      idle({ ...i, mood: 'calm' }, p)
      tremble(i, p, Math.min(1, i.u * 4))
      break
  }
  return p
}
