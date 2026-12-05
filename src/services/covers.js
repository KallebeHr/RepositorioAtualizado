import { shallowRef } from 'vue'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { db } from '@/firebase'
import { buildCoverIndex, lookupCover, trackCover, pickSource, DEFAULT_COVERS, MEDIA_FALLBACK, COVER_COLLECTIONS } from '@/utils/covers.mjs'

// Só os cadastros que possuem imagem são lidos (campo hasCover). O resultado fica em
// memória e no aparelho por 6 horas: trocar de página não gera nova leitura no Firebase.
export const COVERS_TTL_MS = 6 * 60 * 60 * 1000
const STORAGE_KEY = 'repertorio:covers:v1', RETRY_AFTER_FAILURE_MS = 60 * 1000, BROKEN_RETRY_MS = 10 * 60 * 1000
const empty = () => ({ cantor: new Map(), estilo: new Map(), loaded: false })

// Troca o objeto inteiro a cada atualização para o Vue recalcular quem depende dele.
const state = shallowRef(empty())
const broken = shallowRef(new Map())
let loadedAt = 0, failedAt = 0, pending = null, revision = 0

const toPlain = index => [...index.values()].map(({ id, nome, url, thumbUrl, version, updatedAt }) => ({ id, nome, cover: { url, thumbUrl, version, updatedAt } }))
function apply(cantores, estilos, at) {
  state.value = { cantor: buildCoverIndex(cantores), estilo: buildCoverIndex(estilos), loaded: true }
  loadedAt = at
  // O player atualiza a capa da tela de bloqueio quando as imagens chegam depois da música.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('repertorio:covers-ready'))
}
function readStored() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    return saved && Array.isArray(saved.cantor) && Array.isArray(saved.estilo) ? saved : null
  } catch { return null }
}
function writeStored(at) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ at, cantor: toPlain(state.value.cantor), estilo: toPlain(state.value.estilo) })) } catch {}
}
const docs = snap => snap.docs.map(item => ({ ...item.data(), id: item.id }))

export async function loadCovers({ force = false } = {}) {
  if (force) { revision++; loadedAt = 0; pending = null; try { localStorage.removeItem(STORAGE_KEY) } catch {} }
  if (loadedAt && Date.now() - loadedAt < COVERS_TTL_MS) return state.value
  const stored = readStored()
  if (!force && stored && (Date.now() - stored.at < COVERS_TTL_MS || !navigator.onLine)) { apply(stored.cantor, stored.estilo, stored.at); return state.value }
  if (!navigator.onLine) return state.value
  if (pending) return pending
  if (failedAt && Date.now() - failedAt < RETRY_AFTER_FAILURE_MS) return state.value
  const run = revision
  const task = Promise.all(['cantor', 'estilo'].map(kind => getDocs(query(collection(db, COVER_COLLECTIONS[kind]), where('hasCover', '==', true)))))
    .then(([cantores, estilos]) => {
      if (run !== revision) return state.value
      apply(docs(cantores), docs(estilos), Date.now()); failedAt = 0; writeStored(loadedAt)
      return state.value
    })
    // Falha de rede, cota ou permissão nunca quebra a tela: continua com o que já existe.
    .catch(error => { failedAt = Date.now(); console.info('[capas] não foi possível atualizar as imagens.', error?.code || error?.message); return state.value })
    .finally(() => { if (pending === task) pending = null })
  pending = task
  return task
}

export function refreshCovers() { return loadCovers({ force: true }) }

const isBroken = url => { const at = broken.value.get(url); return !!at && Date.now() - at < BROKEN_RETRY_MS }
export function markCoverBroken(url) {
  if (!url || isBroken(url)) return
  broken.value = new Map(broken.value).set(url, Date.now())
}

// Resolve a imagem a exibir. Sempre devolve algo utilizável: personalizada quando existe
// e carrega; do contrário, a imagem padrão do tipo.
export function coverSource({ kind = 'musica', name = '', track = null, size = 'thumb' } = {}) {
  const { cantor, estilo } = state.value
  let cover = null
  if (kind === 'cantor') cover = lookupCover(cantor, name)
  else if (kind === 'estilo' || kind === 'pasta') cover = lookupCover(estilo, name)
  else cover = trackCover(track, { cantor, estilo })
  const custom = pickSource(cover, size, isBroken)
  return { src: custom || DEFAULT_COVERS[kind] || DEFAULT_COVERS.musica, custom: custom || '' }
}

// Para a tela de bloqueio e a notificação: endereço absoluto e formato aceito pelo sistema.
export function mediaArtwork(track) {
  const { cantor, estilo } = state.value
  const cover = trackCover(track, { cantor, estilo })
  const url = pickSource(cover, 'full', isBroken)
  const absolute = value => { try { return new URL(value, location.origin).href } catch { return '' } }
  const fallback = { src: absolute(MEDIA_FALLBACK), sizes: '512x512', type: 'image/png' }
  return url ? { custom: { src: absolute(url), sizes: cover.origin === 'musica' ? '512x512' : '640x640', type: 'image/jpeg' }, fallback } : { custom: null, fallback }
}

if (typeof window !== 'undefined') {
  window.addEventListener('repertorio:covers-change', () => { refreshCovers() })
  window.addEventListener('online', () => { loadCovers() })
}
