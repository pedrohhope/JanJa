/**
 * Mármore gerado por código (puro: o teste importa daqui), para o visual realista do Xadrez de bruxo.
 * Veios finos e tortos (seno deformado por ruído) sobre uma base com nuvens suaves.
 */
import { noise } from '../../chess/scene3d/wood'

function fbm(x: number, y: number, seed: number): number {
  return noise(x, y, seed) * 0.5 + noise(x * 2.03, y * 2.03, seed + 11) * 0.27 + noise(x * 4.1, y * 4.1, seed + 23) * 0.15 + noise(x * 8.3, y * 8.3, seed + 31) * 0.08
}

export interface MarbleOpts {
  seed: number
  /** tamanho dos veios: quanto maior, mais apertados */
  scale?: number
  /** quanto os veios entortam */
  turb?: number
  /** direção dos veios (ângulo em rad) */
  angle?: number
  /** quanto o veio é fino (maior = mais fino) */
  sharp?: number
}

/** tom do mármore em (x, y): 0 = base, 1 = veio */
export function marbleTone(x: number, y: number, o: MarbleOpts): number {
  const s = o.scale ?? 0.012
  const a = o.angle ?? 0.6
  const along = (x * Math.cos(a) + y * Math.sin(a)) * s
  const warp = fbm(x * s * 0.9, y * s * 0.9, o.seed) * (o.turb ?? 7)
  const v = Math.abs(Math.sin(along * 3 + warp))
  const vein = (1 - v) ** (o.sharp ?? 14)
  // veios secundários, mais fracos
  const v2 = Math.abs(Math.sin(along * 7.3 + warp * 1.7 + 1.3))
  const thin = (1 - v2) ** 30 * 0.45
  const cloud = fbm(x * s * 2.5, y * s * 2.5, o.seed + 5) - 0.5
  return Math.max(0, Math.min(1, vein + thin + cloud * 0.22))
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** pinta um retângulo de mármore num ImageData (RGBA) */
export function paintMarble(out: Uint8ClampedArray, w: number, x0: number, y0: number, sw: number, sh: number, base: string, vein: string, o: MarbleOpts): void {
  const b = rgb(base)
  const v = rgb(vein)
  for (let y = y0; y < y0 + sh; y++)
    for (let x = x0; x < x0 + sw; x++) {
      const t = marbleTone(x, y, o)
      const k = (y * w + x) * 4
      out[k] = b[0] + (v[0] - b[0]) * t
      out[k + 1] = b[1] + (v[1] - b[1]) * t
      out[k + 2] = b[2] + (v[2] - b[2]) * t
      out[k + 3] = 255
    }
}
