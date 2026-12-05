import axios from 'axios'
import { doc, updateDoc, addDoc, collection, deleteField } from 'firebase/firestore'
import { db } from '@/firebase'
import { V2_UPLOAD_URL } from './music-v2'
import { COVER_COLLECTIONS } from '@/utils/covers.mjs'
import { COVER_SIZES, validateSourceFile, validateSourceSize, squareCrop } from '@/utils/cover-image.mjs'

// Etapas do envio, mostradas ao administrador.
export const STEPS = { prepare: 'Preparando a imagem', upload: 'Enviando ao R2', save: 'Salvando no cadastro', clean: 'Limpando arquivo anterior' }

export function coverError(error) {
  if (error?.code === 'permission-denied') return 'O Firebase negou a alteração. Confira se esta conta é administradora e se as regras foram publicadas.'
  if (error?.code === 'ERR_NETWORK' || /Network Error/i.test(error?.message || '')) return 'Não foi possível acessar a API R2 local. Inicie npm run api neste computador.'
  if (error?.code === 'ECONNABORTED') return 'O envio demorou demais. Verifique a conexão e tente de novo.'
  return error?.response?.data?.error || error?.message || 'Não foi possível concluir a operação.'
}

// Abre a imagem respeitando a orientação gravada pela câmera do celular.
export async function openImage(file) {
  const invalid = validateSourceFile(file)
  if (invalid) throw new Error(invalid)
  let source, width, height, release = () => {}
  try {
    if (typeof createImageBitmap === 'function') {
      source = await createImageBitmap(file, { imageOrientation: 'from-image' })
      width = source.width; height = source.height; release = () => source.close?.()
    }
  } catch { source = null }
  if (!source) {
    const url = URL.createObjectURL(file)
    try {
      source = await new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(new Error('Não foi possível ler esta imagem. Ela pode estar corrompida.')); image.src = url })
    } finally { URL.revokeObjectURL(url) }
    width = source.naturalWidth; height = source.naturalHeight
  }
  const small = validateSourceSize(width, height)
  if (small) { release(); throw new Error(small) }
  return { source, width, height, release }
}

function render(image, focus, side) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const context = canvas.getContext('2d')
  context.fillStyle = '#101010'; context.fillRect(0, 0, side, side)
  context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high'
  const crop = squareCrop(image.width, image.height, focus?.x, focus?.y)
  context.drawImage(image.source, crop.sx, crop.sy, crop.side, crop.side, 0, 0, side, side)
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob && blob.type === 'image/jpeg' ? resolve(blob) : reject(new Error('Este navegador não conseguiu preparar a imagem. Tente outro navegador.')), 'image/jpeg', side === COVER_SIZES.thumb ? 0.82 : 0.86))
}

// Capa quadrada 640 px e miniatura 200 px, ambas JPEG (aceito por todos os aparelhos e
// pela tela de bloqueio). Não há esticamento: a imagem é só recortada.
export async function prepareCover(image, focus) {
  return { full: await render(image, focus, COVER_SIZES.full), thumb: await render(image, focus, COVER_SIZES.thumb) }
}

export async function uploadCoverFiles({ kind, entityId, full, thumb, onProgress }) {
  const body = new FormData()
  body.append('kind', kind); body.append('entityId', entityId)
  body.append('full', full, 'capa.jpg'); body.append('thumb', thumb, 'miniatura.jpg')
  const { data } = await axios.post(V2_UPLOAD_URL + '/upload-cover', body, {
    timeout: 60000,
    onUploadProgress: event => { if (event.total) onProgress?.(Math.round(event.loaded * 100 / event.total)) },
  })
  return data.cover
}

export async function deleteCoverFiles({ kind, entityId, keys }) {
  const list = [...new Set(keys.filter(Boolean))]
  if (!list.length) return
  await axios.post(V2_UPLOAD_URL + '/delete-cover', { kind, entityId, keys: list }, { timeout: 20000 })
}

const announce = () => window.dispatchEvent(new Event('repertorio:covers-change'))

// Registro do cantor/estilo. A imagem fica no documento com ID próprio, nunca no nome.
async function ensureRecord(kind, entity) {
  if (entity.id) return entity.id
  const created = await addDoc(collection(db, COVER_COLLECTIONS[kind]), kind === 'cantor' ? { nome: entity.nome, downloads: 0 } : { nome: entity.nome })
  return created.id
}

export async function replaceCover({ kind, entity, image, focus, onStep, onProgress }) {
  if (!image) throw new Error('Selecione uma imagem.')
  const entityId = await ensureRecord(kind, entity)
  onStep?.(STEPS.prepare)
  const files = await prepareCover(image, focus)
  onStep?.(STEPS.upload)
  const uploaded = await uploadCoverFiles({ kind, entityId, ...files, onProgress })
  const metadata = { ...uploaded, updatedAt: Date.now() }
  delete metadata.kind; delete metadata.entityId
  onStep?.(STEPS.save)
  try {
    await updateDoc(doc(db, COVER_COLLECTIONS[kind], entityId), { cover: metadata, hasCover: true })
  } catch (error) {
    // O cadastro não foi atualizado: o arquivo novo seria um órfão, então é removido.
    await deleteCoverFiles({ kind, entityId, keys: [uploaded.key, uploaded.thumbKey].filter(key => key !== entity.cover?.key && key !== entity.cover?.thumbKey) }).catch(() => {})
    throw error
  }
  let cleaned = true
  const old = [entity.cover?.key, entity.cover?.thumbKey].filter(key => key && key !== uploaded.key && key !== uploaded.thumbKey)
  if (old.length) {
    onStep?.(STEPS.clean)
    cleaned = await deleteCoverFiles({ kind, entityId, keys: old }).then(() => true, () => false)
  }
  announce()
  return { id: entityId, cover: metadata, cleaned }
}

export async function removeCover({ kind, entity }) {
  if (!entity?.id || !entity.cover) return { cleaned: true }
  // Primeiro o cadastro, para ninguém ver uma referência a um arquivo que já não existe.
  await updateDoc(doc(db, COVER_COLLECTIONS[kind], entity.id), { cover: deleteField(), hasCover: deleteField() })
  const cleaned = await deleteCoverFiles({ kind, entityId: entity.id, keys: [entity.cover.key, entity.cover.thumbKey] }).then(() => true, () => false)
  announce()
  return { cleaned }
}
