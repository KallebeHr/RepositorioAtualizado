// Escolha da imagem de cada item. Sem imagem personalizada, sempre existe uma padrão.
import { foldText, genresOf, artistOf } from './folders.mjs'

export const DEFAULT_COVERS = {
  cantor: '/covers/default-artist.svg',
  estilo: '/covers/default-style.svg',
  pasta: '/covers/default-folder.svg',
  musica: '/covers/default-track.svg',
}
// Notificação e tela de bloqueio aceitam melhor PNG/JPEG do que SVG.
export const MEDIA_FALLBACK = '/icons/icon-512.png'
export const COVER_COLLECTIONS = { cantor: 'cantoresV2', estilo: 'estilosV2' }

const secure = value => typeof value === 'string' && /^https:\/\//i.test(value)

export function coverFromDoc(data = {}) {
  const cover = data.cover
  if (!cover || !secure(cover.url) || !secure(cover.thumbUrl)) return null
  return { url: cover.url, thumbUrl: cover.thumbUrl, version: String(cover.version || ''), updatedAt: Number(cover.updatedAt) || 0 }
}

// Índice por nome sem acento/maiúsculas. O dado fica no documento (ID próprio do
// cantor/estilo), então renomear pelo painel mantém a imagem.
export function buildCoverIndex(docs = []) {
  const index = new Map()
  for (const item of docs) {
    const cover = coverFromDoc(item), key = foldText(item?.nome)
    if (!cover || !key) continue
    const current = index.get(key)
    if (!current || cover.updatedAt >= current.updatedAt) index.set(key, { id: item.id, nome: item.nome, ...cover })
  }
  return index
}

export function lookupCover(index, name) {
  return index?.get(foldText(name)) || null
}

// Música: imagem própria da faixa, depois do cantor, depois do primeiro estilo que tenha imagem.
export function trackCover(track, { cantor, estilo }) {
  if (!track) return null
  if (secure(track.coverUrl)) return { url: track.coverUrl, thumbUrl: track.coverUrl, origin: 'musica' }
  const artist = lookupCover(cantor, artistOf(track))
  if (artist) return { ...artist, origin: 'cantor' }
  for (const genre of genresOf(track)) {
    const style = lookupCover(estilo, genre)
    if (style) return { ...style, origin: 'estilo' }
  }
  return null
}

export function pickSource(cover, size, broken = () => false) {
  const url = cover ? (size === 'full' ? cover.url : cover.thumbUrl) : ''
  return url && !broken(url) ? url : ''
}
