import { useEffect, useRef, useState } from 'react'
import { loadChunk } from '../../../version'
import type { BruxoEngine, BruxoProps } from './engine'

export type BruxoVisual = 'pixel' | 'real'

/**
 * Casca React da cena 3D do Xadrez de bruxo: carrega o motor (e o Three.js) sob demanda, acompanha o
 * tamanho e repassa as props. `resetSeq` muda quando a pessoa pede a câmera de volta. `visual` = 'real'
 * carrega o realista (outro pedaço); para trocar de visual, troque a `key`.
 */
export function Bruxo3D({ width, height, resetSeq, visual = 'pixel', ...props }: BruxoProps & { width: number; height: number; resetSeq: number; visual?: BruxoVisual }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<BruxoEngine | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    let dead = false
    let ro: ResizeObserver | undefined
    const create: Promise<(host: HTMLElement) => BruxoEngine> =
      visual === 'real' ? loadChunk(() => import('./real')).then((m) => m.createRealBruxo) : loadChunk(() => import('./engine')).then((m) => (host: HTMLElement) => new m.BruxoEngine(host))
    void create.then((make) => {
      if (dead) return
      const eng = make(el)
      engineRef.current = eng
      if (import.meta.env.DEV) (window as unknown as { __bruxo3d: BruxoEngine }).__bruxo3d = eng
      ro = new ResizeObserver(() => eng.resize(el.clientWidth, el.clientHeight))
      ro.observe(el)
      eng.resize(el.clientWidth, el.clientHeight)
      eng.setProps(propsRef.current)
      setReady(true)
    })
    return () => {
      dead = true
      ro?.disconnect()
      engineRef.current?.dispose()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    engineRef.current?.setProps(props)
  })

  useEffect(() => {
    if (resetSeq) engineRef.current?.resetView()
  }, [resetSeq])

  return (
    <div ref={hostRef} className="chess3d" style={{ width, height }}>
      {!ready && <span className="chess3d-loading pixel-font">{visual === 'real' ? 'Polindo o mármore...' : 'Acordando as peças...'}</span>}
    </div>
  )
}
