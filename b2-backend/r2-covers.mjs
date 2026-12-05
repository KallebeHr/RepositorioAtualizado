// Capas de cantores e estilos no mesmo bucket R2 das músicas, em outro prefixo.
// O navegador reduz e recorta a imagem; este módulo confere o resultado antes de gravar.
// Nada aqui expõe credenciais: as chaves R2 ficam somente no arquivo .env.r2-v2 do servidor.
import crypto from 'node:crypto'
import express from 'express'
import multer from 'multer'
import { S3Client, PutObjectCommand, DeleteObjectsCommand } from '@aws-sdk/client-s3'

export const COVER_PREFIX = 'capas-v2'
export const COVER_KINDS = ['cantor', 'estilo']
export const COVER_LIMITS = {
  full: { maxBytes: 1536 * 1024, min: 400, max: 1200 },
  thumb: { maxBytes: 300 * 1024, min: 96, max: 400 },
}
const ENTITY_ID = /^[A-Za-z0-9_-]{1,128}$/
const COVER_KEY = /^capas-v2\/(cantor|estilo)\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{16})-(full|thumb)\.jpg$/
const CACHE_CONTROL = 'public, max-age=31536000, immutable'

export class CoverError extends Error { constructor(message, status = 400) { super(message); this.status = status } }

// Lê largura e altura de um JPEG completo. Retorna null se não for um JPEG íntegro.
export function jpegInfo(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 125) return null
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) return null
  if (buffer[buffer.length - 2] !== 0xff || buffer[buffer.length - 1] !== 0xd9) return null
  let i = 2
  while (i + 9 <= buffer.length) {
    if (buffer[i] !== 0xff) { i++; continue }
    const marker = buffer[i + 1]
    if (marker === 0xff) { i++; continue }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue }
    const length = buffer.readUInt16BE(i + 2)
    if (length < 2) return null
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = buffer.readUInt16BE(i + 5), width = buffer.readUInt16BE(i + 7)
      return width > 0 && height > 0 ? { width, height } : null
    }
    i += 2 + length
  }
  return null
}

export function validateCoverFile(buffer, role) {
  const limit = COVER_LIMITS[role]
  if (!buffer?.length) throw new CoverError('Imagem não enviada.')
  if (buffer.length > limit.maxBytes) throw new CoverError(`A imagem ${role === 'full' ? 'principal' : 'em miniatura'} ultrapassa ${Math.round(limit.maxBytes / 1024)} KB.`)
  const info = jpegInfo(buffer)
  if (!info) throw new CoverError('O arquivo não é uma imagem JPEG válida.')
  if (info.width !== info.height) throw new CoverError('A capa precisa ser quadrada.')
  if (info.width < limit.min || info.width > limit.max) throw new CoverError(`Dimensões fora do permitido (${limit.min}–${limit.max} px).`)
  return info
}

export function coverKeys(kind, entityId, fullBuffer, thumbBuffer) {
  const version = crypto.createHash('sha256').update(fullBuffer).update(thumbBuffer).digest('hex').slice(0, 16)
  const base = `${COVER_PREFIX}/${kind}/${entityId}/${version}`
  return { version, key: `${base}-full.jpg`, thumbKey: `${base}-thumb.jpg` }
}

export function coverUrl(publicBase, key) {
  return publicBase.replace(/\/$/, '') + '/' + key.split('/').map(encodeURIComponent).join('/')
}

// Só aceita chaves do próprio registro, no formato exato gerado por este módulo.
export function ownedKeys(kind, entityId, keys) {
  if (!COVER_KINDS.includes(kind) || !ENTITY_ID.test(entityId || '')) throw new CoverError('Registro inválido.')
  if (!Array.isArray(keys) || !keys.length || keys.length > 10) throw new CoverError('Lista de arquivos inválida.')
  return [...new Set(keys.map(key => {
    const match = COVER_KEY.exec(String(key))
    if (!match || match[1] !== kind || match[2] !== entityId) throw new CoverError('Arquivo não pertence a este registro.', 403)
    return String(key)
  }))]
}

// Arquivos do prefixo de capas que nenhum cadastro referencia. A idade mínima evita
// apagar um envio que ainda aguarda a gravação no Firebase.
export function findOrphans({ objects, referenced, now = Date.now(), minAgeMs = 60 * 60 * 1000 }) {
  const used = new Set(referenced)
  return objects.filter(object => COVER_KEY.test(object.key) && !used.has(object.key) && now - new Date(object.lastModified).getTime() >= minAgeMs).map(object => object.key)
}

export function referencedCoverKeys(documents) {
  return documents.flatMap(item => [item?.cover?.key, item?.cover?.thumbKey]).filter(key => typeof key === 'string')
}

async function defaultPut({ config, objectKey, body }) {
  const client = new S3Client(config)
  try {
    await client.send(new PutObjectCommand({ Bucket: config.bucket, Key: objectKey, Body: body, ContentType: 'image/jpeg', ContentLength: body.length, CacheControl: CACHE_CONTROL }))
  } finally { client.destroy() }
}
async function defaultRemove({ config, keys }) {
  const client = new S3Client(config)
  try {
    const result = await client.send(new DeleteObjectsCommand({ Bucket: config.bucket, Delete: { Objects: keys.map(Key => ({ Key })), Quiet: true } }))
    if (result.Errors?.length) throw new Error('Falha parcial ao remover.')
  } finally { client.destroy() }
}

export function registerCoverRoutes(app, { configuration, put = defaultPut, remove = defaultRemove } = {}) {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: COVER_LIMITS.full.maxBytes, files: 2, fields: 4, fieldSize: 256 } })
  const receive = upload.fields([{ name: 'full', maxCount: 1 }, { name: 'thumb', maxCount: 1 }])
  const fail = (res, error) => {
    if (error instanceof CoverError) return res.status(error.status).json({ error: error.message })
    if (error instanceof multer.MulterError) return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'A imagem é grande demais.' : 'Envie somente a capa e a miniatura.' })
    console.error('Capas R2:', error?.name || 'erro')
    return res.status(502).json({ error: 'Falha ao falar com o R2. Confira a configuração e a conexão.' })
  }

  app.post('/upload-cover', (req, res, next) => {
    // Confere a configuração antes de receber qualquer arquivo.
    try { req.coverConfig = configuration(); next() } catch (error) { res.status(503).json({ error: error.message }) }
  }, (req, res, next) => receive(req, res, error => error ? fail(res, error) : next()), async (req, res) => {
    try {
      const kind = String(req.body?.kind || ''), entityId = String(req.body?.entityId || '')
      if (!COVER_KINDS.includes(kind)) throw new CoverError('Tipo de capa inválido.')
      if (!ENTITY_ID.test(entityId)) throw new CoverError('Registro inválido.')
      const full = req.files?.full?.[0]?.buffer, thumb = req.files?.thumb?.[0]?.buffer
      if (!full || !thumb) throw new CoverError('Envie a capa e a miniatura.')
      const info = validateCoverFile(full, 'full')
      validateCoverFile(thumb, 'thumb')
      const keys = coverKeys(kind, entityId, full, thumb), config = req.coverConfig
      await put({ config, objectKey: keys.key, body: full })
      try { await put({ config, objectKey: keys.thumbKey, body: thumb }) }
      catch (error) { await remove({ config, keys: [keys.key] }).catch(() => {}); throw error }
      res.json({ kind, entityId, cover: {
        key: keys.key, thumbKey: keys.thumbKey, version: keys.version,
        url: coverUrl(config.publicBase, keys.key), thumbUrl: coverUrl(config.publicBase, keys.thumbKey),
        size: full.length, thumbSize: thumb.length, width: info.width, height: info.height, contentType: 'image/jpeg',
      } })
    } catch (error) { fail(res, error) }
  })

  app.post('/delete-cover', express.json({ limit: '16kb' }), async (req, res) => {
    try {
      const config = configuration()
      const keys = ownedKeys(String(req.body?.kind || ''), String(req.body?.entityId || ''), req.body?.keys)
      await remove({ config, keys })
      res.json({ ok: true, removed: keys.length })
    } catch (error) {
      if (!(error instanceof CoverError) && /Configure/.test(error?.message || '')) return res.status(503).json({ error: error.message })
      fail(res, error)
    }
  })
}
