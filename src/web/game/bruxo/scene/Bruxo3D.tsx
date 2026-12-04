import { useEffect, useRef, useState } from 'react'
import { loadChunk } from '../../../version'
import type { BruxoEngine, BruxoProps } from './engine'

/**
 * Casca React da cena 3D do Xadrez de bruxo: carrega o motor (e o Three.js) sob demanda, acompanha o
 * tamanho e repassa as props. `resetSeq` muda quando a pessoa pede a câmera de volta.
 */
export function Bruxo3D({ width, height, resetSeq, ...props }: BruxoProps & { width: number; height: number; resetSeq: number }) {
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
    void loadChunk(() => import('./engine')).then((m) => {
      if (dead) return
      const eng = new m.BruxoEngine(el)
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
      {!ready && <span className="chess3d-loading pixel-font">Acordando as peças...</span>}
    </div>
  )
}
