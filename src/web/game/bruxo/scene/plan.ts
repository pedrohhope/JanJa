/**
 * O que aconteceu no último lance, tirado do tabuleiro de antes e de depois (puro, sem Three).
 * Quem andou, a torre do roque, quem foi capturado (no en passant fica em outra casa) e a promoção.
 * Se o tabuleiro novo não bate com o lance (alguém entrou no meio, pulou lances), devolve null: a cena
 * só coloca as peças no lugar, sem animar.
 */
import { typeOf } from '../../../../shared/games/chess/rules'

export interface Mover {
  piece: string
  from: string
  to: string
}

export interface MovePlan {
  mover: Mover
  /** a torre que anda junto no roque */
  rook: Mover | null
  /** peça capturada e a casa em que ela estava */
  victim: { piece: string; sq: string } | null
  /** no que o peão virou (letra FEN) */
  promo: string | null
}

const FILES = 'abcdefgh'
export const sqIndex = (s: string): number => s.charCodeAt(0) - 97 + (Number(s[1]) - 1) * 8
export const fileOf = (s: string): number => s.charCodeAt(0) - 97
export const rankOf = (s: string): number => Number(s[1]) - 1
export const sqName = (f: number, r: number): string => FILES[f] + String(r + 1)

export function planMove(prev: readonly string[], next: readonly string[], last: { from: string; to: string }): MovePlan | null {
  const piece = prev[sqIndex(last.from)]
  if (!piece || piece === '.') return null
  const type = typeOf(piece)
  let victim: MovePlan['victim'] = null
  const atTo = prev[sqIndex(last.to)]
  if (atTo !== '.') victim = { piece: atTo, sq: last.to }
  else if (type === 'p' && fileOf(last.from) !== fileOf(last.to)) {
    const sq = sqName(fileOf(last.to), rankOf(last.from))
    victim = { piece: prev[sqIndex(sq)], sq }
  }
  let rook: Mover | null = null
  if (type === 'k' && Math.abs(fileOf(last.to) - fileOf(last.from)) === 2) {
    const r = rankOf(last.from)
    const short = fileOf(last.to) > fileOf(last.from)
    const from = sqName(short ? 7 : 0, r)
    rook = { piece: prev[sqIndex(from)], from, to: sqName(short ? 5 : 3, r) }
  }
  const landed = next[sqIndex(last.to)]
  const promo = landed !== piece ? landed : null

  // confere: o lance aplicado no tabuleiro de antes tem que dar o de agora
  const b = prev.slice()
  b[sqIndex(last.from)] = '.'
  if (victim) b[sqIndex(victim.sq)] = '.'
  if (rook) {
    b[sqIndex(rook.from)] = '.'
    b[sqIndex(rook.to)] = rook.piece
  }
  b[sqIndex(last.to)] = promo ?? piece
  if (b.length !== next.length || b.some((x, i) => x !== next[i])) return null
  if (victim && victim.piece === '.') return null
  return { mover: { piece, from: last.from, to: last.to }, rook, victim, promo }
}
