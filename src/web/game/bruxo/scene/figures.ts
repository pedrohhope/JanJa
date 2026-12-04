/**
 * Os bonecos do Xadrez de bruxo, montados em código com formas simples (caixa, cilindro, cone) e
 * sombreado chapado, como estátuas de pedra com olhos acesos. Cada um tem juntas (`JointName`) que
 * as poses de `poses.ts` giram, e as partes (`parts`) viram os cacos quando a peça é capturada.
 *
 * Todos olham para +z; a direita do boneco fica em -x. A casa mede 1; o pé fica em y = 0.
 *   peão: guerreiro de espada e escudo   cavalo: cavalo de pedra   bispo: bruxo de chapéu e cajado
 *   torre: torre que anda, de punhos     dama: feiticeira de coroa  rei: rei de manto e martelo
 */
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  type BufferGeometry,
  type Material,
  type Object3D
} from 'three'
import { colorOf, typeOf } from '../../../../shared/games/chess/rules'
import type { JointName } from './poses'

export interface Figure {
  piece: string
  root: Group
  joints: Partial<Record<JointName, Object3D>>
  /** rotação e posição de descanso de cada junta (a pose soma em cima) */
  rest: Map<Object3D, { x: number; y: number; z: number; px: number; py: number; pz: number }>
  /** partes que voam quando a peça se despedaça */
  parts: Mesh[]
  /** a base redonda: esfarela em lascas em vez de voar inteira */
  base: Mesh[]
  eyes: Mesh[]
  /** ponta do cajado ou da varinha (de onde sai a magia); null nos outros */
  tip: Object3D | null
  height: number
}

interface SideMats {
  stone: Material
  trim: Material
  metal: Material
  cloth: Material
  accent: Material
  eye: MeshBasicMaterial
  orb: MeshBasicMaterial
}

const SIDES = {
  w: { stone: '#EFE6D6', trim: '#B7A99A', metal: '#D9D3CA', cloth: '#C29A55', accent: '#FFC94A', eye: '#FFC94A', orb: '#FFE6A0' },
  b: { stone: '#43352D', trim: '#241B16', metal: '#857A71', cloth: '#7A2E2A', accent: '#C9503F', eye: '#FF7A6B', orb: '#FF9A7E' }
}

/** Geometrias e materiais divididos por todos os bonecos de uma cena. */
export class Kit {
  private geos = new Map<string, BufferGeometry>()
  readonly mats: Record<'w' | 'b', SideMats>
  constructor() {
    const std = (c: string, rough = 0.78, metal = 0) => new MeshStandardMaterial({ color: new Color(c), roughness: rough, metalness: metal, flatShading: true })
    const side = (s: (typeof SIDES)['w']): SideMats => ({
      stone: std(s.stone),
      trim: std(s.trim),
      metal: std(s.metal, 0.38, 0.35),
      cloth: std(s.cloth, 0.9),
      accent: std(s.accent, 0.45, 0.25),
      eye: new MeshBasicMaterial({ color: s.eye, toneMapped: false }),
      orb: new MeshBasicMaterial({ color: s.orb, toneMapped: false })
    })
    this.mats = { w: side(SIDES.w), b: side(SIDES.b) }
  }
  private get(key: string, make: () => BufferGeometry): BufferGeometry {
    let g = this.geos.get(key)
    if (!g) {
      g = make()
      g.computeBoundingSphere()
      this.geos.set(key, g)
    }
    return g
  }
  box = (w: number, h: number, d: number) => this.get(`b${w},${h},${d}`, () => new BoxGeometry(w, h, d))
  cyl = (rt: number, rb: number, h: number, seg = 8) => this.get(`c${rt},${rb},${h},${seg}`, () => new CylinderGeometry(rt, rb, h, seg))
  cone = (r: number, h: number, seg = 8) => this.get(`k${r},${h},${seg}`, () => new ConeGeometry(r, h, seg))
  ball = (r: number, detail = 1) => this.get(`i${r},${detail}`, () => new IcosahedronGeometry(r, detail))
  gem = (r: number) => this.get(`o${r}`, () => new OctahedronGeometry(r))
  dispose(): void {
    for (const g of this.geos.values()) g.dispose()
    this.geos.clear()
    for (const s of Object.values(this.mats)) for (const m of Object.values(s)) m.dispose()
  }
}

class Builder {
  fig: Figure
  constructor(
    readonly kit: Kit,
    piece: string,
    readonly m: SideMats
  ) {
    this.fig = { piece, root: new Group(), joints: {}, rest: new Map(), parts: [], base: [], eyes: [], tip: null, height: 1 }
  }
  joint(name: JointName | null, parent: Object3D, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Group {
    const g = new Group()
    g.position.set(x, y, z)
    g.rotation.set(rx, ry, rz)
    parent.add(g)
    if (name) {
      this.fig.joints[name] = g
      this.fig.rest.set(g, { x: rx, y: ry, z: rz, px: x, py: y, pz: z })
    }
    return g
  }
  part(parent: Object3D, geo: BufferGeometry, mat: Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Mesh {
    const m = new Mesh(geo, mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    this.fig.parts.push(m)
    return m
  }
  eyes(parent: Object3D, y: number, z: number, gap: number, size = 0.022): void {
    for (const s of [-1, 1]) {
      const e = new Mesh(this.kit.box(size, size, 0.012), this.m.eye)
      e.position.set(s * gap, y, z)
      parent.add(e)
      this.fig.eyes.push(e)
      this.fig.parts.push(e)
    }
  }
  base(): void {
    const k = this.kit
    this.fig.base.push(this.part(this.fig.root, k.cyl(0.29, 0.32, 0.07, 12), this.m.trim, 0, 0.035, 0))
    this.fig.base.push(this.part(this.fig.root, k.cyl(0.26, 0.28, 0.03, 12), this.m.stone, 0, 0.085, 0))
  }
}

// ---------- cada peça ----------

function pawn(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  for (const s of [-1, 1]) {
    const leg = b.joint(s < 0 ? 'legR' : 'legL', fig.root, s * 0.065, 0.31, 0)
    b.part(leg, k.box(0.08, 0.2, 0.09), m.stone, 0, -0.1, 0)
    b.part(leg, k.box(0.09, 0.05, 0.12), m.trim, 0, -0.19, 0.015)
  }
  const body = b.joint('body', fig.root, 0, 0.3, 0)
  b.part(body, k.cyl(0.13, 0.11, 0.24, 7), m.stone, 0, 0.12, 0)
  b.part(body, k.cyl(0.118, 0.118, 0.035, 7), m.trim, 0, 0.015, 0)
  b.part(body, k.box(0.16, 0.12, 0.03), m.metal, 0, 0.15, 0.105)
  const head = b.joint('head', body, 0, 0.26, 0)
  b.part(head, k.ball(0.085), m.stone, 0, 0.07, 0)
  // capacete com crista
  b.part(head, k.cyl(0.095, 0.1, 0.07, 8), m.metal, 0, 0.115, 0)
  b.part(head, k.box(0.022, 0.06, 0.15), m.accent, 0, 0.17, -0.01)
  b.part(head, k.box(0.11, 0.02, 0.025), m.metal, 0, 0.075, 0.078)
  b.eyes(head, 0.06, 0.08, 0.03)
  // braço da espada
  const armR = b.joint('armR', body, -0.16, 0.22, 0, -0.35, 0, -0.12)
  b.part(armR, k.box(0.065, 0.2, 0.07), m.stone, 0, -0.09, 0)
  b.part(armR, k.ball(0.04, 0), m.trim, 0, -0.2, 0)
  const sword = b.joint('weapon', armR, 0, -0.2, 0, -0.55)
  b.part(sword, k.box(0.026, 0.026, 0.09), m.trim, 0, 0, 0)
  b.part(sword, k.box(0.13, 0.026, 0.026), m.accent, 0, 0, 0.05)
  b.part(sword, k.box(0.04, 0.012, 0.32), m.metal, 0, 0, 0.22)
  b.part(sword, k.box(0.024, 0.012, 0.05), m.metal, 0, 0, 0.395)
  // braço do escudo
  const armL = b.joint('armL', body, 0.16, 0.22, 0, -0.3, 0, 0.18)
  b.part(armL, k.box(0.065, 0.2, 0.07), m.stone, 0, -0.09, 0)
  b.part(armL, k.cyl(0.13, 0.13, 0.03, 10), m.accent, 0.045, -0.13, 0.04, 0, 0, Math.PI / 2)
  b.part(armL, k.cyl(0.04, 0.04, 0.04, 6), m.metal, 0.065, -0.13, 0.04, 0, 0, Math.PI / 2)
  fig.height = 0.78
}

function knight(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  const body = b.joint('body', fig.root, 0, 0.42, 0)
  b.part(body, k.box(0.2, 0.21, 0.44), m.stone, 0, 0, 0)
  b.part(body, k.box(0.21, 0.05, 0.2), m.cloth, 0, 0.11, -0.02)
  for (const [name, x, z] of [
    ['legFR', -0.065, 0.15],
    ['legFL', 0.065, 0.15],
    ['legBR', -0.065, -0.15],
    ['legBL', 0.065, -0.15]
  ] as const) {
    const leg = b.joint(name, body, x, -0.06, z)
    b.part(leg, k.box(0.06, 0.27, 0.07), m.stone, 0, -0.13, 0)
    b.part(leg, k.box(0.07, 0.05, 0.08), m.trim, 0, -0.27, 0)
  }
  // pescoço e cabeça (a junta da cabeça pega o pescoço todo); a cara aponta para a frente e para baixo
  const head = b.joint('head', body, 0, 0.07, 0.17, 0.5)
  b.part(head, k.box(0.12, 0.25, 0.15), m.stone, 0, 0.11, 0)
  b.part(head, k.box(0.035, 0.26, 0.06), m.trim, 0, 0.12, -0.085)
  const face = b.joint(null, head, 0, 0.23, 0.02, 0.25)
  b.part(face, k.box(0.125, 0.13, 0.25), m.stone, 0, 0.01, 0.07)
  b.part(face, k.box(0.105, 0.1, 0.08), m.trim, 0, -0.005, 0.2)
  b.part(face, k.cone(0.028, 0.08, 4), m.stone, -0.04, 0.1, -0.03, -0.5)
  b.part(face, k.cone(0.028, 0.08, 4), m.stone, 0.04, 0.1, -0.03, -0.5)
  for (const s of [-1, 1]) {
    const e = new Mesh(k.box(0.012, 0.025, 0.03), m.eye)
    e.position.set(s * 0.066, 0.04, 0.05)
    face.add(e)
    fig.eyes.push(e)
    fig.parts.push(e)
  }
  b.part(body, k.box(0.05, 0.16, 0.05), m.trim, 0, -0.02, -0.23, -0.5)
  fig.height = 0.85
}

function bishop(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  const body = b.joint('body', fig.root, 0, 0.1, 0)
  b.part(body, k.cyl(0.1, 0.21, 0.46, 8), m.stone, 0, 0.23, 0)
  b.part(body, k.cyl(0.115, 0.115, 0.04, 8), m.cloth, 0, 0.3, 0)
  const head = b.joint('head', body, 0, 0.48, 0)
  b.part(head, k.ball(0.08), m.stone, 0, 0.04, 0)
  b.part(head, k.cone(0.065, 0.16, 6), m.trim, 0, -0.04, 0.05, Math.PI + 0.25)
  // chapéu de bruxo com a ponta caída para trás
  b.part(head, k.cyl(0.15, 0.15, 0.018, 10), m.cloth, 0, 0.1, 0)
  b.part(head, k.cone(0.095, 0.2, 8), m.cloth, 0, 0.2, -0.01)
  b.part(head, k.cone(0.045, 0.14, 6), m.cloth, 0, 0.32, -0.05, -0.55)
  b.part(head, k.cyl(0.098, 0.098, 0.025, 8), m.accent, 0, 0.12, 0)
  b.eyes(head, 0.05, 0.07, 0.03, 0.02)
  const armR = b.joint('armR', body, -0.12, 0.42, 0, -0.25, 0, -0.18)
  b.part(armR, k.cyl(0.04, 0.06, 0.2, 6), m.stone, 0, -0.09, 0)
  const staff = b.joint('weapon', armR, 0, -0.19, 0.01)
  b.part(staff, k.cyl(0.014, 0.014, 0.82, 5), m.trim, 0, 0.18, 0)
  b.part(staff, k.cyl(0.03, 0.03, 0.04, 6), m.accent, 0, 0.56, 0)
  const tip = b.joint(null, staff, 0, 0.62, 0)
  const orb = new Mesh(k.ball(0.05), m.orb)
  tip.add(orb)
  fig.parts.push(orb)
  fig.tip = tip
  const armL = b.joint('armL', body, 0.12, 0.42, 0, -0.15, 0, 0.18)
  b.part(armL, k.cyl(0.04, 0.06, 0.2, 6), m.stone, 0, -0.09, 0)
  fig.height = 1.05
}

function rook(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  for (const s of [-1, 1]) {
    const leg = b.joint(s < 0 ? 'legR' : 'legL', fig.root, s * 0.1, 0.19, 0)
    b.part(leg, k.box(0.12, 0.12, 0.15), m.trim, 0, -0.05, 0.01)
  }
  const body = b.joint('body', fig.root, 0, 0.17, 0)
  b.part(body, k.cyl(0.21, 0.23, 0.5, 8), m.stone, 0, 0.25, 0)
  b.part(body, k.cyl(0.235, 0.235, 0.045, 8), m.trim, 0, 0.04, 0)
  b.part(body, k.cyl(0.245, 0.225, 0.06, 8), m.trim, 0, 0.5, 0)
  // ameias (a "cabeça" da torre)
  const head = b.joint('head', body, 0, 0.53, 0)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6
    b.part(head, k.box(0.1, 0.1, 0.075), m.stone, Math.sin(a) * 0.19, 0.06, Math.cos(a) * 0.19, 0, a)
  }
  // os olhos são uma fresta acesa
  const slit = new Mesh(k.box(0.15, 0.028, 0.02), m.eye)
  slit.position.set(0, 0.4, 0.215)
  body.add(slit)
  fig.eyes.push(slit)
  fig.parts.push(slit)
  b.part(body, k.box(0.06, 0.1, 0.02), m.trim, 0, 0.22, 0.225)
  for (const s of [-1, 1]) {
    const arm = b.joint(s < 0 ? 'armR' : 'armL', body, s * 0.27, 0.36, 0, -0.1, 0, s * -0.15)
    b.part(arm, k.box(0.1, 0.18, 0.1), m.stone, 0, -0.08, 0)
    b.part(arm, k.box(0.15, 0.13, 0.15), m.trim, 0, -0.22, 0)
  }
  fig.height = 0.95
}

function queen(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  const body = b.joint('body', fig.root, 0, 0.1, 0)
  b.part(body, k.cyl(0.09, 0.24, 0.5, 10), m.stone, 0, 0.25, 0)
  b.part(body, k.cyl(0.25, 0.25, 0.035, 10), m.cloth, 0, 0.02, 0)
  b.part(body, k.cyl(0.11, 0.08, 0.2, 8), m.stone, 0, 0.58, 0)
  b.part(body, k.cyl(0.13, 0.1, 0.04, 8), m.accent, 0, 0.68, 0)
  const head = b.joint('head', body, 0, 0.7, 0)
  b.part(head, k.ball(0.08), m.stone, 0, 0.07, 0)
  b.part(head, k.ball(0.075, 0), m.cloth, 0, 0.065, -0.035)
  // coroa de pontas
  b.part(head, k.cyl(0.085, 0.075, 0.045, 10), m.accent, 0, 0.15, 0)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    b.part(head, k.cone(0.022, 0.07, 4), m.accent, Math.sin(a) * 0.072, 0.2, Math.cos(a) * 0.072)
  }
  b.part(head, k.gem(0.026), m.orb, 0, 0.15, 0.085)
  b.eyes(head, 0.07, 0.075, 0.028, 0.02)
  for (const s of [-1, 1]) {
    const arm = b.joint(s < 0 ? 'armR' : 'armL', body, s * 0.13, 0.64, 0, -0.2, 0, s * -0.2)
    b.part(arm, k.cyl(0.03, 0.04, 0.22, 6), m.stone, 0, -0.1, 0)
    if (s < 0) {
      const wand = b.joint('weapon', arm, 0, -0.21, 0.02, -1.2)
      b.part(wand, k.cyl(0.012, 0.012, 0.22, 5), m.accent, 0, 0.1, 0)
      const tip = b.joint(null, wand, 0, 0.23, 0)
      const star = new Mesh(k.gem(0.04), m.orb)
      tip.add(star)
      fig.parts.push(star)
      fig.tip = tip
    }
  }
  fig.height = 1.2
}

function king(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  const body = b.joint('body', fig.root, 0, 0.1, 0)
  b.part(body, k.cyl(0.14, 0.23, 0.56, 8), m.stone, 0, 0.28, 0)
  b.part(body, k.box(0.3, 0.56, 0.04), m.cloth, 0, 0.3, -0.17, 0.12)
  b.part(body, k.cyl(0.15, 0.15, 0.04, 8), m.accent, 0, 0.36, 0)
  b.part(body, k.cyl(0.17, 0.14, 0.14, 8), m.stone, 0, 0.62, 0)
  const head = b.joint('head', body, 0, 0.7, 0)
  b.part(head, k.ball(0.09), m.stone, 0, 0.07, 0)
  b.part(head, k.cone(0.075, 0.17, 6), m.trim, 0, -0.03, 0.055, Math.PI + 0.3)
  // coroa com a cruz
  b.part(head, k.cyl(0.1, 0.09, 0.07, 8), m.accent, 0, 0.17, 0)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    b.part(head, k.cone(0.025, 0.06, 4), m.accent, Math.sin(a) * 0.085, 0.23, Math.cos(a) * 0.085)
  }
  b.part(head, k.box(0.03, 0.12, 0.03), m.accent, 0, 0.28, 0)
  b.part(head, k.box(0.09, 0.03, 0.03), m.accent, 0, 0.3, 0)
  b.eyes(head, 0.075, 0.083, 0.032)
  const armR = b.joint('armR', body, -0.19, 0.64, 0, -0.2, 0, -0.3)
  b.part(armR, k.box(0.08, 0.22, 0.08), m.stone, 0, -0.1, 0)
  // o martelo pendurado na mão direita
  const hammer = b.joint('weapon', armR, 0, -0.21, 0, 0.15)
  b.part(hammer, k.cyl(0.018, 0.018, 0.42, 5), m.trim, 0, -0.17, 0)
  b.part(hammer, k.box(0.22, 0.12, 0.12), m.metal, 0, -0.4, 0)
  b.part(hammer, k.box(0.05, 0.13, 0.13), m.accent, 0, -0.4, 0)
  const armL = b.joint('armL', body, 0.19, 0.64, 0, -0.2, 0, 0.3)
  b.part(armL, k.box(0.08, 0.22, 0.08), m.stone, 0, -0.1, 0)
  fig.height = 1.3
}

const BUILD = { p: pawn, n: knight, b: bishop, r: rook, q: queen, k: king }

export function buildFigure(kit: Kit, piece: string): Figure {
  const side = colorOf(piece) === 'w' ? 'w' : 'b'
  const b = new Builder(kit, piece, kit.mats[side])
  BUILD[typeOf(piece)](b)
  return b.fig
}

/** Volta as juntas para o descanso e aplica a pose. */
export function applyPose(fig: Figure, pose: Partial<Record<JointName, { x?: number; y?: number; z?: number; py?: number; pz?: number }>>): void {
  for (const [j, r] of fig.rest) {
    j.rotation.set(r.x, r.y, r.z)
    j.position.set(r.px, r.py, r.pz)
  }
  for (const name of Object.keys(pose) as JointName[]) {
    const j = fig.joints[name]
    const v = pose[name]
    if (!j || !v) continue
    j.rotation.x += v.x ?? 0
    j.rotation.y += v.y ?? 0
    j.rotation.z += v.z ?? 0
    j.position.y += v.py ?? 0
    j.position.z += v.pz ?? 0
  }
}
