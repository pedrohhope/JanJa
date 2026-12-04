import { useEffect, useRef } from 'react'
import { colorOf, typeOf, type Color, type PieceType, type Promo } from '../../../../shared/games/chess/rules'
import type { ChessView } from '../../../../shared/games/chess/types'
import { PIECE_SIZE, pieceRuns } from './pieces'

/** Pedaços do tabuleiro do xadrez que o Xadrez de bruxo também usa: peça em pixel, promoção, capturas. */

const CELL = PIECE_SIZE

const NAME: Record<PieceType, [string, boolean]> = {
  p: ['peão', false],
  n: ['cavalo', false],
  b: ['bispo', false],
  r: ['torre', true],
  q: ['dama', true],
  k: ['rei', false]
}

export function pieceName(p: string): string {
  const [n, fem] = NAME[typeOf(p)]
  const c = colorOf(p) === 'w' ? (fem ? 'branca' : 'branco') : fem ? 'preta' : 'preto'
  return `${n} ${c}`
}

/** desenho da peça em coordenadas da casa (0..16) */
export function Piece({ p }: { p: string }) {
  return (
    <>
      {pieceRuns(typeOf(p), colorOf(p) as Color).map((r) => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </>
  )
}

/** Peça solta (fora do tabuleiro): capturas e escolha da promoção. */
export function PieceIcon({ p, size }: { p: string; size: number }) {
  return (
    <svg viewBox={`0 0 ${CELL} ${CELL}`} width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      <Piece p={p} />
    </svg>
  )
}

const ORDER: PieceType[] = ['q', 'r', 'b', 'n', 'p']
const sortCaptured = (xs: string[]): string[] => [...xs].sort((a, b) => ORDER.indexOf(typeOf(a)) - ORDER.indexOf(typeOf(b)))

/** peças que `by` capturou (a cor da peça capturada diz quem capturou) */
export const capturedBy = (view: ChessView, by: Color): string[] =>
  sortCaptured(view.moves.flatMap((m) => (m.captured && colorOf(m.captured) !== by ? [m.captured] : [])))

/** lista das capturas na placa de cada lado */
export function CapturedList({ view, by }: { view: ChessView; by: Color }) {
  const xs = capturedBy(view, by)
  return (
    <span className="chess-captured-list" aria-label={xs.length ? `Capturou: ${xs.map(pieceName).join(', ')}` : undefined}>
      {xs.map((p, i) => (
        <PieceIcon key={i} p={p} size={20} />
      ))}
    </span>
  )
}

export function PromoPicker({ color, onPick, onCancel }: { color: Color; onPick: (p: Promo) => void; onCancel: () => void }) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => first.current?.focus(), [])
  const names: Record<Promo, string> = { q: 'Dama', r: 'Torre', b: 'Bispo', n: 'Cavalo' }
  return (
    <div
      className="chess-promo"
      role="dialog"
      aria-label="Promover o peão"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      <strong className="pixel-font">Virar o quê?</strong>
      <div className="chess-promo-row">
        {(['q', 'r', 'b', 'n'] as const).map((p, i) => (
          <button key={p} ref={i === 0 ? first : undefined} onClick={() => onPick(p)} aria-label={names[p]} data-tip={names[p]}>
            <PieceIcon p={color === 'w' ? p.toUpperCase() : p} size={48} />
          </button>
        ))}
      </div>
      <button className="chess-promo-cancel" onClick={onCancel}>
        Cancelar
      </button>
    </div>
  )
}
