/**
 * A peça capturada se despedaça: cada parte do boneco (cabeça, espada, escudo, braço...) vira um caco
 * que voa para longe de quem bateu, quica no tabuleiro e some; junto saem lascas pequenas, poeira e um
 * anel de impacto no chão. Só visual (Math.random à vontade); as geometrias e materiais das partes são
 * os do Kit (não descarta aqui).
 */
import {
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  TetrahedronGeometry,
  Vector3,
  DodecahedronGeometry,
  Quaternion,
  type Material,
  type Object3D
} from 'three'
import type { Figure } from './figures'

interface Bit {
  obj: Object3D
  v: Vector3
  w: Vector3
  /** raio aproximado (para não afundar no chão) */
  r: number
  scale: number
  rest: boolean
}

const G = 11
/** borda do tabuleiro: fora dela os cacos caem até a mesa */
const EDGE = 4.6

const rnd = (a: number, b: number) => a + Math.random() * (b - a)

export class Shatter {
  readonly group = new Group()
  private bits: Bit[] = []
  private dust: { m: Mesh; v: Vector3; s: number }[] = []
  private ring: Mesh
  private age = 0
  private chipGeo = new TetrahedronGeometry(1)
  private dustGeo = new DodecahedronGeometry(1)
  private dustMat: MeshBasicMaterial
  private ringMat: MeshBasicMaterial
  private life: number

  /**
   * @param push direção do golpe no chão (de quem bate para a vítima), normalizada
   * @param power 1 = golpe normal; o martelo e o salto batem mais forte
   */
  constructor(fig: Figure, push: { x: number; z: number }, power: number, dustColor: string, flash: string, glow = 1) {
    this.life = 2.6
    fig.root.updateMatrixWorld(true)
    const center = new Vector3()
    fig.root.getWorldPosition(center)
    center.y += fig.height * 0.45
    const q = new Quaternion()
    const s = new Vector3()
    const mats: Material[] = []
    for (const part of fig.parts) {
      if (fig.base.includes(part)) continue
      const m = new Mesh(part.geometry, part.material)
      part.matrixWorld.decompose(m.position, q, s)
      m.quaternion.copy(q)
      m.scale.copy(s)
      m.castShadow = true
      this.group.add(m)
      const out = m.position.clone().sub(center)
      out.y = Math.max(0, out.y)
      out.normalize()
      const k = rnd(0.7, 1.3) * power
      const v = new Vector3(push.x * rnd(1.4, 2.8) * k + out.x * rnd(0.6, 1.6), rnd(1.6, 3.6) * k, push.z * rnd(1.4, 2.8) * k + out.z * rnd(0.6, 1.6))
      const r = (part.geometry.boundingSphere?.radius ?? 0.05) * Math.max(s.x, s.y, s.z) * 0.6
      this.bits.push({ obj: m, v, w: new Vector3(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)), r, scale: 1, rest: false })
      if (!mats.includes(part.material as Material) && part.material !== fig.eyes[0]?.material) mats.push(part.material as Material)
    }
    // lascas: pedacinhos das cores do boneco
    const n = Math.round(26 * Math.min(1.4, power))
    for (let i = 0; i < n; i++) {
      const size = rnd(0.018, 0.045)
      const m = new Mesh(this.chipGeo, mats[i % mats.length])
      m.scale.setScalar(size)
      m.position.set(center.x + rnd(-0.12, 0.12), rnd(0.1, fig.height * 0.9), center.z + rnd(-0.12, 0.12))
      m.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6))
      m.castShadow = true
      this.group.add(m)
      const a = rnd(0, Math.PI * 2)
      const sp = rnd(0.5, 2.6) * power
      const v = new Vector3(Math.sin(a) * sp + push.x * rnd(0.5, 2.5), rnd(1.5, 4.5) * power, Math.cos(a) * sp + push.z * rnd(0.5, 2.5))
      this.bits.push({ obj: m, v, w: new Vector3(rnd(-20, 20), rnd(-20, 20), rnd(-20, 20)), r: size, scale: size, rest: false })
    }
    // a base esfarela: lascas rasteiras em volta
    const ground = fig.root.position
    for (let i = 0; i < 18; i++) {
      const part = fig.base[i % fig.base.length]
      if (!part) break
      const size = rnd(0.03, 0.06)
      const a = (i / 18) * Math.PI * 2 + rnd(-0.2, 0.2)
      const m = new Mesh(this.chipGeo, part.material as Material)
      m.scale.setScalar(size)
      m.position.set(ground.x + Math.sin(a) * 0.24, 0.05, ground.z + Math.cos(a) * 0.24)
      m.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6))
      m.castShadow = true
      this.group.add(m)
      const sp = rnd(0.6, 1.8) * power
      const v = new Vector3(Math.sin(a) * sp + push.x * rnd(0.2, 1), rnd(0.6, 2), Math.cos(a) * sp + push.z * rnd(0.2, 1))
      this.bits.push({ obj: m, v, w: new Vector3(rnd(-15, 15), rnd(-15, 15), rnd(-15, 15)), r: size, scale: size, rest: false })
    }
    // poeira: bolinhas claras que crescem, sobem devagar e somem
    this.dustMat = new MeshBasicMaterial({ color: dustColor, transparent: true, opacity: 0.55, depthWrite: false })
    for (let i = 0; i < 16; i++) {
      const m = new Mesh(this.dustGeo, this.dustMat)
      const a = rnd(0, Math.PI * 2)
      const d = rnd(0.05, 0.25)
      m.position.set(center.x + Math.sin(a) * d, rnd(0.05, 0.35), center.z + Math.cos(a) * d)
      const sz = rnd(0.05, 0.1)
      m.scale.setScalar(sz)
      this.group.add(m)
      this.dust.push({ m, v: new Vector3(Math.sin(a) * rnd(0.4, 1.2), rnd(0.2, 0.7), Math.cos(a) * rnd(0.4, 1.2)), s: sz })
    }
    // anel de impacto no chão
    this.ringMat = new MeshBasicMaterial({ color: flash, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })
    this.ringMat.color.multiplyScalar(glow)
    this.ring = new Mesh(new RingGeometry(0.8, 1, 32), this.ringMat)
    this.ring.rotation.x = -Math.PI / 2
    this.ring.position.set(center.x, 0.02, center.z)
    this.ring.scale.setScalar(0.2)
    this.group.add(this.ring)
  }

  /** avança `dt` segundos; devolve false quando acabou (aí é só tirar da cena e chamar dispose) */
  update(dt: number): boolean {
    this.age += dt
    const fade = this.age > this.life - 0.8 ? Math.max(0, (this.life - this.age) / 0.8) : 1
    for (const b of this.bits) {
      if (!b.rest) {
        b.v.y -= G * dt
        const p = b.obj.position
        p.addScaledVector(b.v, dt)
        const floor = Math.abs(p.x) < EDGE && Math.abs(p.z) < EDGE ? 0 : -0.55
        if (p.y - b.r < floor) {
          p.y = floor + b.r
          if (b.v.y < -0.6) {
            b.v.y = -b.v.y * 0.32
            b.v.x *= 0.6
            b.v.z *= 0.6
            b.w.multiplyScalar(0.55)
          } else {
            b.v.set(0, 0, 0)
            b.rest = true
          }
        }
        b.obj.rotation.x += b.w.x * dt
        b.obj.rotation.y += b.w.y * dt
        b.obj.rotation.z += b.w.z * dt
      }
      if (fade < 1) b.obj.scale.setScalar(b.scale * fade)
      else if (b.scale !== 1) b.obj.scale.setScalar(b.scale)
    }
    // as partes grandes guardam a escala original (escala 1 no Kit): some encolhendo
    for (const d of this.dust) {
      d.m.position.addScaledVector(d.v, dt)
      d.v.multiplyScalar(1 - 2.2 * dt)
      d.m.scale.setScalar(d.s * (1 + this.age * 2.5))
    }
    this.dustMat.opacity = Math.max(0, 0.55 * (1 - this.age / 1.1))
    const r = Math.min(1, this.age / 0.35)
    this.ring.scale.setScalar(0.2 + r * 0.75)
    this.ringMat.opacity = Math.max(0, 0.9 * (1 - r))
    return this.age < this.life
  }

  dispose(): void {
    this.group.removeFromParent()
    this.group.clear()
    this.chipGeo.dispose()
    this.dustGeo.dispose()
    this.dustMat.dispose()
    this.ringMat.dispose()
    this.ring.geometry.dispose()
  }
}
