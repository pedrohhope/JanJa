import '@fontsource-variable/pixelify-sans'
import { useState } from 'react'
import type { BruxoSceneProps, SfxName } from '../../contract'
import { DuelFrame } from '../../duel/DuelFrame'
import { CapturedList, pieceName, PromoPicker } from '../../chess/scene/parts'
import { sqIndex, useChessPick } from '../../chess/scene/usePick'
import { getPrefs, setPrefs } from '../../../storage'
import { isTouchOnly, tiro3dOn } from '../../shooter/hudLogic'
import { Bruxo3D, type BruxoVisual } from './Bruxo3D'
import type { CueKind } from './choreo'

/** som de cada momento da animação */
const SFX: Record<CueKind, SfxName> = {
  swing: 'bruxo-golpe',
  cast: 'bruxo-magia',
  leap: 'briga-pulo',
  hit: 'bruxo-quebra',
  land: 'putt',
  promo: 'pegar-vida'
}

/**
 * Xadrez de bruxo: as regras e a escolha do lance são as do xadrez; o tabuleiro é a cena 3D com os
 * bonecos que brigam. Clique na peça e depois na casa; arraste para girar; setas e Enter também valem.
 */
export function BruxoScene({ view, colors, reducedMotion, onMove, onSfx }: BruxoSceneProps) {
  const pk = useChessPick(view, onMove)
  const { flip, myTurn, sel, cursor, setCursor, focused, setFocused, promo, targets, pick, onKey } = pk
  const [resetSeq, setResetSeq] = useState(0)
  /** visual: escolha salva; sem escolha, realista no computador e 8 bits no celular (mais leve) */
  const [visual, setVisual] = useState<BruxoVisual>(() => (tiro3dOn(getPrefs().bruxoReal, isTouchOnly()) ? 'real' : 'pixel'))
  const chooseVisual = (v: BruxoVisual) => {
    setVisual(v)
    setPrefs({ bruxoReal: v === 'real' })
  }
  const youLabel = view.you ? `Você joga de ${view.you.color === 'w' ? 'brancas' : 'pretas'}.` : 'Você está assistindo.'
  const cursorPiece = view.board[sqIndex(cursor)]
  const loser = view.result?.winner ? (view.result.winner === 'w' ? 'b' : 'w') : null

  return (
    <DuelFrame view={view} colors={colors} captured={(c) => <CapturedList view={view} by={c} />}>
      {(size) => (
        <>
          <div className="chess-view-toggle" role="group" aria-label="Visual e câmera">
            <button className={visual === 'pixel' ? 'on' : ''} aria-pressed={visual === 'pixel'} onClick={() => chooseVisual('pixel')} data-tip="Visual 8 bits: mais leve">
              8 bits
            </button>
            <button className={`chess-real-btn ${visual === 'real' ? 'on' : ''}`} aria-pressed={visual === 'real'} onClick={() => chooseVisual('real')} data-tip="Visual realista: mármore, ouro e brilho">
              Real
            </button>
            <button onClick={() => setResetSeq((n) => n + 1)} aria-label="Câmera de volta ao lugar" data-tip="Câmera de volta ao lugar">
              ↺
            </button>
          </div>
          <div
            className={`chess3d-wrap ${myTurn ? 'my-turn' : ''}`}
            tabIndex={0}
            role="application"
            aria-label={`Xadrez de bruxo. ${youLabel} Clique na peça e depois na casa; arraste para girar. Setas andam pelas casas, Enter escolhe.`}
            onKeyDown={onKey}
            onFocus={(e) => setFocused(e.currentTarget.matches(':focus-visible'))}
            onBlur={() => setFocused(false)}
          >
            <Bruxo3D
              key={visual}
              visual={visual}
              width={size}
              height={size}
              resetSeq={resetSeq}
              board={view.board}
              flip={flip}
              sel={sel}
              targets={targets}
              last={view.lastMove}
              check={view.check}
              cursor={focused ? cursor : null}
              myTurn={myTurn}
              reducedMotion={reducedMotion}
              moveKey={view.moves.length}
              loser={loser}
              onSfx={onSfx ? (c) => onSfx(SFX[c]) : undefined}
              clickable={(s) => myTurn && !promo && (!!view.legal[s] || (!!sel && targets.includes(s)))}
              onSquare={(s) => {
                if (!myTurn || promo) return
                setCursor(s)
                pick(s)
              }}
            />
          </div>
          <div className="sr-only" aria-live="polite">
            {focused ? `${cursor}: ${cursorPiece === '.' ? 'vazia' : pieceName(cursorPiece)}${sel ? `. Escolhida: ${sel}` : ''}` : ''}
          </div>
          {promo && view.you && <PromoPicker color={view.you.color} onPick={pk.choosePromo} onCancel={() => pk.setPromo(null)} />}
        </>
      )}
    </DuelFrame>
  )
}
