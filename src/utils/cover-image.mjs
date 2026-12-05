// Regras de imagem das capas, sem acesso ao navegador (testáveis no Node).
export const COVER_ACCEPT = 'image/jpeg,image/png,image/webp'
export const COVER_SIZES = { full: 640, thumb: 200 }
export const MAX_SOURCE_BYTES = 12 * 1024 * 1024
export const MIN_SOURCE_SIDE = 400
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const EXTENSIONS = /\.(jpe?g|png|webp)$/i

// Retorna uma mensagem de erro em português ou '' quando o arquivo pode ser usado.
export function validateSourceFile(file) {
  if (!file) return 'Selecione uma imagem.'
  const type = String(file.type || '').toLowerCase()
  if (!TYPES.has(type) || (file.name && !EXTENSIONS.test(file.name))) return 'Formato não aceito. Use JPG, PNG ou WebP.'
  if (!Number.isFinite(file.size) || file.size <= 0) return 'O arquivo está vazio.'
  if (file.size > MAX_SOURCE_BYTES) return `A imagem tem ${(file.size / 1048576).toFixed(1)} MB. O limite é ${MAX_SOURCE_BYTES / 1048576} MB.`
  return ''
}

export function validateSourceSize(width, height) {
  if (!(width > 0 && height > 0)) return 'Não foi possível ler esta imagem.'
  if (Math.min(width, height) < MIN_SOURCE_SIDE) return `A imagem é pequena demais (mínimo ${MIN_SOURCE_SIDE} px no menor lado).`
  return ''
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

// Maior quadrado possível dentro da imagem. O ponto de foco (0 a 1) escolhe qual parte
// da imagem fica quando ela não é quadrada: nada é esticado nem distorcido.
export function squareCrop(width, height, focusX = 0.5, focusY = 0.5) {
  const side = Math.min(width, height)
  const fx = clamp(Number.isFinite(focusX) ? focusX : 0.5, 0, 1), fy = clamp(Number.isFinite(focusY) ? focusY : 0.5, 0, 1)
  return { side, sx: Math.round((width - side) * fx), sy: Math.round((height - side) * fy) }
}

// Converte um arrasto (em pixels da pré-visualização) no novo ponto de foco.
export function dragFocus(focus, delta, width, height, previewSide) {
  const side = Math.min(width, height), scale = previewSide / side
  const rangeX = (width - side) * scale, rangeY = (height - side) * scale
  return {
    x: rangeX > 0 ? clamp(focus.x - delta.x / rangeX, 0, 1) : 0.5,
    y: rangeY > 0 ? clamp(focus.y - delta.y / rangeY, 0, 1) : 0.5,
  }
}
