/**
 * Cota de malha gerada por código (puro: o teste importa daqui): anéis em fileiras desencontradas, com o
 * brilho em cima de cada anel e o vão escuro entre eles. Devolve tons de 0 (vão) a 1 (brilho do anel).
 */

/** tom da malha em (x, y); `ring` = distância entre anéis, em pixels */
export function mailTone(x: number, y: number, ring = 8): number {
  const row = Math.floor(y / (ring * 0.75))
  let best = 0
  // o anel mais perto pode ser desta fileira ou da de cima/baixo (eles se sobrepõem)
  for (let dr = -1; dr <= 1; dr++) {
    const r = row + dr
    const cy = (r + 0.5) * ring * 0.75
    const o = r % 2 ? ring / 2 : 0
    const cx = Math.round((x - o) / ring) * ring + o
    const dx = x - cx
    const dy = y - cy
    const d = Math.hypot(dx, dy)
    const R = ring * 0.42
    const t = Math.abs(d - R) / (ring * 0.14)
    if (t < 1) {
      // o lado de cima do anel pega mais luz
      const lit = 0.55 + 0.45 * Math.max(0, -dy / (d || 1))
      best = Math.max(best, (1 - t * t) * lit)
    }
  }
  return best
}

/** pinta a malha num ImageData (RGBA) entre a cor do vão e a do anel */
export function paintMail(out: Uint8ClampedArray, w: number, h: number, gap: string, ring: string, size = 8): void {
  const g = [1, 3, 5].map((i) => parseInt(gap.slice(i, i + 2), 16))
  const r = [1, 3, 5].map((i) => parseInt(ring.slice(i, i + 2), 16))
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const t = mailTone(x, y, size)
      const k = (y * w + x) * 4
      out[k] = g[0] + (r[0] - g[0]) * t
      out[k + 1] = g[1] + (r[1] - g[1]) * t
      out[k + 2] = g[2] + (r[2] - g[2]) * t
      out[k + 3] = 255
    }
}
