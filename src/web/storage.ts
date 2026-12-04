import { MAX_NAME_LENGTH } from '../shared/protocol'
import { RoutePrefSchema, type RoutePref } from '../shared/sfu'

/**
 * Tudo que o JanJa lembra fica no localStorage deste navegador, com prefixo "janja.".
 * Leitura e escrita nunca quebram a página: modo anônimo ou storage cheio só fazem
 * o app esquecer.
 */
const PREFIX = 'janja.'

function load(key: string): string {
  try {
    return localStorage.getItem(PREFIX + key) ?? ''
  } catch {
    return ''
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value)
  } catch {
    /* armazenamento indisponível: segue sem lembrar */
  }
}

function loadJson<T>(key: string, fallback: T): T {
  const raw = load(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

const saveJson = (key: string, value: unknown): void => save(key, JSON.stringify(value))

// ---------- identidade ----------

export const cleanName = (name: string): string => name.trim().slice(0, MAX_NAME_LENGTH)
export const savedName = (): string => cleanName(load('name'))
export const saveName = (name: string): void => save('name', cleanName(name))

/** A chave de host fica no navegador de quem criou a sala: recarregar a página mantém o papel. */
export const hostKeyFor = (roomId: string): string | undefined => load(`host.${roomId}`) || undefined
export const saveHostKey = (roomId: string, key: string): void => save(`host.${roomId}`, key)

// ---------- helper do controle remoto ----------

/** Token do pareamento com o JanJa Helper deste PC. Vale só neste navegador. */
export const getHelperToken = (): string | undefined => load('helperToken') || undefined
export const setHelperToken = (token: string | undefined): void => {
  try {
    if (token) localStorage.setItem(PREFIX + 'helperToken', token)
    else localStorage.removeItem(PREFIX + 'helperToken')
  } catch {
    /* sem armazenamento: pareia de novo na próxima */
  }
}

/** Identidade estável desta pessoa neste navegador: recupera a cadeira do jogo ao reconectar. */
export function clientId(): string {
  const saved = load('clientId')
  if (/^[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const id = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  save('clientId', id)
  return id
}

// ---------- preferências ----------

export interface Prefs {
  /** mic começa desligado até a pessoa ligar uma vez; depois vale a última escolha */
  micMuted: boolean
  presetId: string
  approval: boolean
  sinkId: string
  /** volume por pessoa, guardado pelo apelido (o id muda a cada entrada) */
  volumes: Record<string, number>
  sidebarOpen: boolean
  showStats: boolean
  /** campainha de pedido de entrada e som de tela compartilhada */
  sounds: boolean
  /** versão do tour da sala já vista (0 = nunca) */
  tourDone: number
  /** resposta à pergunta da primeira visita: 'ask' = ainda não perguntou */
  tourAnswer: 'ask' | 'yes' | 'no'
  /** versão do tour da Home já vista */
  homeTourDone: number
  /** música da mesa de jogo e o volume dela (0..1) */
  musicOn: boolean
  musicVolume: number
  /** compartilhar a tela com o som do navegador junto (tem eco: a voz dos amigos volta para eles) */
  shareBrowserAudio: boolean
  /** supressão de ruído do microfone (filtro do navegador); começa ligada */
  micNoiseSuppression: boolean
  /** corta-ruído do mic: nível (0..1) abaixo do qual nada é enviado; 0 = desligado */
  micGate: number
  /** chat do canal aberto ao lado da tela ou recolhido */
  chatMode: 'coluna' | 'fechado'
  /** por onde a minha tela vai: automático, sempre direta (P2P) ou sempre pelo servidor da Cloudflare */
  screenRoute: RoutePref
  /** truco: painel com a ordem das cartas e as regras aberto ao lado da mesa */
  trucoGuide: boolean
  /** xadrez: tabuleiro em 3D em vez de visto de cima */
  chess3d: boolean
  /** tiro: primeira pessoa (3D) ou visto de cima (2D); null = automático (3D no computador, 2D em aparelho só de toque) */
  tiro3d: boolean | null
  /** Xadrez de bruxo: visual realista ou 8 bits; null = automático (realista no computador, 8 bits em aparelho só de toque) */
  bruxoReal: boolean | null
}

/** Valor salvo que não é uma rota conhecida (versão antiga, edição à mão) volta para o automático. */
export function parseRoutePref(value: unknown): RoutePref {
  const r = RoutePrefSchema.safeParse(value)
  return r.success ? r.data : 'auto'
}

/** Valor salvo que não é true nem false (versão antiga, edição à mão) volta para o automático (null). */
export const parseTiro3d = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null)

const DEFAULT_PREFS: Prefs = {
  micMuted: true,
  presetId: 'auto',
  approval: false,
  sinkId: 'default',
  volumes: {},
  sidebarOpen: true,
  showStats: true,
  sounds: true,
  tourDone: 0,
  tourAnswer: 'ask',
  homeTourDone: 0,
  musicOn: true,
  musicVolume: 0.35,
  shareBrowserAudio: false,
  chatMode: 'coluna',
  screenRoute: 'auto',
  trucoGuide: true,
  chess3d: false,
  tiro3d: null,
  bruxoReal: null,
  micNoiseSuppression: true,
  micGate: 0
}

// compatibilidade com a chave antiga de aprovação
function legacy(): Partial<Prefs> {
  const approval = load('approval')
  return approval ? { approval: approval !== 'false' } : {}
}

/**
 * Migração única: antes o preset era salvo sozinho ao compartilhar (não era escolha consciente).
 * Na primeira vez com o automático, todo mundo passa para ele; depois a escolha da pessoa vale.
 */
function migrateAuto(prefs: Prefs): Prefs {
  if (load('qualityAutoV1')) return prefs
  save('qualityAutoV1', '1')
  // 'auto' (fluidez) e 'auto-nitidez' são escolhas válidas e ficam como estão
  if (prefs.presetId === 'auto' || prefs.presetId === 'auto-nitidez') return prefs
  const next = { ...prefs, presetId: 'auto' }
  saveJson('prefs', next)
  return next
}

/**
 * Migração única: "pedir aprovação" começava ligado e era gravado sozinho ao criar a sala, então o valor salvo
 * não diz se a pessoa escolheu. Agora começa desligado; na primeira vez, todo mundo volta para desligado e
 * depois a escolha da pessoa vale.
 */
function migrateApproval(prefs: Prefs): Prefs {
  if (load('approvalOffV1')) return prefs
  save('approvalOffV1', '1')
  if (!prefs.approval) return prefs
  const next = { ...prefs, approval: false }
  saveJson('prefs', next)
  return next
}

let cache: Prefs | undefined

export function getPrefs(): Prefs {
  if (!cache) {
    const merged = migrateApproval(migrateAuto({ ...DEFAULT_PREFS, ...legacy(), ...loadJson<Partial<Prefs>>('prefs', {}) }))
    cache = { ...merged, screenRoute: parseRoutePref(merged.screenRoute), tiro3d: parseTiro3d(merged.tiro3d), bruxoReal: parseTiro3d(merged.bruxoReal) }
  }
  return cache
}

export function setPrefs(patch: Partial<Prefs>): Prefs {
  cache = { ...getPrefs(), ...patch }
  cache.screenRoute = parseRoutePref(cache.screenRoute)
  cache.tiro3d = parseTiro3d(cache.tiro3d)
  cache.bruxoReal = parseTiro3d(cache.bruxoReal)
  saveJson('prefs', cache)
  return cache
}

export const savedApproval = (): boolean => getPrefs().approval
export const saveApproval = (on: boolean): void => void setPrefs({ approval: on })

export const volumeKey = (kind: 'mic' | 'screen', name: string): string => `${kind}:${name}`

// ---------- salas recentes ----------

export interface RecentRoom {
  roomId: string
  /** nome da sala ("servidor"); salas antigas não têm */
  name?: string
  /** quem estava na sala da última vez (para reconhecer) */
  people: string[]
  host: boolean
  at: number
}

const MAX_RECENT = 6

export const recentRooms = (): RecentRoom[] => loadJson<RecentRoom[]>('recent', []).filter((r) => r && r.roomId)

export function rememberRoom(room: Omit<RecentRoom, 'at'>): void {
  const list = recentRooms().filter((r) => r.roomId !== room.roomId)
  list.unshift({ ...room, at: Date.now() })
  saveJson('recent', list.slice(0, MAX_RECENT))
}

export function forgetRoom(roomId: string): RecentRoom[] {
  const list = recentRooms().filter((r) => r.roomId !== roomId)
  saveJson('recent', list)
  return list
}
