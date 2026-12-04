/**
 * Xadrez de bruxo: as regras, o relógio e a visão são os do xadrez (../chess), sem mudar nada.
 * O que muda é a tela: as peças são bonecos em 3D que andam e brigam (src/web/game/bruxo).
 */
import { chessGame } from '../chess'

export const bruxoGame: typeof chessGame = { ...chessGame, id: 'bruxo', name: 'Xadrez de bruxo' }
