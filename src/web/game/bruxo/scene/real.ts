/**
 * Visual realista do Xadrez de bruxo: os mesmos bonecos e a mesma coreografia do 8 bits, mas em mármore
 * polido (branco com veio cinza; negro com veio dourado), ouro e aço de verdade, veludo nas roupas,
 * geometria lisa de borda arredondada. Tabuleiro de mármore na moldura de madeira entalhada do xadrez
 * realista, reflexo de uma sala (RoomEnvironment), holofote com sombra macia e brilho (bloom) nos olhos,
 * na magia e nos golpes. Tudo gerado por código: o mármore vem de `marble.ts`, a madeira de `wood.ts`.
 *
 * Fica num pedaço separado: o Bruxo3D só carrega quando a pessoa escolhe "Real".
 */
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  SpotLight,
  SRGBColorSpace,
  Vector2,
  WebGLRenderTarget,
  type Texture
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { FRAME, FRAME_SIZE, frameTexture, TABLE, woodTexture } from '../../chess/scene3d/real'
import { paintGrain } from '../../chess/scene3d/wood'
import { BruxoEngine, type BruxoLook } from './engine'
import { Kit, type SideMats } from './figures'
import { paintMail } from './mail'
import { paintMarble, type MarbleOpts } from './marble'

const BG = '#100C0A'
/** casas: mármore creme (travertino) e marrom imperador com veio dourado */
const SQ_LIGHT = { base: '#D6C7AE', vein: '#A29078' }
const SQ_DARK = { base: '#33241C', vein: '#7A5E42' }

function marbleTexture(size: number, base: string, vein: string, o: MarbleOpts): CanvasTexture {
  const cv = document.createElement('canvas')
  cv.width = size
  cv.height = size
  const ctx = cv.getContext('2d')!
  const img = ctx.createImageData(size, size)
  paintMarble(img.data, size, 0, 0, size, size, base, vein, o)
  ctx.putImageData(img, 0, 0)
  const tex = new CanvasTexture(cv)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = tex.wrapT = RepeatWrapping
  return tex
}

/** as 64 casas, cada uma com o seu veio, e o rejunte fino entre elas */
function boardTexture(): CanvasTexture {
  const S = 128
  const N = S * 8
  const cv = document.createElement('canvas')
  cv.width = N
  cv.height = N
  const ctx = cv.getContext('2d')!
  const img = ctx.createImageData(N, N)
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const light = (f + r) % 2 === 1
      const c = light ? SQ_LIGHT : SQ_DARK
      // canvas: linha 0 = fileira 8 (lado das pretas, -z)
      paintMarble(img.data, N, f * S, (7 - r) * S, S, S, c.base, c.vein, { seed: f * 8 + r + 3, angle: ((f * 3 + r * 5) % 7) * 0.45, scale: 0.016, sharp: light ? 14 : 18 })
    }
  ctx.putImageData(img, 0, 0)
  ctx.strokeStyle = 'rgba(20, 14, 10, 0.55)'
  ctx.lineWidth = 2
  for (let i = 1; i < 8; i++) {
    ctx.beginPath()
    ctx.moveTo(i * S, 0)
    ctx.lineTo(i * S, N)
    ctx.moveTo(0, i * S)
    ctx.lineTo(N, i * S)
    ctx.stroke()
  }
  const tex = new CanvasTexture(cv)
  tex.colorSpace = SRGBColorSpace
  return tex
}

/** cota de malha: anéis claros sobre o vão escuro (multiplica a cor do metal) */
function mailTexture(): CanvasTexture {
  const N = 128
  const cv = document.createElement('canvas')
  cv.width = N
  cv.height = N
  const ctx = cv.getContext('2d')!
  const img = ctx.createImageData(N, N)
  paintMail(img.data, N, N, '#1A1817', '#FFFFFF', 8)
  ctx.putImageData(img, 0, 0)
  const tex = new CanvasTexture(cv)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.repeat.set(10, 3)
  return tex
}

/** veio da madeira do cajado (corre ao longo da altura; a cor vem do material) */
function staffGrain(): CanvasTexture {
  const tex = woodTexture(128, 256, (img) => paintGrain(img.data, 128, 0, 0, 128, 256, '#6E6E6E', '#FFFFFF', { seed: 17, alongY: true, rings: 7, wobble: 22 }))
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.repeat.set(2, 3)
  return tex
}

function realMats(textures: Texture[]): Record<'w' | 'b', SideMats> {
  const mail = mailTexture()
  const grain = staffGrain()
  textures.push(mail, grain)
  const white = marbleTexture(512, '#E6E0D6', '#9C948A', { seed: 4, scale: 0.02, sharp: 18 })
  const black = marbleTexture(512, '#191513', '#B08A55', { seed: 9, scale: 0.02, sharp: 22 })
  for (const t of [white, black]) t.repeat.set(2, 2)
  textures.push(white, black)
  const glowing = (hex: string, k: number) => new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(k), toneMapped: false })
  return {
    w: {
      // aço polido, quase espelho
      armor: new MeshStandardMaterial({ color: '#DCE0E6', metalness: 1, roughness: 0.17, side: DoubleSide }),
      mail: new MeshStandardMaterial({ map: mail, color: '#C9CDD2', metalness: 1, roughness: 0.42 }),
      leather: new MeshStandardMaterial({ color: '#6E4A2F', roughness: 0.72 }),
      wood: new MeshPhysicalMaterial({ map: grain, color: '#B98552', roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
      veil: new MeshPhysicalMaterial({ color: '#FFF6E4', emissive: '#FFE2B0', emissiveIntensity: 0.25, roughness: 0.6, sheen: 1, sheenColor: new Color('#FFFFFF'), transparent: true, opacity: 0.45, depthWrite: false, side: DoubleSide }),
      hair: new MeshPhysicalMaterial({ color: '#EDEAE4', roughness: 0.85, sheen: 1, sheenColor: new Color('#FFFFFF'), sheenRoughness: 0.4 }),
      stone: new MeshPhysicalMaterial({ map: white, roughness: 0.26, clearcoat: 0.6, clearcoatRoughness: 0.12, sheen: 0.25, sheenColor: new Color('#FFF6EA') }),
      trim: new MeshPhysicalMaterial({ map: white, color: '#CFC5B6', roughness: 0.36, clearcoat: 0.4 }),
      metal: new MeshStandardMaterial({ color: '#D9DCE0', metalness: 1, roughness: 0.2 }),
      cloth: new MeshPhysicalMaterial({ color: '#25386F', roughness: 0.9, sheen: 1, sheenColor: new Color('#9DB2F0'), sheenRoughness: 0.45 }),
      accent: new MeshStandardMaterial({ color: '#E9BC5C', metalness: 1, roughness: 0.24 }),
      eye: glowing('#FFC94A', 4),
      orb: glowing('#FFE6A0', 1.8)
    },
    b: {
      // aço enegrecido (brunido a fogo)
      armor: new MeshStandardMaterial({ color: '#34302F', metalness: 1, roughness: 0.27, side: DoubleSide }),
      mail: new MeshStandardMaterial({ map: mail, color: '#4A4544', metalness: 1, roughness: 0.5 }),
      leather: new MeshStandardMaterial({ color: '#2E1F16', roughness: 0.7 }),
      wood: new MeshPhysicalMaterial({ map: grain, color: '#4A2C1C', roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
      veil: new MeshPhysicalMaterial({ color: '#C07888', emissive: '#FF6A7E', emissiveIntensity: 0.22, roughness: 0.6, sheen: 1, sheenColor: new Color('#FFB0BC'), transparent: true, opacity: 0.45, depthWrite: false, side: DoubleSide }),
      hair: new MeshPhysicalMaterial({ color: '#5E5650', roughness: 0.85, sheen: 1, sheenColor: new Color('#B8AEA6'), sheenRoughness: 0.4 }),
      stone: new MeshPhysicalMaterial({ map: black, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06 }),
      trim: new MeshPhysicalMaterial({ color: '#0F0C0B', roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
      metal: new MeshStandardMaterial({ color: '#5C5753', metalness: 1, roughness: 0.28 }),
      cloth: new MeshPhysicalMaterial({ color: '#5A0C16', roughness: 0.9, sheen: 1, sheenColor: new Color('#E2566A'), sheenRoughness: 0.45 }),
      accent: new MeshStandardMaterial({ color: '#C0704E', metalness: 1, roughness: 0.26 }),
      eye: glowing('#FF7A6B', 4),
      orb: glowing('#FF9A7E', 1.8)
    }
  }
}

export function realLook(): BruxoLook {
  const textures: Texture[] = []
  const kit = new Kit({ mats: realMats(textures), smooth: true })
  let composer: EffectComposer | null = null
  let bloom: UnrealBloomPass | null = null
  let envTex: Texture | null = null
  return {
    kit,
    glow: 5,
    build(scene, renderer) {
      renderer.toneMapping = ACESFilmicToneMapping
      renderer.toneMappingExposure = 0.9
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = PCFSoftShadowMap
      const pm = new PMREMGenerator(renderer)
      envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture
      pm.dispose()
      scene.environment = envTex
      scene.environmentIntensity = 0.38
      scene.background = new Color(BG)
      scene.fog = new Fog(BG, 20, 42)
      const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy())

      // holofote quente de cima (um círculo de luz no tabuleiro e o resto da sala no escuro)
      scene.add(new HemisphereLight('#FFE7C4', '#140C08', 0.32))
      const spot = new SpotLight('#FFE3BC', 3.1, 0, 0.62, 0.75, 0)
      spot.position.set(-3.5, 15, 5.5)
      spot.target.position.set(0, 0, 0)
      spot.castShadow = true
      spot.shadow.mapSize.set(2048, 2048)
      spot.shadow.camera.near = 6
      spot.shadow.camera.far = 30
      spot.shadow.bias = -0.00025
      spot.shadow.normalBias = 0.012
      scene.add(spot, spot.target)
      // contraluz fria por trás: contorna os bonecos
      const rim = new DirectionalLight('#A9BEFF', 0.85)
      rim.position.set(6, 5, -8)
      scene.add(rim)

      const top = boardTexture()
      const frameTop = frameTexture()
      const sideWood = woodTexture(512, 64, (img) => paintGrain(img.data, 512, 0, 0, 512, 64, FRAME.dark, FRAME.light, { seed: 42, rings: 3 }))
      const tableTex = woodTexture(1024, 1024, (img) => paintGrain(img.data, 1024, 0, 0, 1024, 1024, TABLE.dark, TABLE.light, { seed: 7, rings: 2, wobble: 40 }))
      tableTex.wrapS = tableTex.wrapT = RepeatWrapping
      tableTex.repeat.set(4, 4)
      for (const t of [top, frameTop, sideWood, tableTex]) {
        t.anisotropy = aniso
        textures.push(t)
      }
      const lacquer = { roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18 }
      const sideMat = new MeshPhysicalMaterial({ map: sideWood, ...lacquer, roughness: 0.45 })
      const topMat = new MeshPhysicalMaterial({ map: top, roughness: 0.2, clearcoat: 0.55, clearcoatRoughness: 0.1 })
      const squares = new Mesh(new BoxGeometry(8, 0.1, 8), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat])
      squares.position.y = -0.05
      squares.receiveShadow = true
      const frame = new Mesh(new BoxGeometry(FRAME_SIZE, 0.32, FRAME_SIZE), sideMat)
      frame.position.y = -0.172
      frame.receiveShadow = true
      frame.castShadow = true
      const lid = new Mesh(new PlaneGeometry(FRAME_SIZE, FRAME_SIZE), new MeshPhysicalMaterial({ map: frameTop, ...lacquer }))
      lid.rotation.x = -Math.PI / 2
      lid.position.y = -0.011
      lid.receiveShadow = true
      const table = new Mesh(new PlaneGeometry(80, 80), new MeshStandardMaterial({ map: tableTex, roughness: 0.7 }))
      table.rotation.x = -Math.PI / 2
      table.position.y = -0.332
      table.receiveShadow = true
      scene.add(squares, frame, lid, table)

      // pós-processamento: imagem em HDR com antisserrilhado, brilho no que passa de 1 e o tom no fim
      const rt = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 })
      composer = new EffectComposer(renderer, rt)
      bloom = new UnrealBloomPass(new Vector2(1, 1), 0.45, 0.4, 2)
      composer.addPass(new RenderPass(scene, null as never))
      composer.addPass(bloom)
      composer.addPass(new OutputPass())
    },
    render(renderer, scene, camera) {
      if (!composer) return renderer.render(scene, camera)
      ;(composer.passes[0] as RenderPass).camera = camera
      composer.render()
    },
    resize(w, h) {
      composer?.setPixelRatio(1)
      composer?.setSize(w, h)
      bloom?.resolution.set(w, h)
    },
    dispose() {
      composer?.dispose()
      bloom?.dispose()
      for (const t of textures) t.dispose()
      envTex?.dispose()
      kit.dispose()
    }
  }
}

/** motor com o visual realista (o Bruxo3D carrega este arquivo só quando a pessoa escolhe "Real") */
export const createRealBruxo = (host: HTMLElement): BruxoEngine => new BruxoEngine(host, realLook())
