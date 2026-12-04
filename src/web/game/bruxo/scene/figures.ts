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
  CapsuleGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
  type Material,
  type Object3D
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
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

export interface SideMats {
  /** placas de armadura (aço) */
  armor: Material
  /** cota de malha */
  mail: Material
  /** couro (cinto, punho, bainha) */
  leather: Material
  /** madeira (cajado) */
  wood: Material
  /** cabelo e barba */
  hair: Material
  /** véu fantasma: translúcido, um pouco aceso */
  veil: Material
  stone: Material
  trim: Material
  metal: Material
  cloth: Material
  accent: Material
  eye: MeshBasicMaterial
  orb: MeshBasicMaterial
}

const SIDES = {
  w: { armor: '#E2DDD4', mail: '#A49E95', leather: '#7A5A3E', wood: '#9A6A40', hair: '#E4DFD8', veil: '#F6EEDC', stone: '#EFE6D6', trim: '#B7A99A', metal: '#D9D3CA', cloth: '#C29A55', accent: '#FFC94A', eye: '#FFC94A', orb: '#FFE6A0' },
  b: { armor: '#544A44', mail: '#2E2825', leather: '#3A2A20', wood: '#4A2E1E', hair: '#7A706A', veil: '#B0707E', stone: '#43352D', trim: '#241B16', metal: '#857A71', cloth: '#7A2E2A', accent: '#C9503F', eye: '#FF7A6B', orb: '#FF9A7E' }
}

/** Os materiais do visual 8 bits: pedra pintada, sombreado chapado. */
export function pixelMats(): Record<'w' | 'b', SideMats> {
  const std = (c: string, rough = 0.78, metal = 0) => new MeshStandardMaterial({ color: new Color(c), roughness: rough, metalness: metal, flatShading: true })
  const side = (s: (typeof SIDES)['w']): SideMats => ({
    armor: Object.assign(std(s.armor, 0.5, 0.3), { side: DoubleSide }),
    mail: std(s.mail, 0.8, 0.2),
    leather: std(s.leather, 0.9),
    wood: std(s.wood, 0.85),
    hair: std(s.hair, 0.95),
    veil: Object.assign(std(s.veil, 0.9), { transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide }),
    stone: std(s.stone),
    trim: std(s.trim),
    metal: std(s.metal, 0.38, 0.35),
    cloth: std(s.cloth, 0.9),
    accent: std(s.accent, 0.45, 0.25),
    eye: new MeshBasicMaterial({ color: s.eye, toneMapped: false }),
    orb: new MeshBasicMaterial({ color: s.orb, toneMapped: false })
  })
  return { w: side(SIDES.w), b: side(SIDES.b) }
}

/**
 * Geometrias e materiais divididos por todos os bonecos de uma cena. `smooth` (visual realista): as
 * mesmas formas com muito mais lados, esferas lisas e caixas de borda arredondada.
 */
export class Kit {
  private geos = new Map<string, BufferGeometry>()
  readonly mats: Record<'w' | 'b', SideMats>
  readonly smooth: boolean
  constructor(opts: { mats?: Record<'w' | 'b', SideMats>; smooth?: boolean } = {}) {
    this.mats = opts.mats ?? pixelMats()
    this.smooth = !!opts.smooth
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
  box = (w: number, h: number, d: number) =>
    this.get(`b${w},${h},${d}`, () => {
      if (!this.smooth) return new BoxGeometry(w, h, d)
      // braço e perna (comprido em pé e de seção quase quadrada): cápsula, como membro de estátua;
      // pano e placa (finos de um lado) continuam caixa
      if (h > 1.8 * Math.max(w, d) && Math.max(w, d) < 1.6 * Math.min(w, d)) {
        const r = Math.min(w, d) / 2
        return new CapsuleGeometry(r, Math.max(0.001, h - 2 * r), 6, 20, 1)
      }
      return new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.22)
    })
  cyl = (rt: number, rb: number, h: number, seg = 8) =>
    this.get(`c${rt},${rb},${h},${seg}`, () => (this.smooth ? turned(rt, rb, h, Math.max(32, seg * 3)) : new CylinderGeometry(rt, rb, h, seg)))
  cone = (r: number, h: number, seg = 8) => this.get(`k${r},${h},${seg}`, () => new ConeGeometry(r, h, this.smooth ? Math.max(24, seg * 3) : seg))
  ball = (r: number, detail = 1) => this.get(`i${r},${detail}`, () => (this.smooth ? new SphereGeometry(r, 28, 20) : new IcosahedronGeometry(r, detail)))
  gem = (r: number) => this.get(`o${r}`, () => new OctahedronGeometry(r))
  /** calota de esfera (ombreira, joelheira): `frac` = quanto da esfera, de cima para baixo */
  dome = (r: number, frac = 0.5) =>
    this.get(`d${r},${frac}`, () => new SphereGeometry(r, this.smooth ? 28 : 8, this.smooth ? 14 : 3, 0, Math.PI * 2, 0, Math.PI * frac))
  /** anel (friso, cinto) deitado no plano xz */
  ring = (R: number, r: number) =>
    this.get(`t${R},${r}`, () => new TorusGeometry(R, r, this.smooth ? 10 : 3, this.smooth ? 40 : 8).rotateX(Math.PI / 2))
  /** peça torneada pelo perfil [raio, altura] (elmo, peitoral); `arc` = só um pedaço da volta, [início, tamanho] */
  lathe = (key: string, pts: readonly (readonly [number, number])[], seg = 8, arc?: readonly [number, number]) =>
    this.get(`l${key}`, () => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), this.smooth ? Math.max(36, seg * 4) : seg, arc?.[0] ?? 0, arc?.[1] ?? Math.PI * 2))
  /**
   * Manto com dobras: torneado pelo perfil e ondulado em volta (`folds` dobras), mais fundo perto da barra.
   * `arc` deixa uma abertura (capa aberta na frente).
   */
  robe = (key: string, pts: readonly (readonly [number, number])[], folds: number, amp: number, arc?: readonly [number, number]) =>
    this.get(`r${key}`, () => {
      const seg = this.smooth ? Math.max(64, folds * 8) : folds * 2
      const g = new LatheGeometry(
        pts.map(([r, y]) => new Vector2(r, y)),
        seg,
        arc?.[0] ?? 0,
        arc?.[1] ?? Math.PI * 2
      )
      const pos = g.getAttribute('position')
      const y0 = Math.min(...pts.map((p) => p[1]))
      const y1 = Math.max(...pts.map((p) => p[1]))
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const z = pos.getZ(i)
        const t = 1 - (pos.getY(i) - y0) / (y1 - y0 || 1)
        const k = 1 + amp * (0.25 + 0.75 * t) * Math.sin(folds * Math.atan2(x, z))
        pos.setX(i, x * k)
        pos.setZ(i, z * k)
      }
      g.computeVertexNormals()
      return g
    })
  /** contorno extrudado com borda boleada (escudo), centrado na espessura */
  plate = (key: string, shape: () => Shape, depth: number) =>
    this.get(`p${key}`, () => {
      const bevel = this.smooth ? depth * 0.4 : 0
      const g = new ExtrudeGeometry(shape(), { depth, bevelEnabled: this.smooth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: this.smooth ? 18 : 4 })
      g.translate(0, 0, -depth / 2)
      return g
    })
  /** geometria já juntada de uma figura (fica em cache: toda peça igual divide a mesma) */
  merged = (key: string, make: () => BufferGeometry) => this.get(`m${key}`, make)
  dispose(): void {
    for (const g of this.geos.values()) g.dispose()
    this.geos.clear()
    for (const s of Object.values(this.mats)) for (const m of Object.values(s)) m.dispose()
  }
}

/**
 * Cilindro "torneado" do visual realista: borda boleada em cima e embaixo e, se for alto (tronco, manto),
 * a lateral levemente estufada. Mesmo tamanho e centro do CylinderGeometry que ele troca.
 */
function turned(rt: number, rb: number, h: number, seg: number): LatheGeometry {
  const b = Math.min(0.3 * Math.min(rt, rb) || 0.004, 0.18 * h, 0.022)
  const bulge = h > 1.2 * Math.max(rt, rb) ? 0.07 * Math.max(rt, rb) : 0
  const pts: Vector2[] = [new Vector2(0, -h / 2)]
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    for (let i = 0; i <= 3; i++) {
      const a = a0 + ((a1 - a0) * i) / 3
      pts.push(new Vector2(Math.max(0, cx + Math.cos(a) * b), cy + Math.sin(a) * b))
    }
  }
  arc(rb - b, -h / 2 + b, -Math.PI / 2, 0)
  const n = 8
  for (let i = 1; i < n; i++) {
    const t = i / n
    const y = -h / 2 + b + (h - 2 * b) * t
    pts.push(new Vector2(rb + (rt - rb) * t + bulge * Math.sin(Math.PI * t), y))
  }
  arc(rt - b, h / 2 - b, 0, Math.PI / 2)
  pts.push(new Vector2(0, h / 2))
  return new LatheGeometry(pts, seg)
}

/** tamanho de cada peça (o peão de armadura ficou maior: as outras crescem junto para não empatar) */
const SCALE = { p: 1, n: 1.15, b: 1.12, r: 1.1, q: 1.12, k: 1.12 }

class Builder {
  fig: Figure
  /** onde as partes entram: dentro da raiz, com a escala da peça (a raiz fica livre para a promoção) */
  root = new Group()
  constructor(
    readonly kit: Kit,
    piece: string,
    readonly m: SideMats
  ) {
    this.fig = { piece, root: new Group(), joints: {}, rest: new Map(), parts: [], base: [], eyes: [], tip: null, height: 1 }
    this.fig.root.add(this.root)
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
    this.fig.base.push(this.part(this.root, k.cyl(0.29, 0.32, 0.07, 12), this.m.trim, 0, 0.035, 0))
    this.fig.base.push(this.part(this.root, k.cyl(0.26, 0.28, 0.03, 12), this.m.stone, 0, 0.085, 0))
  }
}

// ---------- cada peça ----------

/** contorno do escudo de cavaleiro (heater): topo reto, laterais curvas até a ponta */
function heater(): Shape {
  const sh = new Shape()
  sh.moveTo(-0.13, 0.15)
  sh.lineTo(0.13, 0.15)
  sh.quadraticCurveTo(0.135, -0.05, 0, -0.185)
  sh.quadraticCurveTo(-0.135, -0.05, -0.13, 0.15)
  return sh
}

/**
 * Peão: cavaleiro de armadura de placas completa. Elmo fechado (com cruz de reforço, fresta acesa e furos
 * de respiro) e penacho; gorjal; peitoral abaulado com quilha e friso; cinto com fivela, saia de malha,
 * tabardo com a faixa da casa e capa; ombreiras em lâminas, braçais, cotoveleiras com aba e manoplas;
 * coxotes, joelheiras com aba, grevas e sapatos de lâminas. Espada longa com pomo, punho de couro, guarda
 * e canaleta; escudo heráldico com borda e cruz; bainha na cintura.
 */
function pawn(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  // ---------- pernas (o quadril fica a 0,40; o pé no topo da base, a 0,10) ----------
  for (const s of [-1, 1]) {
    const leg = b.joint(s < 0 ? 'legR' : 'legL', b.root, s * 0.072, 0.4, 0)
    b.part(leg, k.box(0.085, 0.05, 0.085), m.mail, 0, -0.02, 0)
    b.part(leg, k.cyl(0.056, 0.047, 0.12, 8), m.armor, 0, -0.08, 0.004)
    b.part(leg, k.ring(0.054, 0.006), m.accent, 0, -0.025, 0.004)
    // joelheira com a aba de fora
    b.part(leg, k.dome(0.047, 0.55), m.armor, 0, -0.15, 0.014, Math.PI / 2 - 0.2)
    b.part(leg, k.ball(0.042), m.armor, 0, -0.15, 0)
    b.part(leg, k.cyl(0.036, 0.036, 0.008, 10), m.accent, s * 0.042, -0.15, 0.008, 0, 0, Math.PI / 2)
    // greva e sapato de lâminas
    b.part(leg, k.cyl(0.045, 0.036, 0.11, 8), m.armor, 0, -0.215, 0)
    b.part(leg, k.ring(0.037, 0.005), m.accent, 0, -0.265, 0)
    b.part(leg, k.box(0.07, 0.032, 0.07), m.armor, 0, -0.284, 0.01)
    b.part(leg, k.box(0.064, 0.027, 0.035), m.armor, 0, -0.287, 0.055)
    b.part(leg, k.box(0.056, 0.023, 0.03), m.armor, 0, -0.29, 0.085)
    b.part(leg, k.box(0.036, 0.02, 0.025), m.armor, 0, -0.292, 0.108)
  }
  // ---------- tronco ----------
  const body = b.joint('body', b.root, 0, 0.4, 0)
  b.part(body, k.cyl(0.11, 0.15, 0.13, 10), m.mail, 0, -0.035, 0)
  // tabardo na frente e atrás, com a faixa da casa
  b.part(body, k.box(0.13, 0.18, 0.012), m.cloth, 0, -0.055, 0.128, -0.14)
  b.part(body, k.box(0.032, 0.18, 0.013), m.accent, 0, -0.055, 0.1295, -0.14)
  b.part(body, k.box(0.13, 0.18, 0.012), m.cloth, 0, -0.055, -0.128, 0.14)
  // escarcelas (placas dos quadris)
  for (const s of [-1, 1]) b.part(body, k.box(0.075, 0.08, 0.012), m.armor, s * 0.118, -0.025, 0.035, 0, s * 1.2, s * 0.28)
  // cinto, fivela e bainha
  const belt = b.part(body, k.ring(0.112, 0.014), m.leather, 0, 0.035, 0)
  belt.scale.set(1.08, 1, 0.9)
  b.part(body, k.box(0.036, 0.032, 0.014), m.accent, 0, 0.035, 0.112)
  b.part(body, k.cyl(0.017, 0.012, 0.27, 6), m.leather, 0.14, -0.09, -0.03, 0.35, 0, 0.18)
  b.part(body, k.cyl(0.019, 0.019, 0.025, 6), m.accent, 0.123, 0.03, 0.0, 0.35, 0, 0.18)
  // peitoral abaulado, com quilha no meio e friso dourado
  const chest = b.part(
    body,
    k.lathe('peitoral', [
      [0.104, 0.035],
      [0.108, 0.08],
      [0.125, 0.15],
      [0.138, 0.21],
      [0.133, 0.255],
      [0.105, 0.288],
      [0.075, 0.302]
    ]),
    m.armor,
    0,
    0,
    0
  )
  chest.scale.set(1.08, 1, 0.8)
  b.part(body, k.box(0.012, 0.19, 0.02), m.armor, 0, 0.165, 0.104)
  const band = b.part(body, k.ring(0.11, 0.007), m.accent, 0, 0.095, 0)
  band.scale.set(1.08, 1, 0.8)
  const band2 = b.part(body, k.ring(0.137, 0.006), m.accent, 0, 0.215, 0)
  band2.scale.set(1.08, 1, 0.8)
  // gorjal e capa
  b.part(body, k.cyl(0.072, 0.098, 0.05, 10), m.armor, 0, 0.31, 0)
  b.part(body, k.ring(0.09, 0.008), m.accent, 0, 0.292, 0)
  b.part(body, k.box(0.27, 0.34, 0.01), m.cloth, 0, 0.12, -0.14, 0.13)
  b.part(body, k.box(0.27, 0.02, 0.016), m.accent, 0, 0.29, -0.118)
  // ---------- cabeça: elmo fechado ----------
  const head = b.joint('head', body, 0, 0.335, 0)
  const helm = b.part(
    head,
    k.lathe('elmo', [
      [0.083, 0],
      [0.089, 0.04],
      [0.091, 0.1],
      [0.089, 0.13],
      [0.077, 0.158],
      [0.05, 0.18],
      [0, 0.188]
    ]),
    m.armor,
    0,
    0,
    0
  )
  helm.scale.set(1, 1, 1.06)
  b.part(head, k.ring(0.092, 0.007), m.accent, 0, 0.13, 0)
  b.part(head, k.ring(0.086, 0.007), m.accent, 0, 0.006, 0)
  // cruz de reforço na frente; a fresta dos olhos fica acesa
  b.part(head, k.box(0.018, 0.15, 0.012), m.accent, 0, 0.085, 0.094)
  for (const s of [-1, 1]) {
    const slit = new Mesh(k.box(0.05, 0.011, 0.012), m.eye)
    slit.position.set(s * 0.036, 0.108, 0.092)
    head.add(slit)
    fig.eyes.push(slit)
    fig.parts.push(slit)
  }
  // furos de respiro do lado direito
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) b.part(head, k.box(0.009, 0.009, 0.012), m.trim, -0.03 - j * 0.02, 0.06 - i * 0.017, 0.093 - j * 0.004)
  // penacho caindo para trás
  const plume: [number, number, number][] = [
    [0.2, 0.0, 0.03],
    [0.222, -0.03, 0.03],
    [0.233, -0.063, 0.027],
    [0.23, -0.097, 0.024],
    [0.214, -0.127, 0.02],
    [0.19, -0.15, 0.016]
  ]
  b.part(head, k.cyl(0.012, 0.016, 0.03, 6), m.accent, 0, 0.19, 0)
  for (const [y, z, r] of plume) b.part(head, k.ball(r), m.cloth, 0, y, z)
  // ---------- braços ----------
  for (const s of [-1, 1]) {
    const right = s < 0
    const arm = b.joint(right ? 'armR' : 'armL', body, s * 0.178, 0.27, 0, right ? -0.35 : -0.3, 0, s * (right ? 0.12 : 0.18))
    // ombreira em três lâminas
    for (let i = 0; i < 3; i++) {
      const d = b.part(arm, k.dome(0.072 - i * 0.007, 0.5), m.armor, s * 0.006 * i, 0.015 - i * 0.026, 0, 0, 0, -s * 0.35)
      d.scale.set(1, 0.75, 1)
    }
    b.part(arm, k.ring(0.07, 0.005), m.accent, 0, 0.012, 0, 0, 0, -s * 0.35)
    b.part(arm, k.cyl(0.034, 0.031, 0.1, 8), m.armor, 0, -0.075, 0)
    // cotoveleira com aba
    b.part(arm, k.ball(0.037), m.armor, 0, -0.135, 0)
    b.part(arm, k.cyl(0.034, 0.034, 0.008, 10), m.accent, s * 0.034, -0.135, -0.004, 0, 0, Math.PI / 2)
    b.part(arm, k.cyl(0.032, 0.027, 0.09, 8), m.armor, 0, -0.19, 0)
    // manopla
    b.part(arm, k.cyl(0.039, 0.03, 0.035, 8), m.armor, 0, -0.238, 0)
    b.part(arm, k.box(0.046, 0.05, 0.052), m.armor, 0, -0.268, 0.004)
    b.part(arm, k.box(0.04, 0.028, 0.036), m.leather, 0, -0.29, 0.02)
    if (right) {
      const sword = b.joint('weapon', arm, 0, -0.272, 0.004, -0.55)
      b.part(sword, k.cyl(0.013, 0.013, 0.09, 6), m.leather, 0, 0, -0.005, Math.PI / 2)
      b.part(sword, k.ring(0.014, 0.004), m.accent, 0, 0, -0.03, Math.PI / 2)
      b.part(sword, k.ball(0.022), m.accent, 0, 0, -0.06)
      b.part(sword, k.box(0.16, 0.022, 0.024), m.accent, 0, 0, 0.05)
      for (const q of [-1, 1]) b.part(sword, k.ball(0.015), m.accent, q * 0.08, 0, 0.05)
      b.part(sword, k.box(0.046, 0.011, 0.4), m.metal, 0, 0, 0.262)
      b.part(sword, k.box(0.012, 0.0125, 0.31), m.trim, 0, 0, 0.235)
      const tip = b.part(sword, k.cone(0.023, 0.075, 4), m.metal, 0, 0, 0.497, Math.PI / 2, Math.PI / 4)
      tip.scale.set(1, 1, 0.25)
    } else {
      // escudo heráldico de frente para fora (+x), com borda e a cruz da casa
      const shield = b.joint(null, arm, 0.052, -0.15, 0.03, 0, Math.PI / 2)
      const rim = b.part(shield, k.plate('escudo', heater, 0.014), m.accent, 0, 0, -0.004)
      rim.scale.set(1.07, 1.07, 1)
      b.part(shield, k.plate('escudo', heater, 0.014), m.cloth, 0, 0, 0.002)
      b.part(shield, k.box(0.036, 0.27, 0.008), m.accent, 0, -0.015, 0.014)
      b.part(shield, k.box(0.2, 0.036, 0.008), m.accent, 0, 0.065, 0.014)
      b.part(shield, k.box(0.03, 0.05, 0.03), m.leather, 0, 0, -0.022)
    }
  }
  fig.height = 0.97
}

/**
 * Cavalo: cavalo de guerra de estátua (mármore ou obsidiana), com anatomia (barril, peito e anca, pescoço
 * arqueado com crina em mechas, cabeça com focinho, narinas, queixada, orelhas e topete, pernas com joelho,
 * canela, boleto e casco) e o arreio de batalha: testeira de aço com ponta e penacho, cabeçada com freio e
 * rédeas, peitoral de aço com friso, manta, sela com arção e patilha, cilha, estribos, xairel em pregas
 * com a barra dourada e a cruz da casa, e a cauda longa ondulando.
 */
function knight(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  const body = b.joint('body', b.root, 0, 0.45, 0)
  // ---------- corpo: barril deitado (o perfil corre de trás para a frente), peito e anca ----------
  const barrel = b.part(
    body,
    k.lathe('barril', [
      [0, -0.235],
      [0.075, -0.23],
      [0.11, -0.19],
      [0.124, -0.1],
      [0.127, 0],
      [0.122, 0.1],
      [0.108, 0.17],
      [0.075, 0.215],
      [0, 0.235]
    ]),
    m.stone,
    0,
    0,
    0,
    Math.PI / 2
  )
  barrel.scale.set(0.88, 1, 1)
  const rump = b.part(body, k.ball(0.115), m.stone, 0, 0.02, -0.15)
  rump.scale.set(0.95, 0.92, 1)
  const chestBall = b.part(body, k.ball(0.105), m.stone, 0, 0.0, 0.15)
  chestBall.scale.set(0.9, 1, 0.9)
  // ---------- pernas (joelho, canela, boleto, casco); o casco toca a base ----------
  for (const [name, x, z] of [
    ['legFR', -0.058, 0.15],
    ['legFL', 0.058, 0.15],
    ['legBR', -0.058, -0.16],
    ['legBL', 0.058, -0.16]
  ] as const) {
    const back = z < 0
    const leg = b.joint(name, body, x, -0.04, z)
    const top = b.part(leg, k.cyl(0.046, 0.029, 0.15, 8), m.stone, 0, -0.07, back ? -0.01 : 0, back ? -0.15 : 0.05)
    top.scale.set(0.9, 1, 1.15)
    b.part(leg, k.ball(0.03), m.stone, 0, -0.15, back ? -0.02 : 0.004)
    b.part(leg, k.cyl(0.023, 0.02, 0.11, 8), m.stone, 0, -0.21, back ? -0.012 : 0.004)
    b.part(leg, k.ball(0.026), m.stone, 0, -0.268, 0.002)
    b.part(leg, k.cyl(0.02, 0.024, 0.025, 8), m.stone, 0, -0.283, 0.006, 0.25)
    b.part(leg, k.cyl(0.026, 0.032, 0.03, 10), m.trim, 0, -0.297, 0.01)
    // franja de pelo em cima do casco
    b.part(leg, k.ring(0.026, 0.007), m.hair, 0, -0.282, 0.008)
  }
  // ---------- xairel: panos caídos dos lados, em pregas, com barra dourada e a cruz ----------
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -0.2 + i * 0.08
      b.part(body, k.box(0.012, 0.17, 0.085), m.cloth, s * (0.13 + (i % 2) * 0.007), -0.06, z, 0, s * (i % 2 ? 0.12 : -0.12), s * 0.05)
    }
    b.part(body, k.box(0.016, 0.02, 0.47), m.accent, s * 0.136, -0.145, 0.0, 0, 0, s * 0.05)
    b.part(body, k.box(0.014, 0.11, 0.03), m.accent, s * 0.142, -0.05, 0.0)
    b.part(body, k.box(0.014, 0.03, 0.1), m.accent, s * 0.142, -0.035, 0.0)
  }
  // manta por cima do lombo
  b.part(body, k.box(0.27, 0.012, 0.3), m.cloth, 0, 0.11, -0.02)
  b.part(body, k.box(0.28, 0.014, 0.012), m.accent, 0, 0.11, 0.13)
  b.part(body, k.box(0.28, 0.014, 0.012), m.accent, 0, 0.11, -0.17)
  // ---------- sela, cilha e estribos ----------
  b.part(body, k.box(0.13, 0.03, 0.13), m.leather, 0, 0.128, -0.02)
  b.part(body, k.box(0.12, 0.07, 0.026), m.leather, 0, 0.158, -0.085, -0.3)
  b.part(body, k.box(0.085, 0.055, 0.026), m.leather, 0, 0.153, 0.05, 0.35)
  b.part(body, k.ball(0.016), m.accent, 0, 0.188, 0.06)
  const girth = b.part(body, k.ring(0.125, 0.009), m.leather, 0, 0, -0.005, Math.PI / 2)
  girth.scale.set(0.9, 1, 1)
  for (const s of [-1, 1]) {
    b.part(body, k.box(0.008, 0.13, 0.016), m.leather, s * 0.148, 0.04, -0.02)
    b.part(body, k.ring(0.02, 0.004), m.accent, s * 0.15, -0.035, -0.02, Math.PI / 2, Math.PI / 2)
    b.part(body, k.box(0.03, 0.006, 0.02), m.accent, s * 0.15, -0.054, -0.02)
  }
  // ---------- peitoral de aço na frente do peito ----------
  b.part(
    body,
    k.lathe(
      'peitoral-cavalo',
      [
        [0.14, -0.11],
        [0.147, -0.04],
        [0.146, 0.03],
        [0.136, 0.07]
      ],
      4,
      [-0.95, 1.9]
    ),
    m.armor,
    0,
    0,
    0.115
  )
  b.part(body, k.lathe('friso-peitoral', [[0.149, -0.11], [0.149, -0.095]], 4, [-0.95, 1.9]), m.accent, 0, 0, 0.115)
  b.part(body, k.ball(0.022), m.accent, 0, -0.02, 0.262)
  // ---------- cauda ----------
  // cauda: gotas compridas encavaladas, saindo da anca e caindo em curva
  const tail: [number, number, number, number][] = [
    // [y, z, raio, inclinação]
    [0.06, -0.27, 0.024, -0.9],
    [0.01, -0.3, 0.028, -0.45],
    [-0.06, -0.315, 0.03, -0.15],
    [-0.13, -0.31, 0.027, 0.08],
    [-0.19, -0.295, 0.021, 0.22],
    [-0.235, -0.28, 0.014, 0.35]
  ]
  b.part(body, k.ring(0.022, 0.007), m.accent, 0, 0.075, -0.26, 1.2)
  // entre cada par de pontos entram mais duas gotas: a cauda fica contínua
  for (let i = 0; i < tail.length - 1; i++)
    for (let j = 0; j < 3; j++) {
      const u = j / 3
      const [y0, z0, r0, a0] = tail[i]
      const [y1, z1, r1, a1] = tail[i + 1]
      const t = b.part(body, k.ball(r0 + (r1 - r0) * u), m.hair, 0, y0 + (y1 - y0) * u, z0 + (z1 - z0) * u, a0 + (a1 - a0) * u)
      t.scale.set(0.8, 2.4, 0.9)
    }
  // ---------- pescoço (a junta da cabeça pega o pescoço todo) ----------
  const neck = b.joint('head', body, 0, 0.07, 0.2, 0.62)
  const nk = b.part(neck, k.cyl(0.055, 0.09, 0.23, 10), m.stone, 0, 0.1, 0)
  nk.scale.set(0.85, 1, 1.2)
  // crina em mechas, caindo para os dois lados
  for (let i = 0; i < 8; i++) {
    const y = 0.0 + i * 0.027
    b.part(neck, k.box(0.014, 0.07, 0.035), m.hair, (i % 2 ? 1 : -1) * 0.02, y, -0.072 + i * 0.004, 0.25, 0, (i % 2 ? 1 : -1) * 0.35)
  }
  // rédeas descendo pelos lados do pescoço
  for (const s of [-1, 1]) b.part(neck, k.box(0.006, 0.22, 0.008), m.leather, s * 0.05, 0.1, 0.06, -0.12)
  // ---------- cabeça: aponta para a frente e para baixo ----------
  const face = b.joint(null, neck, 0, 0.22, 0.02, 0.2)
  const skull = b.part(face, k.ball(0.066), m.stone, 0, 0.01, 0)
  skull.scale.set(0.85, 1, 1.1)
  const muzzleLong = b.part(face, k.cyl(0.036, 0.052, 0.2, 10), m.stone, 0, -0.005, 0.105, Math.PI / 2)
  muzzleLong.scale.set(0.8, 1, 1)
  const muzzle = b.part(face, k.ball(0.042), m.stone, 0, -0.012, 0.2)
  muzzle.scale.set(0.85, 0.85, 1)
  const jaw = b.part(face, k.ball(0.046), m.stone, 0, -0.03, 0.03)
  jaw.scale.set(0.7, 0.8, 1.15)
  for (const s of [-1, 1]) {
    b.part(face, k.ball(0.007), m.trim, s * 0.016, -0.004, 0.222)
    // orelhas em pé, com a guarda de aço
    b.part(face, k.cone(0.016, 0.065, 6), m.stone, s * 0.028, 0.075, -0.02, -0.3, 0, -s * 0.15)
    // olhos acesos dos lados
    const eye = new Mesh(k.box(0.01, 0.016, 0.024), m.eye)
    eye.position.set(s * 0.048, 0.022, 0.03)
    face.add(eye)
    fig.eyes.push(eye)
    fig.parts.push(eye)
    // argola do freio
    b.part(face, k.ring(0.012, 0.0035), m.accent, s * 0.036, -0.022, 0.165, 0, 0, Math.PI / 2)
  }
  b.part(face, k.cone(0.02, 0.06, 6), m.hair, 0, 0.055, 0.04, 1.0)
  // cabeçada: tiras em volta do focinho e atrás das orelhas
  b.part(face, k.ring(0.04, 0.004), m.leather, 0, -0.005, 0.15, Math.PI / 2)
  const crown = b.part(face, k.ring(0.058, 0.004), m.leather, 0, 0.015, -0.035, Math.PI / 2 - 0.3)
  crown.scale.set(0.9, 1, 1)
  // testeira de aço: placa no rosto, ponta para a frente e o penacho
  b.part(face, k.box(0.07, 0.012, 0.19), m.armor, 0, 0.04, 0.085, 0.06)
  b.part(face, k.box(0.074, 0.014, 0.012), m.accent, 0, 0.04, 0.012, 0.06)
  b.part(face, k.box(0.012, 0.016, 0.17), m.accent, 0, 0.047, 0.09, 0.06)
  b.part(face, k.cone(0.012, 0.07, 6), m.accent, 0, 0.065, 0.055, 0.9)
  const plume: [number, number, number][] = [
    [0.07, -0.01, 0.022],
    [0.09, -0.035, 0.02],
    [0.1, -0.062, 0.017],
    [0.098, -0.088, 0.014]
  ]
  for (const [y, z, r] of plume) b.part(face, k.ball(r), m.cloth, 0, y, z)
  fig.height = 0.92
}

/**
 * Bispo: o bruxo. Túnica comprida com dobras (de pedra, como a estátua) e por cima uma capa aberta na
 * frente com debrum dourado; runas na barra; gola alta atrás e ombreira de pano; cinto com fivela e a
 * ponta pendurada, bolsa, frasco de poção aceso e o grimório preso por uma correia; amuleto com pedra
 * acesa no peito; mangas boca de sino com punho dourado. Rosto com nariz, sobrancelhas, bigode e barba
 * longa em camadas; chapéu de aba larga, faixa com fivela e ponta torta caindo para trás, com lua e
 * estrelas. Cajado de madeira retorcida, com nós e empunhadura de couro; no topo, garras segurando o
 * orbe e cristais flutuando em volta (a magia sai dali e tudo cresce quando ele carrega o feitiço).
 */
function bishop(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  const body = b.joint('body', b.root, 0, 0.1, 0)
  // ---------- túnica e capa ----------
  const robePts = [
    [0.205, 0],
    [0.198, 0.05],
    [0.165, 0.17],
    [0.128, 0.3],
    [0.112, 0.38],
    [0.1, 0.44],
    [0.085, 0.48]
  ] as const
  b.part(body, k.robe('tunica', robePts, 9, 0.07), m.stone, 0, 0, 0)
  b.part(body, k.ring(0.212, 0.008), m.accent, 0, 0.012, 0)
  // runas na barra: risquinhos dourados em volta
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2
    const tall = i % 3 === 0
    b.part(body, k.box(0.012, tall ? 0.035 : 0.022, 0.006), m.accent, Math.sin(a) * 0.207, 0.045, Math.cos(a) * 0.207, 0, a, i % 2 ? 0.5 : -0.3)
  }
  const capeArc = [0.55, Math.PI * 2 - 1.1] as const
  const capePts = [
    [0.225, 0.03],
    [0.21, 0.1],
    [0.18, 0.21],
    [0.145, 0.33],
    [0.128, 0.41],
    [0.13, 0.47]
  ] as const
  b.part(body, k.robe('capa', capePts, 7, 0.06, capeArc), m.cloth, 0, 0, 0)
  // debrum dourado nas duas beiradas da capa (um pedacinho de volta, um pouco por fora)
  const edge = capePts.map(([r, y]) => [r + 0.006, y] as const)
  b.part(body, k.lathe('debrum1', edge, 2, [0.5, 0.06]), m.accent, 0, 0, 0)
  b.part(body, k.lathe('debrum2', edge, 2, [Math.PI * 2 - 0.56, 0.06]), m.accent, 0, 0, 0)
  // gola alta atrás e a ombreira de pano
  b.part(
    body,
    k.lathe(
      'gola',
      [
        [0.11, 0.45],
        [0.12, 0.5],
        [0.15, 0.58],
        [0.17, 0.62]
      ],
      6,
      [Math.PI - 1.1, 2.2]
    ),
    m.cloth,
    0,
    0,
    0
  )
  const capelet = b.part(body, k.dome(0.16, 0.42), m.cloth, 0, 0.405, -0.03)
  capelet.scale.set(1, 0.55, 0.72)
  const capeRim = b.part(body, k.ring(0.148, 0.006), m.accent, 0, 0.405, -0.03)
  capeRim.scale.set(1, 1, 0.72)
  // ---------- cinto, bolsa, poção e grimório ----------
  const belt = b.part(body, k.ring(0.13, 0.015), m.leather, 0, 0.29, 0)
  belt.scale.set(1, 1, 0.95)
  b.part(body, k.box(0.034, 0.034, 0.014), m.accent, 0, 0.29, 0.128)
  b.part(body, k.box(0.022, 0.11, 0.008), m.leather, 0.022, 0.23, 0.13, -0.08, 0, 0.08)
  b.part(body, k.box(0.055, 0.06, 0.035), m.leather, -0.105, 0.255, 0.08, 0, -0.7, 0)
  b.part(body, k.box(0.058, 0.025, 0.038), m.accent, -0.105, 0.282, 0.08, 0, -0.7, 0)
  b.part(body, k.cyl(0.016, 0.016, 0.05, 8), m.orb, 0.09, 0.25, 0.1, 0, 0, 0.12)
  b.part(body, k.cyl(0.009, 0.009, 0.018, 6), m.leather, 0.093, 0.283, 0.1, 0, 0, 0.12)
  const book = b.joint(null, body, 0.15, 0.2, -0.04, 0, 1.25, 0.12)
  b.part(book, k.box(0.1, 0.125, 0.032), m.leather, 0, 0, 0)
  b.part(book, k.box(0.09, 0.115, 0.026), m.hair, 0.006, 0, 0)
  b.part(book, k.box(0.03, 0.03, 0.035), m.accent, 0.035, 0.04, 0)
  b.part(book, k.box(0.03, 0.03, 0.035), m.accent, 0.035, -0.04, 0)
  b.part(book, k.box(0.012, 0.03, 0.04), m.accent, -0.052, 0, 0)
  b.part(book, k.gem(0.014), m.orb, 0, 0, 0.018)
  b.part(body, k.box(0.012, 0.11, 0.006), m.leather, 0.14, 0.255, 0.0, 0, 1.25, 0.3)
  // ---------- amuleto ----------
  const chain = b.part(body, k.ring(0.07, 0.0035), m.accent, 0, 0.43, 0.025)
  chain.rotation.x = 0.55
  b.part(body, k.ring(0.022, 0.004), m.accent, 0, 0.375, 0.1, Math.PI / 2)
  b.part(body, k.gem(0.018), m.orb, 0, 0.375, 0.103)
  // ---------- cabeça ----------
  const head = b.joint('head', body, 0, 0.48, 0)
  b.part(head, k.ball(0.074), m.stone, 0, 0.055, 0)
  b.part(head, k.cone(0.014, 0.045, 6), m.stone, 0, 0.045, 0.078, Math.PI / 2 + 0.5)
  b.part(head, k.ball(0.07), m.hair, 0, 0.05, -0.03)
  for (const s of [-1, 1]) {
    b.part(head, k.box(0.03, 0.008, 0.012), m.hair, s * 0.028, 0.083, 0.068, 0, 0, s * -0.25)
    // bigode caindo pelos lados
    b.part(head, k.cone(0.012, 0.06, 6), m.hair, s * 0.022, 0.02, 0.075, Math.PI - 0.3, 0, s * 0.9)
  }
  b.eyes(head, 0.068, 0.068, 0.026, 0.018)
  // barba longa em três camadas
  b.part(head, k.cone(0.072, 0.17, 8), m.hair, 0, -0.035, 0.085, Math.PI + 0.3)
  b.part(head, k.cone(0.052, 0.15, 8), m.hair, 0, -0.115, 0.118, Math.PI + 0.2)
  b.part(head, k.cone(0.03, 0.1, 6), m.hair, 0.012, -0.19, 0.135, Math.PI + 0.1, 0, 0.14)
  b.part(head, k.cone(0.022, 0.08, 6), m.hair, -0.03, -0.13, 0.112, Math.PI + 0.15, 0, -0.25)
  // chapéu
  const brim = b.part(head, k.cyl(0.175, 0.175, 0.012, 14), m.cloth, 0, 0.115, 0, -0.06)
  brim.scale.set(1, 1, 0.95)
  b.part(head, k.cyl(0.08, 0.09, 0.06, 10), m.cloth, 0, 0.15, 0)
  b.part(head, k.ring(0.088, 0.01), m.accent, 0, 0.135, 0)
  b.part(head, k.box(0.03, 0.026, 0.012), m.accent, 0, 0.135, 0.092)
  b.part(head, k.cyl(0.055, 0.08, 0.1, 10), m.cloth, 0, 0.225, -0.005, -0.12)
  b.part(head, k.cyl(0.032, 0.055, 0.09, 8), m.cloth, 0, 0.305, -0.03, -0.45)
  b.part(head, k.cone(0.032, 0.11, 8), m.cloth, 0, 0.36, -0.09, -1.05)
  b.part(head, k.gem(0.016), m.accent, 0, 0.385, -0.15)
  // lua e estrelas no chapéu
  b.part(head, k.ring(0.016, 0.005), m.accent, 0.058, 0.215, 0.04, 0, 0.9, 0)
  b.part(head, k.gem(0.009), m.accent, -0.05, 0.25, 0.035)
  b.part(head, k.gem(0.007), m.accent, -0.03, 0.29, 0.02)
  // ---------- braços com manga boca de sino ----------
  for (const s of [-1, 1]) {
    const right = s < 0
    const arm = b.joint(right ? 'armR' : 'armL', body, s * 0.125, 0.42, 0, right ? -0.35 : -0.15, 0, s * (right ? 0.38 : 0.2))
    b.part(arm, k.cyl(0.042, 0.05, 0.11, 8), m.cloth, 0, -0.05, 0)
    b.part(arm, k.cyl(0.05, 0.088, 0.11, 10), m.cloth, 0, -0.155, 0)
    b.part(arm, k.ring(0.086, 0.007), m.accent, 0, -0.208, 0)
    b.part(arm, k.ball(0.03), m.stone, 0, -0.215, 0.005)
  }
  // ---------- cajado ----------
  // o braço sai um pouco para fora; o cajado compensa e fica quase em pé, com o topo um tiquinho para fora
  const staff = b.joint('weapon', fig.joints.armR!, 0, -0.215, 0.01, 0.42, 0, 0.47)
  const segs: [number, number, number, number][] = [
    // [altura do meio, comprimento, inclinação x, inclinação z]
    [-0.17, 0.17, 0.05, -0.04],
    [0.0, 0.2, -0.04, 0.05],
    [0.2, 0.2, 0.06, -0.03],
    [0.4, 0.2, -0.05, 0.04]
  ]
  segs.forEach(([y, len, rx, rz], i) => {
    b.part(staff, k.cyl(0.02 - i * 0.001, 0.023 - i * 0.001, len + 0.014, 6), m.wood, rz * 0.4, y, rx * 0.4, rx, 0, rz)
    if (i > 0) b.part(staff, k.ball(0.027), m.wood, rz * 0.2, y - len / 2, rx * 0.2)
  })
  // empunhadura de couro
  for (let i = 0; i < 4; i++) b.part(staff, k.ring(0.024, 0.006), m.leather, 0, -0.03 + i * 0.022, 0)
  b.part(staff, k.cone(0.02, 0.05, 6), m.accent, 0, -0.275, 0, Math.PI)
  // topo: as garras seguram o orbe
  b.part(staff, k.cyl(0.032, 0.022, 0.04, 8), m.accent, 0, 0.52, 0)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4
    const claw = b.joint(null, staff, Math.sin(a) * 0.025, 0.54, Math.cos(a) * 0.025, 0, a, 0)
    b.part(claw, k.cyl(0.006, 0.009, 0.08, 5), m.wood, 0, 0.035, 0.018, 0.55)
    b.part(claw, k.cone(0.007, 0.03, 5), m.wood, 0, 0.08, 0.018, -0.35)
  }
  const tip = b.joint(null, staff, 0, 0.6, 0)
  const orb = new Mesh(k.ball(0.058), m.orb)
  tip.add(orb)
  fig.parts.push(orb)
  // cristais flutuando em volta do orbe
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    const c = b.part(tip, k.gem(0.012), m.orb, Math.sin(a) * 0.085, 0.02 + i * 0.015, Math.cos(a) * 0.085, 0, a, 0.4)
    c.scale.set(0.7, 1.6, 0.7)
  }
  fig.tip = tip
  fig.height = 0.99
}

/** um pouco de desordem nas pedras, sempre igual para o mesmo número */
const jitter = (i: number): number => {
  const x = Math.sin(i * 12.9898) * 43758.5453
  return x - Math.floor(x) - 0.5
}

/**
 * Torre: golem-castelo de cantaria. Fiadas de blocos encavalados sobre o rejunte, embasamento largo e uma
 * cinta de pedra; o portão é a boca (arco de aduelas, porta de tábuas com ferragens e cravos) e os olhos
 * são duas seteiras em cruz acesas; rachaduras mágicas brilham nas laterais. Em cima, mata-cães, parapeito,
 * ameias com chapéu, o piso e um mastro com a bandeira da casa. Braços de blocos com cintas de ferro e
 * punhos de pedregulho; pernas atarracadas de blocos.
 */
function rook(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  // ---------- pernas ----------
  for (const s of [-1, 1]) {
    const leg = b.joint(s < 0 ? 'legR' : 'legL', b.root, s * 0.105, 0.2, 0)
    b.part(leg, k.box(0.1, 0.05, 0.11), m.stone, 0, -0.012, 0)
    b.part(leg, k.box(0.115, 0.055, 0.125), m.stone, 0, -0.06, 0.004)
    b.part(leg, k.box(0.13, 0.03, 0.16), m.trim, 0, -0.087, 0.016)
  }
  const body = b.joint('body', b.root, 0, 0.17, 0)
  // ---------- cantaria: rejunte por dentro e fiadas de blocos desencontrados ----------
  const R = 0.2
  b.part(body, k.cyl(R - 0.006, R + 0.006, 0.46, 12), m.trim, 0, 0.25, 0)
  const COURSES = 6
  const N = 10
  for (let c = 0; c < COURSES; c++) {
    const y = 0.06 + c * 0.075
    const r = c === 0 ? R + 0.02 : R - c * 0.002
    for (let i = 0; i < N; i++) {
      const id = c * N + i
      // a porta (frente, nas duas fiadas de baixo) e as seteiras ficam sem bloco
      const a = ((i + (c % 2 ? 0.5 : 0)) / N) * Math.PI * 2
      const front = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.45
      if (front && c < 2) continue
      const w = ((2 * Math.PI * r) / N) * (0.93 + jitter(id) * 0.05)
      const out = r + jitter(id + 7) * 0.006
      b.part(body, k.box(w, 0.068 + jitter(id + 3) * 0.006, 0.07), m.stone, Math.sin(a) * out, y, Math.cos(a) * out, 0, a, jitter(id + 11) * 0.04)
    }
  }
  // cinta de pedra no meio
  b.part(body, k.ring(R + 0.016, 0.014), m.trim, 0, 0.235, 0)
  // ---------- o portão (a boca) ----------
  const door = b.joint(null, body, 0, 0, R + 0.002)
  for (let i = -1; i <= 1; i++) b.part(door, k.box(0.034, 0.13, 0.014), m.wood, i * 0.036, 0.085, 0)
  b.part(door, k.cyl(0.054, 0.054, 0.014, 12), m.wood, 0, 0.15, 0, Math.PI / 2)
  for (const y of [0.05, 0.12]) b.part(door, k.box(0.11, 0.012, 0.018), m.metal, 0, y, 0.004)
  for (const x of [-0.036, 0, 0.036]) for (const y of [0.05, 0.12]) b.part(door, k.ball(0.007), m.metal, x, y, 0.014)
  b.part(door, k.ring(0.014, 0.003), m.metal, 0.032, 0.09, 0.012, Math.PI / 2)
  // aduelas do arco em volta da porta
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i / 6) * Math.PI
    b.part(door, k.box(0.034, 0.03, 0.03), m.stone, Math.sin(a) * 0.074, 0.15 + Math.cos(a) * 0.074, 0.006, 0, 0, -a)
  }
  for (const s of [-1, 1]) b.part(door, k.box(0.03, 0.15, 0.03), m.stone, s * 0.074, 0.075, 0.006)
  // ---------- os olhos: seteiras em cruz acesas ----------
  for (const s of [-1, 1]) {
    for (const [w, h] of [
      [0.016, 0.075],
      [0.05, 0.014]
    ]) {
      const slit = new Mesh(k.box(w, h, 0.03), m.eye)
      slit.position.set(s * 0.07, 0.355, R + 0.012)
      slit.rotation.y = s * -0.35
      body.add(slit)
      fig.eyes.push(slit)
      fig.parts.push(slit)
    }
    // moldura de pedra das seteiras
    b.part(body, k.box(0.06, 0.1, 0.02), m.trim, s * 0.068, 0.355, R + 0.002, 0, s * -0.35, 0)
  }
  // rachaduras mágicas nas laterais
  const cracks: [number, number, number, number][] = [
    [1.6, 0.2, 0.06, 0.5],
    [1.75, 0.27, 0.05, -0.4],
    [-1.7, 0.15, 0.07, -0.6],
    [-1.55, 0.23, 0.05, 0.3],
    [2.6, 0.32, 0.06, 0.2]
  ]
  for (const [a, y, len, tilt] of cracks) b.part(body, k.box(0.008, len, 0.008), m.orb, Math.sin(a) * (R + 0.032), y, Math.cos(a) * (R + 0.032), 0, a, tilt)
  // ---------- mata-cães e parapeito ----------
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12
    b.part(body, k.box(0.03, 0.045, 0.05), m.stone, Math.sin(a) * (R + 0.02), 0.49, Math.cos(a) * (R + 0.02), 0, a, 0)
  }
  b.part(body, k.cyl(R + 0.045, R + 0.035, 0.05, 12), m.stone, 0, 0.535, 0)
  b.part(body, k.ring(R + 0.046, 0.007), m.trim, 0, 0.56, 0)
  // ---------- ameias (a "cabeça"), piso e bandeira ----------
  const head = b.joint('head', body, 0, 0.56, 0)
  b.part(head, k.cyl(R + 0.01, R + 0.01, 0.015, 12), m.trim, 0, 0.005, 0)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8
    const r = R + 0.025
    b.part(head, k.box(0.085, 0.08, 0.06), m.stone, Math.sin(a) * r, 0.045, Math.cos(a) * r, 0, a, jitter(i + 90) * 0.05)
    b.part(head, k.box(0.095, 0.014, 0.07), m.trim, Math.sin(a) * r, 0.09, Math.cos(a) * r, 0, a, 0)
  }
  // mastro e a bandeira da casa, tremulando para trás
  b.part(head, k.cyl(0.008, 0.01, 0.3, 6), m.wood, -0.06, 0.15, -0.08)
  b.part(head, k.ball(0.015), m.accent, -0.06, 0.305, -0.08)
  const flag = b.joint(null, head, -0.06, 0.25, -0.08, 0, Math.PI / 2 + 0.3, 0)
  b.part(flag, k.box(0.11, 0.07, 0.006), m.cloth, 0.06, 0, 0, 0, 0.15, 0)
  b.part(flag, k.box(0.11, 0.014, 0.007), m.accent, 0.06, 0, 0, 0, 0.15, 0)
  // ---------- braços de blocos com punho de pedregulho ----------
  for (const s of [-1, 1]) {
    const arm = b.joint(s < 0 ? 'armR' : 'armL', body, s * 0.29, 0.38, 0, -0.1, 0, s * -0.15)
    b.part(arm, k.box(0.13, 0.11, 0.13), m.stone, 0, -0.02, 0)
    b.part(arm, k.box(0.11, 0.1, 0.11), m.stone, s * 0.004, -0.12, 0, 0, 0.2, 0)
    b.part(arm, k.ring(0.075, 0.01), m.metal, 0, -0.17, 0)
    b.part(arm, k.box(0.12, 0.1, 0.12), m.stone, 0, -0.22, 0, 0, -0.15, 0)
    b.part(arm, k.ring(0.08, 0.01), m.metal, 0, -0.26, 0)
    b.part(arm, k.box(0.16, 0.12, 0.16), m.stone, 0, -0.31, 0.005, 0, 0.1, 0)
    for (let j = 0; j < 3; j++) b.part(arm, k.box(0.045, 0.05, 0.05), m.trim, (j - 1) * 0.048, -0.33, 0.07, jitter(j + 50) * 0.3, 0, 0)
  }
  fig.height = 0.95
}

/**
 * Espada fina da dama, com a lâmina levemente curva e o fio aceso (a lâmina corre para +z).
 * Punho de couro, pomo de pedra acesa e guarda em meia-lua.
 */
function danceSword(b: Builder, parent: Object3D): void {
  const { kit: k, m } = b
  b.part(parent, k.cyl(0.011, 0.011, 0.075, 6), m.leather, 0, 0, -0.01, Math.PI / 2)
  b.part(parent, k.gem(0.016), m.orb, 0, 0, -0.055)
  for (const s of [-1, 1]) b.part(parent, k.cone(0.01, 0.06, 5), m.accent, s * 0.03, 0, 0.032, Math.PI / 2, 0, s * 1.15)
  b.part(parent, k.ring(0.016, 0.004), m.accent, 0, 0, 0.03, Math.PI / 2)
  // lâmina em três pedaços, cada um virando um pouco: a curva
  let x = 0
  let z = 0.04
  for (let i = 0; i < 3; i++) {
    const a = i * 0.07
    const len = 0.15
    const cx = x + Math.sin(a) * len * 0.5
    const cz = z + Math.cos(a) * len * 0.5
    b.part(parent, k.box(0.022 - i * 0.003, 0.007, len + 0.006), m.metal, cx, 0, cz, 0, a, 0)
    b.part(parent, k.box(0.004, 0.008, len + 0.006), m.orb, cx + Math.cos(a) * (0.011 - i * 0.0015), 0, cz - Math.sin(a) * (0.011 - i * 0.0015), 0, a, 0)
    x += Math.sin(a) * len
    z += Math.cos(a) * len
  }
  const tip = b.part(parent, k.cone(0.012, 0.05, 4), m.metal, x + Math.sin(0.21) * 0.02, 0, z + Math.cos(0.21) * 0.02, Math.PI / 2, 0, -0.21)
  tip.scale.set(1, 1, 0.3)
}

/**
 * Dama: a dançarina fantasma. Alta e esguia, flutua um pouco acima da base. Vestido longo de pedra com
 * dobras e, por cima, a saia de véu translúcido aberta na frente, com tiras esfarrapadas na barra; corpete
 * de aço com filigrana e a pedra no peito; cinto de joias com as faixas de véu; cauda de véu caindo dos
 * ombros. O rosto fica debaixo do capuz de véu, só com os olhos acesos; a coroa é um aro fino de pontas
 * altas com a pedra na testa, e atrás da cabeça flutua uma auréola. Braços com ombreira pequena,
 * cotoveleira e manopla, mangas de véu pendendo, e uma espada fina de fio aceso em cada mão.
 */
function queen(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  const body = b.joint('body', b.root, 0, 0.1, 0)
  // ---------- vestido, saia de véu e as tiras esfarrapadas ----------
  b.part(
    body,
    k.robe(
      'vestido',
      [
        [0.165, 0.0],
        [0.155, 0.08],
        [0.115, 0.25],
        [0.08, 0.42],
        [0.066, 0.5],
        [0.062, 0.55]
      ],
      10,
      0.06
    ),
    m.stone,
    0,
    0,
    0
  )
  b.part(body, k.ring(0.166, 0.006), m.accent, 0, 0.01, 0)
  b.part(
    body,
    k.robe(
      'veu-saia',
      [
        [0.22, 0.02],
        [0.2, 0.1],
        [0.15, 0.28],
        [0.1, 0.45],
        [0.078, 0.53]
      ],
      7,
      0.13,
      [0.5, Math.PI * 2 - 1]
    ),
    m.veil,
    0,
    0,
    0
  )
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.45) continue
    const len = 0.08 + ((i * 7) % 5) * 0.022
    b.part(body, k.box(0.035, len, 0.004), m.veil, Math.sin(a) * 0.215, 0.02 + len / 2 - 0.02, Math.cos(a) * 0.215, -0.25, a, ((i % 3) - 1) * 0.15)
  }
  // ---------- corpete de aço, cinto de joias e faixas ----------
  const bodice = b.part(
    body,
    k.lathe('corpete', [
      [0.066, 0.5],
      [0.062, 0.55],
      [0.078, 0.62],
      [0.088, 0.67],
      [0.074, 0.71],
      [0.048, 0.73]
    ]),
    m.armor,
    0,
    0,
    0
  )
  bodice.scale.set(1, 1, 0.82)
  for (const [y, r] of [
    [0.56, 0.066],
    [0.665, 0.09]
  ] as const) {
    const f = b.part(body, k.ring(r, 0.004), m.accent, 0, y, 0)
    f.scale.set(1, 1, 0.82)
  }
  b.part(body, k.box(0.006, 0.12, 0.01), m.accent, 0, 0.615, 0.071)
  for (const s of [-1, 1]) b.part(body, k.box(0.005, 0.07, 0.008), m.accent, s * 0.03, 0.625, 0.066, 0, s * 0.35, s * 0.5)
  b.part(body, k.gem(0.016), m.orb, 0, 0.655, 0.075)
  const girdle = b.part(body, k.ring(0.072, 0.008), m.accent, 0, 0.52, 0)
  girdle.scale.set(1, 1, 0.9)
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45
    b.part(body, k.gem(0.009), m.orb, Math.sin(a) * 0.075, 0.52, Math.cos(a) * 0.067)
  }
  for (const s of [-1, 1]) b.part(body, k.box(0.03, 0.3, 0.004), m.veil, s * 0.028, 0.37, 0.085 + 0.02, -0.12, 0, s * 0.05)
  b.part(body, k.cyl(0.024, 0.03, 0.06, 8), m.stone, 0, 0.755, 0)
  // cauda de véu caindo dos ombros
  b.part(
    body,
    k.lathe(
      'cauda-veu',
      [
        [0.1, 0.72],
        [0.14, 0.55],
        [0.2, 0.3],
        [0.27, 0.02]
      ],
      6,
      [Math.PI - 1.0, 2.0]
    ),
    m.veil,
    0,
    0,
    0
  )
  // ---------- cabeça: capuz de véu, olhos acesos, coroa de pontas e a auréola ----------
  const head = b.joint('head', body, 0, 0.79, 0)
  const face = b.part(head, k.ball(0.058), m.stone, 0, 0.06, 0)
  face.scale.set(0.85, 1.12, 0.95)
  b.eyes(head, 0.07, 0.05, 0.02, 0.014)
  const hood = b.part(head, k.dome(0.074, 0.6), m.veil, 0, 0.055, -0.006)
  hood.scale.set(1, 1.15, 1.05)
  b.part(
    head,
    k.lathe(
      'veu-cabeca',
      [
        [0.07, 0.11],
        [0.085, 0.0],
        [0.115, -0.2],
        [0.14, -0.42]
      ],
      6,
      [Math.PI - 1.15, 2.3]
    ),
    m.veil,
    0,
    0,
    0
  )
  b.part(head, k.ring(0.064, 0.005), m.accent, 0, 0.125, 0)
  for (let i = 0; i < 7; i++) {
    const a = -1.2 + i * 0.4
    const tall = i % 2 === 0 ? 0.13 : 0.08
    b.part(head, k.cone(0.008, tall, 5), m.accent, Math.sin(a) * 0.063, 0.125 + tall / 2, Math.cos(a) * 0.063, Math.cos(a) * 0.15, 0, -Math.sin(a) * 0.15)
  }
  b.part(head, k.gem(0.014), m.orb, 0, 0.125, 0.068)
  b.part(head, k.ring(0.11, 0.004), m.orb, 0, 0.1, -0.07, Math.PI / 2)
  // ---------- braços: ombreira, manopla, manga de véu e uma espada em cada mão ----------
  for (const s of [-1, 1]) {
    const right = s < 0
    const arm = b.joint(right ? 'armR' : 'armL', body, s * 0.1, 0.7, 0, -0.2, 0, s * 0.3)
    b.part(arm, k.dome(0.038, 0.5), m.armor, 0, 0.008, 0, 0, 0, -s * 0.3)
    b.part(arm, k.ring(0.037, 0.004), m.accent, 0, 0.006, 0, 0, 0, -s * 0.3)
    b.part(arm, k.box(0.036, 0.12, 0.036), m.stone, 0, -0.065, 0)
    b.part(arm, k.ball(0.024), m.armor, 0, -0.13, 0)
    b.part(arm, k.cyl(0.025, 0.029, 0.1, 8), m.armor, 0, -0.185, 0)
    b.part(arm, k.ring(0.029, 0.004), m.accent, 0, -0.232, 0)
    b.part(arm, k.ball(0.024), m.stone, 0, -0.25, 0)
    b.part(arm, k.box(0.055, 0.24, 0.004), m.veil, 0, -0.15, -0.035, 0.12)
    // a espada: a lâmina sai para a frente e para baixo, como quem dança
    const hold = b.joint(right ? 'weapon' : null, arm, 0, -0.252, 0.004, 1.15)
    danceSword(b, hold)
  }
  fig.height = 1.07
}

/**
 * Rei: o rei guerreiro. Túnica de pedra com dobras, sobreveste com o brasão da coroa, peitoral de aço com
 * filigrana e gorjal; manto real de veludo com dobras, gola e debrum de arminho (pelo claro com as
 * pintinhas); corrente de ofício com o medalhão aceso; cinto de fivela grande e a espada embainhada.
 * Ombreiras grandes em camadas, braçais e manoplas. Rosto com sobrancelhas, nariz, bigode e barba cheia;
 * coroa alta com aro cravejado, flores-de-lis, arcos cruzados sobre o gorro de veludo e o globo com a cruz.
 * O martelo de guerra (cabo com couro e cintas, cabeça de aço com runas acesas e ponta) descansa no chão.
 */
function king(b: Builder): void {
  const { kit: k, m, fig } = b
  b.base()
  const body = b.joint('body', b.root, 0, 0.1, 0)
  // ---------- túnica e sobreveste ----------
  b.part(
    body,
    k.robe(
      'tunica-rei',
      [
        [0.215, 0],
        [0.205, 0.06],
        [0.17, 0.2],
        [0.14, 0.34],
        [0.13, 0.42]
      ],
      11,
      0.05
    ),
    m.stone,
    0,
    0,
    0
  )
  b.part(body, k.ring(0.217, 0.008), m.accent, 0, 0.012, 0)
  for (const s of [-1, 1]) b.part(body, k.box(0.11, 0.34, 0.012), m.cloth, 0, 0.2, s * 0.183, s * 0.18, s < 0 ? Math.PI : 0, 0)
  b.part(body, k.box(0.116, 0.016, 0.014), m.accent, 0, 0.04, 0.218, 0.18)
  // brasão: uma coroazinha dourada no peito da sobreveste
  b.part(body, k.box(0.05, 0.016, 0.01), m.accent, 0, 0.22, 0.172, 0.18)
  for (let i = -1; i <= 1; i++) b.part(body, k.cone(0.008, 0.026, 4), m.accent, i * 0.019, 0.239, 0.169, 0.18)
  // ---------- peitoral, gorjal, cinto e espada ----------
  const chest = b.part(
    body,
    k.lathe('peitoral-rei', [
      [0.13, 0.4],
      [0.14, 0.46],
      [0.158, 0.53],
      [0.16, 0.59],
      [0.142, 0.64],
      [0.105, 0.67],
      [0.08, 0.68]
    ]),
    m.armor,
    0,
    0,
    0
  )
  chest.scale.set(1.05, 1, 0.85)
  for (const [y, r] of [
    [0.47, 0.145],
    [0.6, 0.157]
  ] as const) {
    const f = b.part(body, k.ring(r, 0.006), m.accent, 0, y, 0)
    f.scale.set(1.05, 1, 0.85)
  }
  b.part(body, k.box(0.012, 0.18, 0.02), m.accent, 0, 0.55, 0.133)
  b.part(body, k.cyl(0.08, 0.1, 0.05, 10), m.armor, 0, 0.685, 0)
  const belt = b.part(body, k.ring(0.137, 0.015), m.leather, 0, 0.415, 0)
  belt.scale.set(1.05, 1, 0.9)
  b.part(body, k.box(0.05, 0.045, 0.016), m.accent, 0, 0.415, 0.128)
  b.part(body, k.gem(0.012), m.orb, 0, 0.415, 0.138)
  // espada embainhada do lado esquerdo
  b.part(body, k.cyl(0.018, 0.013, 0.32, 6), m.leather, 0.16, 0.25, -0.02, 0.25, 0, 0.12)
  b.part(body, k.ring(0.019, 0.005), m.accent, 0.152, 0.33, -0.005, 0.25, 0, 0.12)
  b.part(body, k.box(0.1, 0.016, 0.02), m.accent, 0.142, 0.42, 0.02, 0.25, 0, 0.12)
  b.part(body, k.cyl(0.011, 0.011, 0.07, 6), m.leather, 0.137, 0.46, 0.03, 0.25, 0, 0.12)
  b.part(body, k.ball(0.018), m.accent, 0.133, 0.5, 0.04)
  // ---------- manto real com arminho ----------
  b.part(
    body,
    k.robe(
      'manto-rei',
      // de baixo para cima: assim as faces ficam para fora
      [
        [0.27, 0.02],
        [0.23, 0.28],
        [0.18, 0.52],
        [0.15, 0.68]
      ],
      7,
      0.07,
      [Math.PI - 1.25, 2.5]
    ),
    m.cloth,
    0,
    0,
    0
  )
  const fur = b.part(body, k.dome(0.19, 0.42), m.hair, 0, 0.64, -0.045)
  fur.scale.set(1, 0.5, 0.72)
  const furRim = b.part(body, k.ring(0.175, 0.02), m.hair, 0, 0.64, -0.045)
  furRim.scale.set(1, 1, 0.72)
  // debrum de arminho descendo pelas duas beiradas do manto
  for (const s of [-1, 1]) {
    const a = Math.PI + s * 1.25
    for (let i = 0; i < 5; i++) {
      const t = i / 4
      const r = 0.165 + t * 0.105
      b.part(body, k.box(0.035, 0.15, 0.03), m.hair, Math.sin(a) * r, 0.6 - t * 0.55, Math.cos(a) * r, 0.0, a, 0)
    }
  }
  // as pintinhas do arminho
  for (let i = 0; i < 9; i++) {
    const a = -1.4 + i * 0.35
    b.part(body, k.box(0.01, 0.02, 0.01), m.trim, Math.sin(a) * 0.19, 0.655 - (i % 2) * 0.02, Math.cos(a) * 0.14 - 0.045)
  }
  // corrente de ofício com o medalhão
  const chain = b.part(body, k.ring(0.11, 0.006), m.accent, 0, 0.64, 0.02, 0.5)
  chain.scale.set(1, 1, 0.9)
  b.part(body, k.ring(0.03, 0.006), m.accent, 0, 0.56, 0.15, Math.PI / 2 - 0.2)
  b.part(body, k.gem(0.022), m.orb, 0, 0.56, 0.155)
  // ---------- cabeça: rosto, barba e a coroa ----------
  const head = b.joint('head', body, 0, 0.72, 0)
  b.part(head, k.ball(0.082), m.stone, 0, 0.065, 0)
  b.part(head, k.cone(0.016, 0.05, 6), m.stone, 0, 0.055, 0.086, Math.PI / 2 + 0.5)
  b.part(head, k.ball(0.08), m.hair, 0, 0.065, -0.035)
  b.eyes(head, 0.078, 0.073, 0.03, 0.019)
  for (const s of [-1, 1]) {
    b.part(head, k.box(0.034, 0.01, 0.014), m.hair, s * 0.032, 0.095, 0.075, 0, 0, s * -0.2)
    b.part(head, k.cone(0.014, 0.065, 6), m.hair, s * 0.026, 0.025, 0.083, Math.PI - 0.35, 0, s * 1.0)
  }
  b.part(head, k.cone(0.08, 0.16, 10), m.hair, 0, -0.025, 0.1, Math.PI + 0.3)
  b.part(head, k.cone(0.058, 0.14, 8), m.hair, 0, -0.1, 0.155, Math.PI + 0.22)
  for (const s of [-1, 1]) b.part(head, k.cone(0.032, 0.1, 6), m.hair, s * 0.04, -0.085, 0.14, Math.PI + 0.2, 0, s * -0.3)
  // gorro de veludo, aro cravejado, flores-de-lis, arcos e o globo com a cruz
  const cap = b.part(head, k.dome(0.078, 0.5), m.cloth, 0, 0.16, 0)
  cap.scale.set(1, 1.1, 1)
  b.part(head, k.cyl(0.09, 0.085, 0.05, 12), m.accent, 0, 0.16, 0)
  b.part(head, k.ring(0.091, 0.006), m.accent, 0, 0.136, 0)
  b.part(head, k.ring(0.091, 0.006), m.accent, 0, 0.184, 0)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    b.part(head, k.gem(0.011), i % 2 ? m.orb : m.trim, Math.sin(a) * 0.092, 0.16, Math.cos(a) * 0.092)
    // flor-de-lis: pétala do meio alta e duas de lado
    const x = Math.sin(a + Math.PI / 8) * 0.085
    const z = Math.cos(a + Math.PI / 8) * 0.085
    b.part(head, k.cone(0.011, 0.055, 5), m.accent, x, 0.21, z)
    b.part(head, k.ball(0.009), m.accent, x * 1.05, 0.243, z * 1.05)
  }
  for (const r of [0, Math.PI / 2]) b.part(head, k.ring(0.08, 0.007), m.accent, 0, 0.185, 0, Math.PI / 2, r, 0)
  b.part(head, k.ball(0.022), m.accent, 0, 0.275, 0)
  b.part(head, k.box(0.012, 0.06, 0.012), m.accent, 0, 0.315, 0)
  b.part(head, k.box(0.04, 0.012, 0.012), m.accent, 0, 0.322, 0)
  // ---------- braços: ombreira em camadas, braçal e manopla ----------
  for (const s of [-1, 1]) {
    const right = s < 0
    const arm = b.joint(right ? 'armR' : 'armL', body, s * 0.19, 0.64, 0, -0.2, 0, s * (right ? 0.32 : 0.3))
    for (let i = 0; i < 3; i++) {
      const d = b.part(arm, k.dome(0.085 - i * 0.008, 0.5), m.armor, s * 0.007 * i, 0.015 - i * 0.03, 0, 0, 0, -s * 0.35)
      d.scale.set(1, 0.75, 1)
    }
    b.part(arm, k.ring(0.084, 0.006), m.accent, 0, 0.013, 0, 0, 0, -s * 0.35)
    b.part(arm, k.cyl(0.04, 0.036, 0.11, 8), m.armor, 0, -0.08, 0)
    b.part(arm, k.ball(0.042), m.armor, 0, -0.145, 0)
    b.part(arm, k.cyl(0.037, 0.032, 0.09, 8), m.armor, 0, -0.2, 0)
    b.part(arm, k.ring(0.036, 0.005), m.accent, 0, -0.245, 0)
    b.part(arm, k.box(0.055, 0.058, 0.06), m.armor, 0, -0.27, 0.004)
  }
  // ---------- o martelo de guerra, apoiado no chão ----------
  const hammer = b.joint('weapon', fig.joints.armR!, 0, -0.27, 0.004, 0.2, 0, -0.3)
  b.part(hammer, k.cyl(0.019, 0.019, 0.5, 8), m.wood, 0, -0.17, 0)
  for (let i = 0; i < 4; i++) b.part(hammer, k.ring(0.021, 0.006), m.leather, 0, 0.03 - i * 0.022, 0)
  for (const y of [-0.12, -0.3]) b.part(hammer, k.ring(0.022, 0.006), m.accent, 0, y, 0)
  b.part(hammer, k.gem(0.02), m.accent, 0, 0.095, 0)
  b.part(hammer, k.box(0.26, 0.11, 0.11), m.metal, 0, -0.44, 0)
  for (const s of [-1, 1]) {
    b.part(hammer, k.box(0.03, 0.125, 0.125), m.accent, s * 0.115, -0.44, 0)
    b.part(hammer, k.box(0.01, 0.06, 0.07), m.orb, s * 0.04, -0.44, 0.056)
  }
  b.part(hammer, k.box(0.01, 0.06, 0.07), m.orb, 0, -0.44, -0.056)
  b.part(hammer, k.cone(0.025, 0.07, 6), m.metal, 0, -0.525, 0, Math.PI)
  fig.height = 1.18
}

const BUILD = { p: pawn, n: knight, b: bishop, r: rook, q: queen, k: king }

export function buildFigure(kit: Kit, piece: string): Figure {
  const side = colorOf(piece) === 'w' ? 'w' : 'b'
  const b = new Builder(kit, piece, kit.mats[side])
  const type = typeOf(piece)
  BUILD[type](b)
  b.root.scale.setScalar(SCALE[type])
  b.fig.height *= SCALE[type]
  mergeParts(kit, b.fig)
  return b.fig
}

/**
 * Junta as partes de cada junta que usam o mesmo material numa malha só (o cavaleiro tem quase cem
 * partes; sem isto seriam milhares de desenhos por quadro). A base fica de fora (ela esfarela à parte).
 * Os cacos da captura passam a ser estes blocos: elmo, peitoral, braço, espada...
 */
function mergeParts(kit: Kit, fig: Figure): void {
  const keep = new Set(fig.base)
  const eyeMats = new Set(fig.eyes.map((e) => e.material))
  const loose = fig.parts.filter((m) => !keep.has(m))
  const parents: Object3D[] = []
  for (const m of loose) if (m.parent && !parents.includes(m.parent)) parents.push(m.parent)
  const parts: Mesh[] = [...fig.base]
  const eyes: Mesh[] = []
  parents.forEach((parent, pi) => {
    const byMat = new Map<Material, Mesh[]>()
    for (const c of [...parent.children]) {
      const m = c as Mesh
      if (!loose.includes(m)) continue
      const mat = m.material as Material
      const list = byMat.get(mat) ?? []
      list.push(m)
      byMat.set(mat, list)
    }
    let mi = 0
    for (const [mat, ms] of byMat) {
      const geo = kit.merged(`${fig.piece}:${pi}:${mi++}`, () => {
        const temps = ms.map((m) => {
          m.updateMatrix()
          const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
          for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name)
          return g.applyMatrix4(m.matrix)
        })
        const out = mergeGeometries(temps, false)!
        for (const t of temps) t.dispose()
        return out
      })
      for (const m of ms) parent.remove(m)
      const mesh = new Mesh(geo, mat)
      // olho aceso e véu translúcido não fazem sombra
      mesh.castShadow = !eyeMats.has(mat) && !mat.transparent
      mesh.receiveShadow = true
      parent.add(mesh)
      parts.push(mesh)
      if (eyeMats.has(mat)) eyes.push(mesh)
    }
  })
  fig.parts = parts
  fig.eyes = eyes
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
