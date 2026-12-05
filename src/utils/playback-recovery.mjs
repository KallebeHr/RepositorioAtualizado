// Regras de recuperação da reprodução, sem acesso ao navegador (testáveis no Node).

// iPhone, iPad e iPadOS 13+ (que se apresenta como Macintosh, mas tem tela de toque).
export function isIOSDevice(ua = '', platform = '', touchPoints = 0) {
  return /iP(?:hone|ad|od)/.test(ua) || (platform === 'MacIntel' && touchPoints > 1)
}

// Códigos de MediaError: 1 cancelado, 2 rede, 3 decodificação, 4 origem inválida/indisponível.
export function classifyMediaError(code, online = true) {
  if (code === 1) return 'aborted'
  if (code === 2 || !online) return 'network'
  if (code === 3) return 'decode'
  return 'source'
}

export const RETRY_DELAYS_MS = [1500, 4000, 9000]
export const MAX_SKIPS_IN_A_ROW = 3

// 'wait' = sem internet, esperar a conexão voltar; 'retry' = nova tentativa com atraso;
// 'skip' = desistir desta faixa; 'stop' = nada a fazer.
export function recoveryPlan({ kind, attempt, online, hasNext, skipsInARow, wantPlaying }) {
  if (kind === 'aborted') return { action: 'stop' }
  if (kind === 'network' && !online && attempt < RETRY_DELAYS_MS.length) return { action: 'wait' }
  if (kind !== 'decode' && attempt < RETRY_DELAYS_MS.length) return { action: 'retry', delay: RETRY_DELAYS_MS[attempt] }
  if (wantPlaying && hasNext && skipsInARow < MAX_SKIPS_IN_A_ROW) return { action: 'skip' }
  return { action: 'stop' }
}

// A faixa diz que toca, mas o relógio não andou: o sistema suspendeu o áudio em segundo plano.
export function isStuck({ paused, ended, loading, buffering, before, after }) {
  return !paused && !ended && !loading && !buffering && Number.isFinite(before) && before === after
}

// Posição que deve ser aplicada ao retomar: nunca no final da faixa.
export function safeResumePosition(position, duration) {
  const value = Math.max(0, Number(position) || 0)
  return Number.isFinite(duration) && duration > 0 ? Math.min(value, Math.max(0, duration - 1)) : value
}
