/**
 * Cena do Xadrez de bruxo (Three.js): tabuleiro de pedra com sombra, os bonecos de `figures.ts` e o
 * "diretor" que toca a coreografia de cada lance (`choreo.ts`): anda, bate, a vítima se despedaça
 * (`shatter.ts`), magia voa, a câmera treme. Carrega sob demanda (o Three só entra neste pedaço).
 *
 * Clique escolhe a casa (a regra de seleção é a do xadrez, `useChessPick`); arrastar gira a câmera;
 * roda aproxima. Com "reduzir movimento" as peças só trocam de lugar.
 */
import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Raycaster,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  ACESFilmicToneMapping,
  CylinderGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  type Object3D
} from 'three'
import { colorOf, typeOf, type Color as Side } from '../../../../shared/games/chess/rules'
import { outlineTexture, textTexture, type Chess3DProps } from '../../chess/scene3d/engine'
import { choreograph, posOf, restYaw, sample, STYLE, type Actor, type Choreo, type CueKind } from './choreo'
import { applyPose, buildFigure, Kit, type Figure } from './figures'
import { planMove, sqName, type MovePlan } from './plan'
import { poseOf, type Mood } from './poses'
import { Shatter } from './shatter'

const BG = '#1A1512'
const LIGHT_SQ = '#CDBBA0'
const DARK_SQ = '#7E6250'
const WOOD = '#5E3F2E'
const WOOD_DARK = '#3E2A1F'
const LAMP = '#FFC94A'
const CORAL = '#FF7A6B'
const PAPER = '#F3EBDD'
const FILES = 'abcdefgh'
/** câmera de partida: um pouco de lado (dá para ver o rosto dos bonecos), inclinação e distância */
const CAM = { side: 0.24, pitch: 0.88, dist: 16.6 }

export interface BruxoProps extends Chess3DProps {
  /** quem perdeu a partida: o rei dele tomba */
  loser: Side | null
  /** sons no ritmo da animação */
  onSfx?: (cue: CueKind) => void
}

interface Show {
  ch: Choreo
  plan: MovePlan
  t: number
  cue: number
  figs: Map<Actor, Figure>
  victimFig: Figure | null
  promoted: Figure | null
  promoT: number
  /** tempo congelado logo depois do golpe (dá peso à pancada) */
  freeze: number
  /** de onde a magia sai (a ponta do cajado na hora do lançamento) */
  shotFrom: Vector3 | null
}

interface Spark {
  m: Mesh
  v: Vector3
  life: number
  age: number
  s: number
}

const disposeTree = (o: Object3D): void =>
  o.traverse((x) => {
    const m = x as Mesh
    m.geometry?.dispose()
    const mat = m.material as MeshBasicMaterial | MeshBasicMaterial[] | undefined
    if (Array.isArray(mat)) mat.forEach((y) => y.dispose())
    else if (mat) {
      mat.map?.dispose()
      mat.dispose()
    }
  })

const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2)
const fileOf = (s: string) => s.charCodeAt(0) - 97
const rankOf = (s: string) => Number(s[1]) - 1
const v3 = (s: string, y = 0) => {
  const p = posOf(s)
  return new Vector3(p.x, y, p.z)
}

/** O visual do tabuleiro e dos bonecos. O motor (coreografia, câmera, clique, cacos) é o mesmo nos dois. */
export interface BruxoLook {
  kit: Kit
  /** quanto a magia, as faíscas e o anel do golpe acendem (o realista tem bloom: acima de 1 brilha) */
  glow: number
  /** céu, luzes, tabuleiro e mesa */
  build(scene: Scene, renderer: WebGLRenderer): void
  /** desenha o quadro (o realista passa pelo pós-processamento); sem isto, `renderer.render` */
  render?(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void
  /** tamanho da imagem em pixels de verdade */
  resize?(w: number, h: number): void
  dispose(): void
}

/** O visual 8 bits: pedra pintada de sombreado chapado, casas em bloquinho, letras em pixel. */
export function pixelLook(): BruxoLook {
  const kit = new Kit()
  return {
    kit,
    glow: 1,
    build(s) {
      s.background = new Color(BG)
      s.fog = new Fog(BG, 16, 34)
      s.add(new HemisphereLight('#FFE8C8', '#2A1E18', 1.1))
      s.add(new AmbientLight(LAMP, 0.18))
      // abajur: luz quente de cima, de lado, com sombra
      const key = new DirectionalLight('#FFEBC8', 2.4)
      key.position.set(-4, 11, 5)
      key.castShadow = true
      key.shadow.mapSize.set(2048, 2048)
      const sc = key.shadow.camera
      sc.left = -6.5
      sc.right = 6.5
      sc.top = 6.5
      sc.bottom = -6.5
      sc.near = 2
      sc.far = 26
      key.shadow.bias = -0.0004
      key.shadow.normalBias = 0.02
      s.add(key)
      // contraluz fria: contorna os bonecos
      const rim = new DirectionalLight('#9DB4FF', 0.7)
      rim.position.set(5, 4, -7)
      s.add(rim)

      const g = new Group()
      const tile = new BoxGeometry(0.97, 0.14, 0.97)
      const light = new MeshStandardMaterial({ color: LIGHT_SQ, roughness: 0.85, flatShading: true })
      const dark = new MeshStandardMaterial({ color: DARK_SQ, roughness: 0.85, flatShading: true })
      for (let f = 0; f < 8; f++)
        for (let r = 0; r < 8; r++) {
          const m = new Mesh(tile, (f + r) % 2 === 1 ? light : dark)
          // pedras levemente desniveladas: parece tabuleiro de pedra de verdade
          m.position.set(f - 3.5, -0.07 - ((f * 7 + r * 3) % 5) * 0.003, 3.5 - r)
          m.receiveShadow = true
          g.add(m)
        }
      const grout = new Mesh(new BoxGeometry(8.04, 0.12, 8.04), new MeshStandardMaterial({ color: '#2B211B', roughness: 1 }))
      grout.position.y = -0.09
      grout.receiveShadow = true
      const frame = new Mesh(new BoxGeometry(9.3, 0.3, 9.3), new MeshStandardMaterial({ color: WOOD, roughness: 0.7, flatShading: true }))
      frame.position.y = -0.2
      frame.receiveShadow = true
      const base = new Mesh(new BoxGeometry(9.8, 0.3, 9.8), new MeshStandardMaterial({ color: WOOD_DARK, roughness: 0.8, flatShading: true }))
      base.position.y = -0.45
      base.receiveShadow = true
      // mesa embaixo (recebe a sombra do tabuleiro)
      const table = new Mesh(new CylinderGeometry(15, 15, 0.2, 40), new MeshStandardMaterial({ color: '#2A201A', roughness: 1 }))
      table.position.y = -0.7
      table.receiveShadow = true
      g.add(grout, frame, base, table)
      const label = (text: string, x: number, z: number, rot: number) => {
        const m = new Mesh(new PlaneGeometry(0.42, 0.42), new MeshBasicMaterial({ map: textTexture(text, PAPER), transparent: true, depthWrite: false }))
        m.rotation.set(-Math.PI / 2, 0, rot)
        m.position.set(x, -0.045, z)
        g.add(m)
      }
      for (let i = 0; i < 8; i++) {
        label(FILES[i], i - 3.5, 4.33, 0)
        label(FILES[i], i - 3.5, -4.33, Math.PI)
        label(String(i + 1), -4.33, 3.5 - i, 0)
        label(String(i + 1), 4.33, 3.5 - i, Math.PI)
      }
      s.add(g)
    },
    dispose() {
      kit.dispose()
    }
  }
}

export class BruxoEngine {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(36, 1, 0.1, 100)
  private kit: Kit
  private figsGroup = new Group()
  private fxGroup = new Group()
  private marks = new Group()
  /** casa -> boneco (durante a animação, já na casa de destino) */
  private figs = new Map<string, Figure>()
  private seeds = new WeakMap<Figure, number>()
  private props: BruxoProps | null = null
  private lastKey = -1
  private prevBoard: string[] | null = null
  private show: Show | null = null
  private shatters: Shatter[] = []
  private sparks: Spark[] = []
  private sparkGeo = new OctahedronGeometry(1)
  private sparkMats = { w: new MeshBasicMaterial({ color: '#FFE6A0', toneMapped: false, transparent: true }), b: new MeshBasicMaterial({ color: '#FF9A7E', toneMapped: false, transparent: true }) }
  private orb: Mesh
  private flash = new PointLight(LAMP, 0, 4, 1.6)
  private flashT = 0
  private shake = 0
  private motes: Points
  private fallen: { fig: Figure; t: number } | null = null
  private clock = 0
  private lastNow = 0
  private skip = false
  private raf = 0
  private w = 1
  private h = 1
  private yaw = 0
  private pitch = CAM.pitch
  private dist = CAM.dist
  private baseYaw = 0
  private flipped: boolean | null = null
  /** câmera chega um pouco mais perto da briga */
  private focus = { x: 0, z: 0, zoom: 1 }
  private press: { x: number; y: number; yaw: number; pitch: number; moved: boolean; id: number } | null = null
  private ray = new Raycaster()
  private ground = new Plane(new Vector3(0, 1, 0), 0)
  private hl: Record<'from' | 'to' | 'check' | 'sel' | 'cursor', Mesh>
  private markGeo = { dot: new RingGeometry(0.1, 0.17, 20), ring: new RingGeometry(0.38, 0.46, 32) }
  private markMat = { dot: new MeshBasicMaterial({ color: LAMP, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), ring: new MeshBasicMaterial({ color: CORAL, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }) }

  constructor(
    host: HTMLElement,
    private look: BruxoLook = pixelLook()
  ) {
    this.kit = look.kit
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFSoftShadowMap
    const cv = this.renderer.domElement
    cv.className = 'chess3d-canvas smooth'
    host.appendChild(cv)
    look.build(this.scene, this.renderer)

    const plane = (color: string, opacity: number, y: number) => {
      const m = new Mesh(new PlaneGeometry(0.98, 0.98), new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }))
      m.rotation.x = -Math.PI / 2
      m.position.y = y
      m.visible = false
      this.scene.add(m)
      return m
    }
    const cursor = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: outlineTexture(LAMP), transparent: true, depthWrite: false, toneMapped: false }))
    cursor.rotation.x = -Math.PI / 2
    cursor.position.y = 0.014
    cursor.visible = false
    this.scene.add(cursor)
    this.hl = { from: plane(LAMP, 0.22, 0.004), to: plane(LAMP, 0.3, 0.005), check: plane(CORAL, 0.6, 0.006), sel: plane(LAMP, 0.5, 0.007), cursor }

    this.orb = new Mesh(new IcosahedronGeometry(0.075, 1), new MeshBasicMaterial({ color: '#FFF1C4', toneMapped: false }))
    this.orb.visible = false
    this.fxGroup.add(this.orb, this.flash)
    this.scene.add(this.figsGroup, this.fxGroup, this.marks)

    // poeirinha mágica flutuando sobre o tabuleiro
    const n = 70
    const pos: number[] = []
    for (let i = 0; i < n; i++) pos.push((Math.random() - 0.5) * 11, Math.random() * 3.5, (Math.random() - 0.5) * 11)
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    this.motes = new Points(g, new PointsMaterial({ color: '#FFE2A0', size: 0.045, transparent: true, opacity: 0.55, depthWrite: false }))
    this.scene.add(this.motes)

    cv.addEventListener('pointerdown', this.onDown)
    cv.addEventListener('pointermove', this.onMove)
    cv.addEventListener('pointerup', this.onUp)
    cv.addEventListener('pointercancel', this.onCancel)
    cv.addEventListener('wheel', this.onWheel, { passive: false })
    cv.addEventListener('contextmenu', (e) => e.preventDefault())
    // no realista a magia passa de 1 e o bloom faz brilhar
    for (const m of [this.orb.material as MeshBasicMaterial, this.sparkMats.w, this.sparkMats.b]) m.color.multiplyScalar(look.glow)
    this.raf = requestAnimationFrame(this.frame)
  }



  // ---------- peças ----------
  private makeFig(piece: string, sq: string): Figure {
    const f = buildFigure(this.kit, piece)
    f.root.rotation.order = 'YXZ'
    const p = posOf(sq)
    f.root.position.set(p.x, 0, p.z)
    f.root.rotation.y = restYaw(piece)
    f.root.userData = { sq }
    this.seeds.set(f, Math.random() * 100)
    this.figsGroup.add(f.root)
    return f
  }

  private dropFig(f: Figure): void {
    f.root.removeFromParent()
  }

  /** põe os bonecos nas casas do tabuleiro, sem animar */
  private sync(board: readonly string[]): void {
    const want = new Map<string, string>()
    board.forEach((pc, i) => {
      if (pc !== '.') want.set(sqName(i % 8, Math.floor(i / 8)), pc)
    })
    for (const [sq, f] of this.figs) {
      if (want.get(sq) !== f.piece) {
        this.dropFig(f)
        this.figs.delete(sq)
      }
    }
    for (const [sq, pc] of want) {
      const f = this.figs.get(sq)
      if (f) {
        const p = posOf(sq)
        f.root.position.set(p.x, 0, p.z)
        f.root.rotation.set(0, restYaw(pc), 0)
        f.root.scale.setScalar(1)
        f.root.userData.sq = sq
      } else this.figs.set(sq, this.makeFig(pc, sq))
    }
  }

  setProps(p: BruxoProps): void {
    const prev = this.props
    this.props = p
    if (this.flipped !== p.flip) {
      this.flipped = p.flip
      this.baseYaw = (p.flip ? Math.PI : 0) + CAM.side
      this.yaw = this.baseYaw
    }
    if (!prev || prev.board !== p.board) {
      const next = p.moveKey === this.lastKey + 1 && this.prevBoard && p.last && !p.reducedMotion ? planMove(this.prevBoard, p.board, p.last) : null
      if (this.show) this.finishShow()
      if (next) this.startShow(next)
      else this.sync(p.board)
      this.lastKey = p.moveKey
      this.prevBoard = p.board.slice()
    }
    if (!p.loser || (prev?.loser && prev.loser !== p.loser)) this.standUpKing()
    const put = (m: Mesh, sq: string | null) => {
      m.visible = !!sq
      if (sq) {
        const v = posOf(sq)
        m.position.x = v.x
        m.position.z = v.z
      }
    }
    put(this.hl.from, p.last?.from ?? null)
    put(this.hl.to, p.last?.to ?? null)
    put(this.hl.check, p.check)
    put(this.hl.sel, p.sel)
    put(this.hl.cursor, p.cursor)
    this.marks.clear()
    for (const t of p.targets) {
      const v = posOf(t)
      const capture = p.board[fileOf(t) + rankOf(t) * 8] !== '.'
      const m = new Mesh(capture ? this.markGeo.ring : this.markGeo.dot, capture ? this.markMat.ring : this.markMat.dot)
      m.rotation.x = -Math.PI / 2
      m.position.set(v.x, 0.02, v.z)
      this.marks.add(m)
    }
  }

  // ---------- a animação do lance ----------
  private startShow(plan: MovePlan): void {
    const ch = choreograph(plan)
    const figs = new Map<Actor, Figure>()
    for (const a of ch.actors) {
      const f = this.figs.get(a.sq)
      if (!f || f.piece !== a.piece) {
        this.sync(this.props!.board)
        return
      }
      figs.set(a, f)
    }
    const victim = ch.actors.find((a) => a.role === 'victim')
    const victimFig = victim ? figs.get(victim)! : null
    // o mapa já fica como no fim (o clique na casa de destino acha o boneco)
    for (const a of ch.actors) this.figs.delete(a.sq)
    for (const a of ch.actors) {
      if (a.role === 'victim') continue
      const f = figs.get(a)!
      const to = a.role === 'mover' ? plan.mover.to : plan.rook!.to
      f.root.userData.sq = to
      this.figs.set(to, f)
    }
    this.show = { ch, plan, t: 0, cue: 0, figs, victimFig, promoted: null, promoT: 0, freeze: 0, shotFrom: null }
  }

  private finishShow(): void {
    const s = this.show
    if (!s) return
    while (s.cue < s.ch.cues.length) this.fire(s, s.ch.cues[s.cue++].kind, true)
    this.show = null
    this.orb.visible = false
    if (s.promoted) s.promoted.root.scale.setScalar(1)
    // o tabuleiro em que esta animação termina (o novo, se outro lance chegou no meio, anima depois)
    const board = this.prevBoard ?? this.props?.board
    if (board) this.sync(board)
  }

  private fire(s: Show, kind: CueKind, silent = false): void {
    const actor = s.ch.actors[0]
    const mover = s.figs.get(actor)!
    if (!silent) this.props?.onSfx?.(kind)
    if (kind === 'cast' && mover.tip) {
      mover.tip.updateMatrixWorld(true)
      s.shotFrom = mover.tip.getWorldPosition(new Vector3())
    }
    if (kind === 'hit' && s.victimFig) {
      const v = s.victimFig
      const at = v.root.position
      const from = mover.root.position
      let dx = at.x - from.x
      let dz = at.z - from.z
      const len = Math.hypot(dx, dz)
      if (len < 0.05) {
        const p = s.ch.actors[0].segs[0].from
        dx = at.x - p.x
        dz = at.z - p.z
      }
      const l = Math.hypot(dx, dz) || 1
      const power = s.ch.style === 'martelo' ? 1.35 : s.ch.style === 'salto' ? 1.25 : s.ch.style === 'investida' || s.ch.style === 'danca' ? 1.2 : 1
      if (!silent) {
        const sh = new Shatter(v, { x: dx / l, z: dz / l }, power, colorOf(v.piece) === 'w' ? '#E8DCC6' : '#6B5A4E', colorOf(mover.piece) === 'w' ? LAMP : CORAL, this.look.glow)
        this.scene.add(sh.group)
        this.shatters.push(sh)
        s.freeze = 0.075
        this.shake = 0.32 * power
        this.flash.color.set(s.ch.style === 'raio' ? (colorOf(mover.piece) === 'w' ? '#FFE6A0' : '#FF9A7E') : LAMP)
        this.flash.position.set(at.x, 0.6, at.z)
        this.flashT = 1
        this.burst(at.x, 0.5, at.z, colorOf(mover.piece) as Side, 10, 1.6)
      }
      this.dropFig(v)
      s.victimFig = null
      this.orb.visible = false
    }
    if (kind === 'promo' && !s.promoted) {
      const to = s.plan.mover.to
      const promo = s.plan.promo!
      const f = this.makeFig(promo, to)
      f.root.scale.setScalar(silent ? 1 : 0.01)
      s.promoted = f
      s.promoT = 0
      this.figs.set(to, f)
      if (!silent) {
        const p = posOf(to)
        this.burst(p.x, 0.4, p.z, colorOf(promo) as Side, 26, 2.2)
        this.flash.color.set(LAMP)
        this.flash.position.set(p.x, 0.8, p.z)
        this.flashT = 1
      }
      this.dropFig(mover)
    }
  }

  /** faíscas que sobem e somem */
  private burst(x: number, y: number, z: number, side: Side, n: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const m = new Mesh(this.sparkGeo, this.sparkMats[side])
      const s = 0.025 + Math.random() * 0.03
      m.scale.setScalar(s)
      m.position.set(x + (Math.random() - 0.5) * 0.3, y + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.3)
      const a = Math.random() * Math.PI * 2
      const sp = (0.3 + Math.random()) * speed
      this.fxGroup.add(m)
      this.sparks.push({ m, v: new Vector3(Math.sin(a) * sp * 0.6, 0.8 + Math.random() * speed, Math.cos(a) * sp * 0.6), life: 0.7 + Math.random() * 0.6, age: 0, s })
    }
  }

  private standUpKing(): void {
    if (!this.fallen) return
    this.fallen.fig.root.rotation.z = 0
    this.fallen.fig.root.position.y = 0
    this.fallen = null
  }

  private moodOf(sq: string, p: BruxoProps): Mood {
    if (p.sel === sq) return 'ready'
    if (p.check === sq) return 'check'
    if (p.targets.includes(sq)) return 'scared'
    return 'calm'
  }

  private step(dt: number): void {
    const p = this.props
    this.clock += p?.reducedMotion ? 0 : dt
    const s = this.show
    const busy = new Set<Figure>()
    if (s) {
      if (s.freeze > 0) s.freeze -= dt
      else s.t += dt
      while (s.cue < s.ch.cues.length && s.ch.cues[s.cue].t <= s.t) this.fire(s, s.ch.cues[s.cue++].kind)
      for (const a of s.ch.actors) {
        const f = s.figs.get(a)!
        if (a.role === 'victim' && !s.victimFig) continue
        if (a.role === 'mover' && s.promoted) continue
        busy.add(f)
        const sm = sample(a, s.t)
        f.root.position.set(sm.x, sm.y, sm.z)
        f.root.rotation.y = sm.yaw
        const type = typeOf(f.piece)
        applyPose(f, poseOf({ type, act: sm.act, u: sm.u, travel: sm.travel, time: this.clock, seed: this.seeds.get(f) ?? 0, style: s.ch.style ?? STYLE[type], mood: 'calm' }))
        // a magia junta na ponta do cajado antes de sair
        if (f.tip && a.role === 'mover' && sm.act === 'attack' && s.ch.style === 'raio') {
          const g = Math.sin(Math.PI * Math.min(1, sm.u / 0.5))
          f.tip.scale.setScalar(1 + 1.3 * g)
        } else if (f.tip) f.tip.scale.setScalar(1)
      }
      if (s.promoted) {
        s.promoT += dt
        const u = Math.min(1, s.promoT / 0.55)
        // cresce passando um pouco do tamanho e volta
        s.promoted.root.scale.setScalar(Math.max(0.01, u < 0.7 ? (u / 0.7) * 1.18 : 1.18 - ((u - 0.7) / 0.3) * 0.18))
        s.promoted.root.rotation.y = restYaw(s.promoted.piece) + (1 - ease(u)) * Math.PI * 2
        busy.add(s.promoted)
      }
      this.drawShot(s)
      // câmera: chega um pouco mais perto de onde vai ter briga
      const vAt = s.ch.victimAt
      if (vAt && s.t < (s.ch.hit ?? 0) + 0.6 && !this.press) {
        this.focus.x += (vAt.x * 0.3 - this.focus.x) * Math.min(1, dt * 3)
        this.focus.z += (vAt.z * 0.3 - this.focus.z) * Math.min(1, dt * 3)
        this.focus.zoom += (0.86 - this.focus.zoom) * Math.min(1, dt * 3)
      }
      if (s.t >= s.ch.end) this.finishShow()
    }
    if (!this.show || !s?.ch.victimAt || s.t >= (s.ch.hit ?? 0) + 0.6) {
      this.focus.x += (0 - this.focus.x) * Math.min(1, dt * 2)
      this.focus.z += (0 - this.focus.z) * Math.min(1, dt * 2)
      this.focus.zoom += (1 - this.focus.zoom) * Math.min(1, dt * 2)
    }

    // quem está parado respira, a escolhida fica em guarda, as que estão na mira tremem
    if (p) {
      for (const [sq, f] of this.figs) {
        if (busy.has(f)) continue
        const type = typeOf(f.piece)
        applyPose(f, poseOf({ type, act: 'stand', u: 0, travel: 0, time: this.clock, seed: this.seeds.get(f) ?? 0, style: STYLE[type], mood: this.moodOf(sq, p) }))
      }
      // fim de partida: o rei de quem perdeu tomba
      if (p.loser && !this.show) {
        if (!this.fallen) {
          const sq = [...this.figs.keys()].find((k) => {
            const f = this.figs.get(k)!
            return typeOf(f.piece) === 'k' && colorOf(f.piece) === p.loser
          })
          if (sq) {
            this.fallen = { fig: this.figs.get(sq)!, t: p.reducedMotion ? 1 : 0 }
            if (!p.reducedMotion) this.props?.onSfx?.('land')
          }
        }
        if (this.fallen) {
          const f = this.fallen
          f.t = Math.min(1, f.t + dt / 0.9)
          // cai de lado (de qualquer câmera dá para ver) e quica um pouquinho
          const u = f.t
          const e = u < 0.7 ? (u / 0.7) ** 2 : 1 - Math.sin(((u - 0.7) / 0.3) * Math.PI) * 0.08
          f.fig.root.rotation.z = 1.42 * e
          f.fig.root.position.y = 0.17 * e
        }
      }
    }

    // cacos, faíscas, clarão, poeira mágica
    this.shatters = this.shatters.filter((sh) => {
      const alive = sh.update(dt)
      if (!alive) sh.dispose()
      return alive
    })
    this.sparks = this.sparks.filter((k) => {
      k.age += dt
      k.v.y -= 2.2 * dt
      k.m.position.addScaledVector(k.v, dt)
      k.m.rotation.y += dt * 6
      k.m.scale.setScalar(k.s * Math.max(0, 1 - k.age / k.life))
      if (k.age < k.life) return true
      k.m.removeFromParent()
      return false
    })
    this.flashT = Math.max(0, this.flashT - dt * 3.2)
    this.flash.intensity = this.flashT * this.flashT * 9
    this.shake = Math.max(0, this.shake - dt * 1.4)
    if (!p?.reducedMotion) {
      const a = this.motes.geometry.getAttribute('position') as Float32BufferAttribute
      for (let i = 0; i < a.count; i++) {
        let y = a.getY(i) + dt * 0.12
        if (y > 3.5) y = 0.1
        a.setY(i, y)
        a.setX(i, a.getX(i) + Math.sin(this.clock * 0.6 + i) * dt * 0.05)
      }
      a.needsUpdate = true
    }
  }

  private drawShot(s: Show): void {
    const sh = s.ch.shot
    const vAt = s.ch.victimAt
    const on = !!sh && !!vAt && !!s.shotFrom && s.t >= sh.t0 && s.t <= sh.t1
    this.orb.visible = on
    if (!on || !sh || !vAt || !s.shotFrom) return
    const to = new Vector3(vAt.x, 0.45, vAt.z)
    const from = s.shotFrom
    const u = Math.min(1, (s.t - sh.t0) / Math.max(0.01, sh.t1 - sh.t0))
    this.orb.position.lerpVectors(from, to, u)
    this.orb.position.y += Math.sin(Math.PI * u) * 0.25
    this.orb.scale.setScalar(1 + Math.sin(s.t * 40) * 0.15)
    this.flash.position.copy(this.orb.position)
    this.flashT = Math.max(this.flashT, 0.45)
    if (Math.random() < 0.6) {
      const side = colorOf(s.plan.mover.piece) as Side
      this.burst(this.orb.position.x, this.orb.position.y - 0.1, this.orb.position.z, side, 1, 0.3)
    }
  }

  // ---------- entrada ----------
  private ndc(e: PointerEvent): Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect()
    return new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  }

  /** casa sob o ponteiro: o boneco na frente vale (a cabeça passa da casa), senão o chão */
  private squareAt(e: PointerEvent): string | null {
    this.ray.setFromCamera(this.ndc(e), this.camera)
    const hit = this.ray.intersectObjects(
      [...this.figs.values()].map((f) => f.root),
      true
    )[0]
    if (hit) {
      let o: Object3D | null = hit.object
      while (o && !(o.userData as { sq?: string }).sq) o = o.parent
      if (o) return (o.userData as { sq: string }).sq
    }
    const p = new Vector3()
    if (!this.ray.ray.intersectPlane(this.ground, p)) return null
    const f = Math.floor(p.x + 4)
    const r = Math.floor(4 - p.z)
    return f >= 0 && f < 8 && r >= 0 && r < 8 ? sqName(f, r) : null
  }

  private onDown = (e: PointerEvent): void => {
    this.renderer.domElement.setPointerCapture(e.pointerId)
    this.press = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch, moved: false, id: e.pointerId }
  }

  private onMove = (e: PointerEvent): void => {
    const p = this.press
    if (p && p.id === e.pointerId) {
      const dx = e.clientX - p.x
      const dy = e.clientY - p.y
      if (!p.moved && Math.hypot(dx, dy) > 6) p.moved = true
      if (p.moved) {
        this.yaw = Math.max(this.baseYaw - 1.4, Math.min(this.baseYaw + 1.4, p.yaw - dx * 0.008))
        this.pitch = Math.max(0.35, Math.min(1.35, p.pitch + dy * 0.006))
        this.renderer.domElement.style.cursor = 'grabbing'
      }
      return
    }
    const sq = this.squareAt(e)
    this.renderer.domElement.style.cursor = sq && this.props?.clickable(sq) ? 'pointer' : 'grab'
  }

  private onUp = (e: PointerEvent): void => {
    const p = this.press
    this.press = null
    if (!p || p.id !== e.pointerId) return
    this.renderer.domElement.style.cursor = ''
    if (p.moved) return
    const sq = this.squareAt(e)
    if (sq) this.props?.onSquare(sq)
  }

  private onCancel = (): void => {
    this.press = null
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    this.dist = Math.max(7, Math.min(20, this.dist * (e.deltaY > 0 ? 1.08 : 1 / 1.08)))
  }

  resetView(): void {
    this.yaw = this.baseYaw
    this.pitch = CAM.pitch
    this.dist = CAM.dist
  }

  resize(w: number, h: number): void {
    this.w = Math.max(1, w)
    this.h = Math.max(1, h)
    const r = Math.min(2, window.devicePixelRatio || 1)
    const pw = Math.max(1, Math.round(this.w * r))
    const ph = Math.max(1, Math.round(this.h * r))
    this.renderer.setSize(pw, ph, false)
    this.look.resize?.(pw, ph)
    this.camera.aspect = this.w / this.h
    this.camera.updateProjectionMatrix()
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame)
    const dt = this.lastNow ? Math.min(0.05, (now - this.lastNow) / 1000) : 0
    this.lastNow = now
    this.step(dt)
    // nada acontecendo além da respiração: desenha um quadro sim, outro não (poupa bateria)
    const calm = !this.show && !this.shatters.length && !this.sparks.length && !this.press && this.shake === 0 && this.flashT === 0 && Math.abs(this.focus.zoom - 1) < 0.002
    this.skip = calm && !this.skip
    if (this.skip) return
    const d = this.dist * this.focus.zoom
    const cp = Math.cos(this.pitch)
    const fx = this.focus.x
    const fz = this.focus.z
    const k = this.shake * this.shake * 0.12
    this.camera.position.set(fx + Math.sin(this.yaw) * cp * d + (Math.random() - 0.5) * k, Math.sin(this.pitch) * d + (Math.random() - 0.5) * k, fz + Math.cos(this.yaw) * cp * d)
    // olha um pouco além do meio e um pouco para o lado de onde a câmera está: o tabuleiro fica centrado
    const side = -CAM.side * 2.2
    this.camera.lookAt(fx - Math.sin(this.yaw) * 0.8 + Math.cos(this.yaw) * side, -0.2, fz - Math.cos(this.yaw) * 0.8 - Math.sin(this.yaw) * side)
    if (this.look.render) this.look.render(this.renderer, this.scene, this.camera)
    else this.renderer.render(this.scene, this.camera)
  }

  /** onde a casa aparece na tela (px da página); para testes no laboratório */
  screenOf(sq: string): { x: number; y: number } {
    const v = v3(sq).project(this.camera)
    const r = this.renderer.domElement.getBoundingClientRect()
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
  }

  /** a animação do lance ainda está rodando (laboratório e prints) */
  get animating(): boolean {
    return !!this.show || this.shatters.length > 0
  }

  /** relógio da animação em curso (laboratório e prints): agora, o golpe e o fim, em segundos */
  peek(): { t: number; hit: number | null; end: number } | null {
    return this.show ? { t: this.show.t, hit: this.show.ch.hit, end: this.show.ch.end } : null
  }

  /** aproxima a câmera e, se quiser, gira em volta (laboratório e prints) */
  zoom(dist: number, pitch?: number, turn?: number): void {
    this.dist = dist
    if (pitch !== undefined) this.pitch = pitch
    if (turn !== undefined) this.yaw = this.baseYaw + turn
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    const cv = this.renderer.domElement
    cv.removeEventListener('pointerdown', this.onDown)
    cv.removeEventListener('pointermove', this.onMove)
    cv.removeEventListener('pointerup', this.onUp)
    cv.removeEventListener('pointercancel', this.onCancel)
    cv.removeEventListener('wheel', this.onWheel)
    for (const s of this.shatters) s.dispose()
    this.shatters = []
    this.figsGroup.clear()
    this.marks.clear()
    this.fxGroup.clear()
    disposeTree(this.scene)
    this.look.dispose()
    this.sparkGeo.dispose()
    for (const m of Object.values(this.sparkMats)) m.dispose()
    for (const g of Object.values(this.markGeo)) g.dispose()
    for (const m of Object.values(this.markMat)) m.dispose()
    this.orb.geometry.dispose()
    ;(this.orb.material as MeshBasicMaterial).dispose()
    this.flash.dispose()
    this.renderer.dispose()
    cv.remove()
  }
}
