import { useEffect, useState, type KeyboardEvent } from 'react'
import { typeOf, type Promo } from '../../../../shared/games/chess/rules'
import type { ChessView } from '../../../../shared/games/chess/types'

const FILES = 'abcdefgh'
export const sqName = (f: number, r: number): string => FILES[f] + String(r + 1)
export const sqIndex = (s: string): number => s.charCodeAt(0) - 97 + (Number(s[1]) - 1) * 8
export const fileOf = (s: string): number => s.charCodeAt(0) - 97
export const rankOf = (s: string): number => Number(s[1]) - 1

/**
 * Escolha do lance, igual em todo tabuleiro de xadrez (2D, 3D e o de bruxo): peça escolhida, destinos,
 * cursor do teclado (setas, Enter, Esc) e a pergunta da promoção. Quem desenha só chama `pick(casa)`.
 */
export function useChessPick(view: ChessView, onMove: (from: string, to: string, promo?: Promo) => void) {
  const flip = view.you?.color === 'b'
  const myTurn = !!view.you && view.turn === view.you.color && !view.result
  const [sel, setSel] = useState<string | null>(null)
  const [cursor, setCursor] = useState(flip ? 'e7' : 'e2')
  const [focused, setFocused] = useState(false)
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null)

  useEffect(() => {
    setSel(null)
    setPromo(null)
  }, [view.moves.length, view.turn, myTurn])

  const targets = sel ? (view.legal[sel] ?? []) : []

  // casa <-> posição na tela (de pretas, o tabuleiro vira)
  const col = (s: string) => (flip ? 7 - fileOf(s) : fileOf(s))
  const row = (s: string) => (flip ? rankOf(s) : 7 - rankOf(s))
  const at = (c: number, r: number) => (flip ? sqName(7 - c, r) : sqName(c, 7 - r))

  /** manda o lance; peão chegando no fim pergunta antes no que vira (devolve false) */
  const tryMove = (from: string, to: string): boolean => {
    const p = view.board[sqIndex(from)]
    setSel(null)
    if (typeOf(p) === 'p' && (rankOf(to) === 7 || rankOf(to) === 0)) {
      setPromo({ from, to })
      return false
    }
    onMove(from, to)
    return true
  }

  const pick = (s: string) => {
    if (sel && targets.includes(s)) tryMove(sel, s)
    else if (view.legal[s] && sel !== s) setSel(s)
    else setSel(null)
  }

  const onKey = (e: KeyboardEvent<Element>) => {
    const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (d[e.key] || e.key === 'Enter' || e.key === ' ') setFocused(true)
    if (d[e.key]) {
      e.preventDefault()
      const c = Math.min(7, Math.max(0, col(cursor) + d[e.key][0]))
      const r = Math.min(7, Math.max(0, row(cursor) + d[e.key][1]))
      setCursor(at(c, r))
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (myTurn) pick(cursor)
    } else if (e.key === 'Escape' && sel) {
      e.stopPropagation()
      setSel(null)
    }
  }

  const choosePromo = (p: Promo) => {
    if (promo) onMove(promo.from, promo.to, p)
    setPromo(null)
  }

  return { flip, myTurn, sel, setSel, cursor, setCursor, focused, setFocused, promo, setPromo, targets, col, row, at, tryMove, pick, onKey, choosePromo }
}
