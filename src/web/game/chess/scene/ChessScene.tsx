import '@fontsource-variable/pixelify-sans'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { typeOf } from '../../../../shared/games/chess/rules'
import type { ChessSceneProps } from '../../contract'
import { getPrefs, setPrefs } from '../../../storage'
import { DuelFrame } from '../../duel/DuelFrame'
import { Chess3D } from '../scene3d/Chess3D'
import { CHEAT_START, cheatDone, cheatStep } from '../cheat'
import { PIECE_SIZE } from './pieces'
import { CapturedList, Piece, pieceName, PromoPicker } from './parts'
import { fileOf, rankOf, sqIndex, sqName, useChessPick } from './usePick'

const CELL = PIECE_SIZE
const BOARD = CELL * 8
const LIGHT = '#C9B79C'
const DARK = '#8C6E58'
const FILES = 'abcdefgh'

type ViewMode = '2d' | '3d' | 'real'
/**
 * O botão "Real" é segredo: aparece com o código (cima, cima, baixo, baixo, esquerda, direita) durante a
 * partida e fica até fechar a aba (não vai para as preferências). Fica fora do componente para
 * sobreviver à próxima partida.
 */
const secret = { unlocked: false, real: false }

/** Tabuleiro do xadrez: arrastar ou clicar na peça e depois na casa. Teclado: setas, Enter e Esc. */
export function ChessScene({ view, colors, reducedMotion, onMove }: ChessSceneProps) {
  const pk = useChessPick(view, onMove)
  const { flip, myTurn, sel, setSel, cursor, setCursor, focused, setFocused, promo, targets, col, row, at, pick, onKey } = pk
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ from: string; x: number; y: number; moved: boolean; wasSel: boolean } | null>(null)
  /** lance que eu soltei arrastando: não anima de novo */
  const dropped = useRef<string | null>(null)
  /** 2D, 3D (escolha de cada pessoa, fica salva) ou o realista (segredo, só nesta aba) */
  const [mode, setMode] = useState<ViewMode>(() => (secret.unlocked && secret.real ? 'real' : getPrefs().chess3d ? '3d' : '2d'))
  const three = mode !== '2d'
  const [resetSeq, setResetSeq] = useState(0)
  const chooseView = (m: ViewMode) => {
    setMode(m)
    secret.real = m === 'real'
    if (m !== 'real') setPrefs({ chess3d: m === '3d' })
  }
  const [unlocked, setUnlocked] = useState(secret.unlocked)
  /** acabou de liberar: o botão pisca e aparece o aviso */
  const [justUnlocked, setJustUnlocked] = useState(false)
  const playing = !view.result

  // o código secreto: setas em qualquer lugar da página (menos em campo de texto), só com a partida rolando
  useEffect(() => {
    if (unlocked || !playing) return
    let st = CHEAT_START
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.repeat) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      st = cheatStep(st, e.key, performance.now())
      if (!cheatDone(st)) return
      secret.unlocked = true
      setUnlocked(true)
      setJustUnlocked(true)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [unlocked, playing])

  useEffect(() => {
    if (!justUnlocked) return
    const id = setTimeout(() => setJustUnlocked(false), 3200)
    return () => clearTimeout(id)
  }, [justUnlocked])

  useEffect(() => setDrag(null), [view.moves.length, view.turn, myTurn])

  const tryMove = (from: string, to: string, viaDrag = false) => {
    dropped.current = viaDrag ? from + to : null
    pk.tryMove(from, to)
  }

  const toBoard = (e: PointerEvent): { x: number; y: number; sq: string | null } => {
    const r = svgRef.current!.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * BOARD
    const y = ((e.clientY - r.top) / r.height) * BOARD
    const c = Math.floor(x / CELL)
    const rw = Math.floor(y / CELL)
    return { x, y, sq: c >= 0 && c < 8 && rw >= 0 && rw < 8 ? at(c, rw) : null }
  }

  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if (!myTurn || promo) return
    const { x, y, sq } = toBoard(e)
    if (!sq) return
    setCursor(sq)
    if (sel && targets.includes(sq)) return tryMove(sel, sq)
    if (!view.legal[sq]) return setSel(null)
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ from: sq, x, y, moved: false, wasSel: sel === sq })
    setSel(sq)
  }
  const onMoveP = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag) return
    const { x, y } = toBoard(e)
    const moved = drag.moved || Math.hypot(x - drag.x, y - drag.y) > 3
    setDrag({ ...drag, x, y, moved })
  }
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag) return
    const { sq } = toBoard(e)
    setDrag(null)
    if (sq && sq !== drag.from && view.legal[drag.from]?.includes(sq)) tryMove(drag.from, sq, true)
    else if (sq === drag.from && drag.wasSel && !drag.moved) setSel(null)
  }

  const last = view.lastMove
  const slideKey = view.moves.length
  const slide: CSSProperties | undefined =
    last && !reducedMotion && dropped.current !== last.from + last.to
      ? ({ '--dx': `${(col(last.from) - col(last.to)) * CELL}px`, '--dy': `${(row(last.from) - row(last.to)) * CELL}px` } as CSSProperties)
      : undefined

  const cursorPiece = view.board[sqIndex(cursor)]
  const youLabel = view.you ? `Você joga de ${view.you.color === 'w' ? 'brancas' : 'pretas'}.` : 'Você está assistindo.'

  return (
    <DuelFrame
      view={view}
      colors={colors}
      captured={(c) => <CapturedList view={view} by={c} />}
    >
      {(size) => (
        <>
          <div className="chess-view-toggle" role="group" aria-label="Como ver o tabuleiro">
            <button className={mode === '2d' ? 'on' : ''} aria-pressed={mode === '2d'} onClick={() => chooseView('2d')} data-tip="Tabuleiro visto de cima">
              2D
            </button>
            <button className={mode === '3d' ? 'on' : ''} aria-pressed={mode === '3d'} onClick={() => chooseView('3d')} data-tip="Tabuleiro em 3D: arraste para girar, roda para aproximar">
              3D
            </button>
            {unlocked && (
              <button
                className={`chess-real-btn ${mode === 'real' ? 'on' : ''} ${justUnlocked ? 'cheat-pop' : ''}`}
                aria-pressed={mode === 'real'}
                onClick={() => chooseView('real')}
                data-tip="Tabuleiro realista: madeira, sombra e reflexo"
              >
                Real
              </button>
            )}
            {justUnlocked && (
              <span className="chess-cheat-toast pixel-font" role="status">
                Truque liberado!
              </span>
            )}
            {three && (
              <button onClick={() => setResetSeq((n) => n + 1)} aria-label="Câmera de volta ao lugar" data-tip="Câmera de volta ao lugar">
                ↺
              </button>
            )}
          </div>
          {three ? (
            <div
              className={`chess3d-wrap ${myTurn ? 'my-turn' : ''}`}
              tabIndex={0}
              role="application"
              aria-label={`Tabuleiro de xadrez em 3D${mode === 'real' ? ', realista' : ''}. ${youLabel} Clique na peça e depois na casa; arraste para girar. Setas andam pelas casas, Enter escolhe.`}
              onKeyDown={onKey}
              onFocus={(e) => setFocused(e.currentTarget.matches(':focus-visible'))}
              onBlur={() => setFocused(false)}
            >
              <Chess3D
                key={mode}
                look={mode === 'real' ? 'real' : 'pixel'}
                size={size}
                resetSeq={resetSeq}
                board={view.board}
                flip={flip}
                sel={sel}
                targets={targets}
                last={last}
                check={view.check}
                cursor={focused ? cursor : null}
                myTurn={myTurn}
                reducedMotion={reducedMotion}
                moveKey={view.moves.length}
                clickable={(s) => myTurn && !promo && (!!view.legal[s] || (!!sel && targets.includes(s)))}
                onSquare={(s) => {
                  if (!myTurn || promo) return
                  setCursor(s)
                  pick(s)
                }}
              />
            </div>
          ) : (
            <svg
              ref={svgRef}
              className={`chess-board ${myTurn ? 'my-turn' : ''}`}
              viewBox={`0 0 ${BOARD} ${BOARD}`}
              width={size}
              height={size}
              shapeRendering="crispEdges"
              tabIndex={0}
              role="application"
              aria-label={`Tabuleiro de xadrez. ${youLabel} Setas andam pelas casas, Enter escolhe a peça e a casa.`}
              onPointerDown={onDown}
              onPointerMove={onMoveP}
              onPointerUp={onUp}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={onKey}
              onFocus={(e) => setFocused(e.currentTarget.matches(':focus-visible'))}
              onBlur={() => setFocused(false)}
            >
              {Array.from({ length: 64 }, (_, i) => {
                const c = i % 8
                const r = Math.floor(i / 8)
                const s = at(c, r)
                const light = (fileOf(s) + rankOf(s)) % 2 === 1
                return <rect key={s} x={c * CELL} y={r * CELL} width={CELL} height={CELL} fill={light ? LIGHT : DARK} />
              })}
              {last && [last.from, last.to].map((s) => <rect key={`l${s}`} x={col(s) * CELL} y={row(s) * CELL} width={CELL} height={CELL} fill="#FFC94A" opacity={0.32} />)}
              {view.check && <rect x={col(view.check) * CELL} y={row(view.check) * CELL} width={CELL} height={CELL} fill="#FF7A6B" opacity={0.75} />}
              {sel && <rect x={col(sel) * CELL} y={row(sel) * CELL} width={CELL} height={CELL} fill="#FFC94A" opacity={0.6} />}
              {/* coordenadas na borda */}
              {Array.from({ length: 8 }, (_, i) => (
                <g key={`c${i}`} className="chess-coord">
                  <text x={i * CELL + CELL - 1} y={BOARD - 1} textAnchor="end" fill={(i + (flip ? 1 : 0)) % 2 === 0 ? LIGHT : DARK}>
                    {flip ? FILES[7 - i] : FILES[i]}
                  </text>
                  <text x={1} y={i * CELL + 4.5} fill={(i + (flip ? 1 : 0)) % 2 === 0 ? DARK : LIGHT}>
                    {flip ? i + 1 : 8 - i}
                  </text>
                </g>
              ))}
              {view.board.map((p, i) => {
                if (p === '.') return null
                const s = sqName(i % 8, Math.floor(i / 8))
                const lifted = drag?.moved && drag.from === s
                const moving = !!slide && s === last?.to
                return (
                  <g key={moving ? `${s}-${slideKey}` : s} transform={`translate(${col(s) * CELL} ${row(s) * CELL})`} opacity={lifted ? 0.35 : 1}>
                    <g className={moving ? 'chess-slide' : undefined} style={moving ? slide : undefined}>
                      <Piece p={p} />
                    </g>
                  </g>
                )
              })}
              {targets.map((s) => {
                const cap = view.board[sqIndex(s)] !== '.' || (typeOf(view.board[sqIndex(sel!)]) === 'p' && fileOf(s) !== fileOf(sel!))
                const cx = col(s) * CELL + CELL / 2
                const cy = row(s) * CELL + CELL / 2
                return cap ? (
                  <circle key={`t${s}`} cx={cx} cy={cy} r={7} fill="none" stroke="#221C19" strokeOpacity={0.55} strokeWidth={1.5} shapeRendering="geometricPrecision" />
                ) : (
                  <circle key={`t${s}`} cx={cx} cy={cy} r={2.4} fill="#221C19" fillOpacity={0.5} shapeRendering="geometricPrecision" />
                )
              })}
              {focused && <rect x={col(cursor) * CELL + 0.5} y={row(cursor) * CELL + 0.5} width={CELL - 1} height={CELL - 1} fill="none" stroke="#FFC94A" strokeWidth={1} />}
              {drag?.moved && (
                <g transform={`translate(${drag.x - CELL / 2} ${drag.y - CELL / 2 - 2})`} pointerEvents="none">
                  <Piece p={view.board[sqIndex(drag.from)]} />
                </g>
              )}
            </svg>
          )}
          <div className="sr-only" aria-live="polite">
            {focused ? `${cursor}: ${cursorPiece === '.' ? 'vazia' : pieceName(cursorPiece)}${sel ? `. Escolhida: ${sel}` : ''}` : ''}
          </div>
          {promo && view.you && (
<PromoPicker color={view.you.color} onPick={pk.choosePromo} onCancel={() => pk.setPromo(null)} />
          )}
        </>
      )}
    </DuelFrame>
  )
}
