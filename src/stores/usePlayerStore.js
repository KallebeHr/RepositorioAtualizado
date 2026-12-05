import { reorderKeepingCurrent, moveQueueItem } from '../utils/queue-order.mjs'
import { defineStore } from 'pinia'
import { useLibraryStore } from './useLibraryStore.js'
import { resumePosition } from '../utils/music-library.mjs'
import { markRaw } from 'vue'
import { useUserStore } from './userStore.js'
import { useAddonStore } from './useAddonStore.js'
import { getPlaybackSource } from '../services/offline.js'
import { normalizeTrack, trackKey } from '../utils/media.js'
import { applyPlaybackVolume, normalizeVolume } from '../utils/audio-volume.mjs'
import { folderOf, folderLabel, continuationTracks } from '../utils/folders.mjs'
import { getFolderTracks } from '../services/catalog.js'
import { mediaArtwork, markCoverBroken } from '../services/covers.js'
import { isIOSDevice, classifyMediaError, recoveryPlan, isStuck, safeResumePosition } from '../utils/playback-recovery.mjs'

// Um único elemento de áudio e um único grafo, independente da rota.
let audio, context, source, input, output, filters = [], currentBlobUrl
let generation = 0, activeTrack = null, activeOwner = '', lastCheckpoint = 0
// Controle de reprodução e recuperação. Nada aqui cria outro elemento de áudio.
let userPaused = false, retries = 0, skipsInARow = 0, retryTimer = null, stallTimer = null, sleepTimeout = null
let recovering = false, resumeWhenOnline = null, lastPositionState = 0, metadataSignature = '', listenersReady = false, channel = null
const tabId = Math.random().toString(36).slice(2)
const IOS = typeof navigator !== 'undefined' && isIOSDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)

export const usePlayerStore = defineStore('player', {
  state: () => ({
    queue: [], currentIndex: -1, sound: null, isPlaying: false, volume: 1,
    fullList: [], eqOpen: false, loading: false, error: '', sleepAt: null,
    playbackFolder: null, continuousPlayback: true, continuing: false, positionSeconds: 0, resumeAt: 0, buffering: false,
    eq: { enabled: true, ready: false, bands: [
      { key: '60', label: 'Grave', freq: 60, gain: 0 }, { key: '170', label: 'Médio-grave', freq: 170, gain: 0 },
      { key: '350', label: 'Médio', freq: 350, gain: 0 }, { key: '1k', label: 'Voz', freq: 1000, gain: 0 },
      { key: '3.5k', label: 'Voz-agudo', freq: 3500, gain: 0 }, { key: '10k', label: 'Agudo', freq: 10000, gain: 0 },
    ] },
  }),
  getters: {
    current: state => state.queue[state.currentIndex] || null,
    currentTrack: state => state.queue[state.currentIndex] || null,
    howlerAudioEl: () => audio || null,
    audioOutput: () => output || null,
    audioContext: () => context || null,
    // No iPhone/iPad o volume do HTML é somente leitura. O ganho por Web Audio só existe quando
    // o equalizador pediu o grafo; sem ele, o áudio fica no elemento nativo (mais seguro com a tela
    // bloqueada) e o volume é o dos botões do aparelho.
    volumeAdjustable: () => !IOS || !!output,
    continuationFolder: state => folderOf(state.queue.at(-1), state.playbackFolder),
    continuationLabel() { return folderLabel(this.continuationFolder) },
  },
  actions: {
    setFullList(list) { if (list?.length) this.fullList = list.map(normalizeTrack) },
    checkpoint(cloud = false, completed = false) {
      if (!activeTrack || !audio?.src || this.loading || activeOwner !== useUserStore().user?.uid) return
      this.positionSeconds = audio.currentTime || 0
      useLibraryStore().record(activeTrack, this.positionSeconds, Number.isFinite(audio.duration) ? audio.duration : 0, completed, cloud)
      this.persist()
    },
    persist() {
      const uid = useUserStore().user?.uid
      if (!uid) return
      try { localStorage.setItem('repertorio:player:repertorio-cd75a:' + uid, JSON.stringify({ queue: this.queue.slice(0,500), currentIndex: this.currentIndex, positionSeconds: this.positionSeconds, volume: this.volume, playbackFolder: this.playbackFolder, continuousPlayback: this.continuousPlayback, eq: { enabled: this.eq.enabled, gains: this.eq.bands.map(b => b.gain) } })) } catch {}
    },
    restore(uid) {
      this.stop(); this.queue = []; this.fullList = []; this.playbackFolder = null; this.continuousPlayback = true
      if (!uid) return
      try {
        const saved = JSON.parse(localStorage.getItem('repertorio:player:repertorio-cd75a:' + uid) || 'null')
        if (!saved) return
        this.queue = (saved.queue || []).filter(track => track?.downloadUrl).slice(0,500).map(normalizeTrack)
        this.currentIndex = this.queue.length ? Math.max(0, Math.min(this.queue.length-1, saved.currentIndex || 0)) : -1
        this.resumeAt = resumePosition(saved.positionSeconds, Number(this.current?.durationSeconds) || 0)
        this.positionSeconds = this.resumeAt
        this.volume = normalizeVolume(saved.volume, 1)
        this.playbackFolder = saved.playbackFolder || null
        this.continuousPlayback = saved.continuousPlayback !== false
        this.eq.enabled = saved.eq?.enabled !== false
        this.eq.bands.forEach((b,i) => { b.gain = Math.max(-12,Math.min(12,Number(saved.eq?.gains?.[i]) || 0)); if(filters[i])filters[i].gain.value=b.gain })
        this._applyEq()
        this._applyVolume()
      } catch {}
    },
    replaceQueue(list, { folder = null, startAt = 0 } = {}) {
      if (!useUserStore().hasActiveSubscription) { this.error = 'Ative sua assinatura para ouvir músicas.'; return }
      this.checkpoint(true)
      this.queue = list.filter(track => track?.downloadUrl).map(normalizeTrack)
      this.fullList = [...this.queue]
      this.playbackFolder = folder
      if (this.queue.length) this.play(0, { startAt }); else this.stop()
      this.persist()
    },
    addToQueue(track, { playNow = false } = {}) {
      if (!track?.downloadUrl) return
      if (!useUserStore().hasActiveSubscription) { this.error = 'Ative sua assinatura para ouvir músicas.'; return }
      const normalized = normalizeTrack(track)
      const existing = this.queue.findIndex(item => trackKey(item) === trackKey(normalized))
      if (existing >= 0) this.queue[existing] = { ...this.queue[existing], ...normalized }
      const index = existing >= 0 ? existing : this.queue.push(normalized) - 1
      if (playNow || this.currentIndex === -1) this.play(index)
      this.persist()
    },
    _ensureAudio() {
      if (!audio) {
        audio = new Audio()
        audio.crossOrigin = 'anonymous'
        audio.preload = 'metadata'
        // Safari/iOS: trata a página como reprodução de mídia (toca em modo silencioso e em segundo plano).
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch {}
        audio.addEventListener('play', () => { this.isPlaying = true; this._announcePlaying(); this._updateMediaSession() })
        audio.addEventListener('pause', () => { this.checkpoint(true); this.isPlaying = false; clearTimeout(stallTimer); this._updateMediaSession() })
        audio.addEventListener('ended', () => { this.checkpoint(true, true); this.next() })
        audio.addEventListener('playing', () => { this.buffering = false; this.error = ''; retries = 0; skipsInARow = 0; resumeWhenOnline = null; clearTimeout(stallTimer); this._updatePosition(true) })
        audio.addEventListener('waiting', () => { if (!this.loading) this._watchStall() })
        audio.addEventListener('stalled', () => { if (!this.loading && !audio.paused) this._watchStall() })
        audio.addEventListener('canplay', () => { this.buffering = false })
        for (const name of ['loadedmetadata', 'durationchange', 'seeked', 'ratechange']) audio.addEventListener(name, () => this._updatePosition(true))
        audio.addEventListener('error', () => this._onAudioError())
        audio.addEventListener('timeupdate', () => {
          if (this.sleepAt && Date.now() >= this.sleepAt) this._sleepNow()
          if (!this.loading && Date.now() - lastCheckpoint > 5000) { lastCheckpoint = Date.now(); this.checkpoint() }
          this._updatePosition()
        })
        this._setupLifecycle()
      }
      if (!this.sound) this.sound = markRaw({
        _sounds: [{ _node: audio }],
        duration: () => Number.isFinite(audio.duration) ? audio.duration : 0,
        seek: seconds => { if (typeof seconds === 'number') audio.currentTime = seconds; return audio.currentTime },
        pause: () => audio.pause(),
        play: () => audio.play(),
        stop: () => { audio.pause(); audio.currentTime = 0 },
        volume: value => { if (value !== undefined) this.setVolume(value); return this.volume },
      })
      return audio
    },
    async play(index = this.currentIndex, { startAt = 0, retry = false } = {}) {
      if (index < 0 || index >= this.queue.length) return
      if (!useUserStore().hasActiveSubscription) { this.error = 'Ative sua assinatura para ouvir músicas.'; return }
      this.checkpoint(true)
      const owner = useUserStore().user?.uid
      const request = ++generation
      userPaused = false
      clearTimeout(retryTimer); clearTimeout(stallTimer)
      if (!retry) { retries = 0; resumeWhenOnline = null }
      recovering = false
      this.buffering = false
      this.positionSeconds = 0; this.resumeAt = 0
      this.currentIndex = index
      this.persist()
      this.loading = true
      this.error = ''
      const element = this._ensureAudio()
      // Libera Web Audio durante o gesto de toque, antes da consulta local (quando o grafo é necessário).
      if (this._graphWanted()) await this.eqInitOrReconnect().catch(() => {})
      try {
        const playback = await getPlaybackSource(owner, this.current)
        if (request !== generation || owner !== useUserStore().user?.uid) { if (playback.local) URL.revokeObjectURL(playback.url); return }
        // Sem pause() antes de trocar o endereço: a sessão de mídia do sistema continua ativa
        // e a troca de faixa funciona também com a tela bloqueada.
        if (currentBlobUrl) URL.revokeObjectURL(currentBlobUrl)
        currentBlobUrl = playback.local ? playback.url : null
        activeOwner = owner
        activeTrack = JSON.parse(JSON.stringify(this.current))
        element.src = playback.url
        this._applyVolume()
        element.load()
        const position = Math.max(0, Number(startAt) || 0)
        if (position) {
          const seek = () => { if (request === generation) element.currentTime = Math.min(position, Number.isFinite(element.duration) ? Math.max(0,element.duration-0.1) : position) }
          if (element.readyState >= 1) seek(); else element.addEventListener('loadedmetadata',seek,{once:true})
        }
        this.positionSeconds = position
        this._updateMediaSession()
        await element.play()
      } catch (error) {
        if (request === generation && error?.name !== 'AbortError' && !recovering) {
          this.isPlaying = false
          this.error = error?.name === 'NotAllowedError' ? 'Toque em reproduzir para iniciar a música.' : element.error ? 'Não foi possível carregar o áudio. Confira a conexão, o formato e o CORS do B2/R2 para este endereço do site.' : error.message || 'Erro ao reproduzir.'
        }
      } finally { if (request === generation) this.loading = false }
    },
    async togglePlay() {
      if (!audio?.src) { if (this.queue.length) await this.play(Math.max(0, this.currentIndex), {startAt:this.resumeAt}); return }
      if (!useUserStore().hasActiveSubscription) { this.error = 'Ative sua assinatura para ouvir músicas.'; return }
      if (audio.paused) {
        userPaused = false
        if (this._graphWanted()) await this.eqInitOrReconnect().catch(() => {})
        await audio.play().catch(error => { if (error?.name === 'AbortError') return; this.error = 'Toque novamente para reproduzir.' })
      } else this.pause()
    },
    // Pausa pedida pela pessoa (botão, tela de bloqueio, fone). Pausas do sistema não passam por aqui.
    pause() { userPaused = true; clearTimeout(retryTimer); resumeWhenOnline = null; audio?.pause() },
    async next() {
      if (this.currentIndex < this.queue.length - 1) return this.play(this.currentIndex + 1)
      if (this.continuing || !this.current || !this.continuousPlayback) { if (!this.continuing) this.pause(); return }
      const last = this.current, folder = folderOf(last, this.playbackFolder), run = generation
      this.continuing = true
      try {
        const tracks = await getFolderTracks(folder, useUserStore().user?.uid)
        if (run !== generation || !this.continuousPlayback || trackKey(this.current) !== trackKey(last)) return
        const nextFolder = continuationTracks(tracks, last, folder)
        if (!nextFolder.length) { this.pause(); this.error = navigator.onLine ? 'A fila terminou e esta pasta não possui outras músicas disponíveis.' : 'A fila terminou. Salve a pasta offline para continuar sem internet.'; return }
        this.playbackFolder = folder
        this.checkpoint(true, true)
        this.queue = nextFolder.map(normalizeTrack)
        this.fullList = [...this.queue]
        return this.play(0)
      } catch (error) {
        if (run === generation) { this.pause(); this.error = 'A fila terminou. Não foi possível carregar a pasta; tente novamente quando a conexão voltar.' }
      } finally { this.continuing = false }
    },
    setContinuousPlayback(value) { this.continuousPlayback = !!value; this.persist() },
    addFolderToQueue(tracks) {
      if (!useUserStore().hasActiveSubscription) { this.error = 'Ative sua assinatura para ouvir músicas.'; return 0 }
      const seen = new Set(this.queue.map(trackKey)), start = this.queue.length
      for (const track of tracks) { const normalized = normalizeTrack(track), key = trackKey(normalized); if (normalized.downloadUrl && !seen.has(key)) { this.queue.push(normalized); seen.add(key) } }
      if (this.currentIndex < 0 && this.queue.length) this.play(0)
      this.persist(); return this.queue.length - start
    },
    prev() { if (audio?.currentTime > 3) this.seekTo(0); else this.play(Math.max(0, this.currentIndex - 1)) },
    seekTo(seconds) { if (audio && Number.isFinite(Number(seconds))) audio.currentTime = Math.max(0, Number(seconds)) },
    _applyVolume() { applyPlaybackVolume(audio, output, context, this.volume) },
    setVolume(value) { this.volume = normalizeVolume(value, this.volume); this._applyVolume(); this.persist() },
    setSleepTimer(minutes) {
      clearTimeout(sleepTimeout)
      this.sleepAt = minutes > 0 ? Date.now() + minutes * 60000 : null
      // Além do relógio da reprodução, um temporizador próprio garante a pausa mesmo em segundo plano.
      if (this.sleepAt) sleepTimeout = setTimeout(() => this._sleepNow(), minutes * 60000 + 50)
    },
    _sleepNow() { if (!this.sleepAt || Date.now() < this.sleepAt - 1000) return; this.sleepAt = null; clearTimeout(sleepTimeout); this.pause() },
    stop() {
      this.checkpoint(true)
      activeTrack = null; activeOwner = ''; this.resumeAt = 0; this.positionSeconds = 0
      clearTimeout(retryTimer); clearTimeout(stallTimer); retries = 0; skipsInARow = 0; resumeWhenOnline = null; this.buffering = false; metadataSignature = ''
      generation++
      if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load() }
      if (currentBlobUrl) URL.revokeObjectURL(currentBlobUrl)
      currentBlobUrl = null
      this.isPlaying = false; this.loading = false; this.currentIndex = -1
    },
    reorderQueue(ordered) {
      this.checkpoint()
      const next = reorderKeepingCurrent(this.queue, this.currentIndex, ordered)
      this.queue = next.queue; this.currentIndex = next.currentIndex
      this.persist()
    },
    moveInQueue(from, to) {
      this.checkpoint()
      const next = moveQueueItem(this.queue, this.currentIndex, from, to)
      this.queue = next.queue; this.currentIndex = next.currentIndex
      this.persist()
    },
    removeFromQueue(index) {
      this.checkpoint(true)
      const current = index === this.currentIndex
      this.queue.splice(index, 1)
      if (!this.queue.length) this.stop()
      else if (current) this.play(Math.min(index, this.queue.length - 1))
      else if (index < this.currentIndex) this.currentIndex--
      this.persist()
    },
    clearQueue() { this.stop(); this.queue = []; this.playbackFolder = null; this.persist() },
    async eqInitOrReconnect() {
      this._ensureAudio()
      if (!context) {
        context = new (window.AudioContext || window.webkitAudioContext)()
        source = context.createMediaElementSource(audio)
        input = context.createGain(); output = context.createGain()
        filters = this.eq.bands.map(band => {
          const filter = context.createBiquadFilter()
          filter.type = 'peaking'; filter.frequency.value = band.freq; filter.Q.value = 1; filter.gain.value = band.gain
          return filter
        })
        input.connect(filters[0])
        filters.forEach((filter, index) => filter.connect(filters[index + 1] || output))
        output.connect(context.destination)
        // O sistema pode suspender o contexto ao bloquear a tela; enquanto a música está ativa, tenta voltar.
        context.addEventListener('statechange', () => { if (context.state !== 'running' && audio && !audio.paused && !userPaused) context.resume().catch(() => {}) })
        this._applyEq()
        this._applyVolume()
      }
      if (context.state === 'suspended' || context.state === 'interrupted') await context.resume()
      this.eq.ready = true
      return true
    },
    _eqEnsureContext() { return this.eqInitOrReconnect() },
    _eqResume() { return this.eqInitOrReconnect() },
    _eqConnectFromHowler() { return this.eqInitOrReconnect() },
    _eqApplyEnabled() { return this.eqSetEnabled(this.eq.enabled) },
    _applyEq() {
      if (!source) return
      source.disconnect()
      source.connect(this.eq.enabled && useAddonStore().canEqualize ? input : output)
    },
    async eqSetEnabled(enabled) { if (!useAddonStore().requireEqualizer()) return false; this.eq.enabled = !!enabled; await this.eqInitOrReconnect(); this._applyEq(); this.persist(); return true },
    eqSetBandGain(key, value) {
      if (!useAddonStore().requireEqualizer()) return false
      const index = this.eq.bands.findIndex(band => band.key === key)
      if (index < 0) return
      const gain = Math.max(-12, Math.min(12, Number(value) || 0))
      this.eq.bands[index].gain = gain
      if (filters[index]) filters[index].gain.value = gain
      else if (gain !== 0) this.eqInitOrReconnect().catch(() => {})
      this.persist()
    },
    eqReset() { if (!useAddonStore().requireEqualizer()) return false; this.eq.bands.forEach(band => this.eqSetBandGain(band.key, 0)); return true },
    // O grafo Web Audio (equalizador e volume por ganho) só é criado quando necessário no iPhone/iPad,
    // onde rotear o elemento por Web Audio pode interromper o áudio com a tela bloqueada.
    // No iOS o grafo só nasce quando o equalizador realmente altera o som (alguma banda fora de zero).
    _graphWanted() { return !IOS || !!context || (this.eq.enabled && useAddonStore().canEqualize && this.eq.bands.some(band => band.gain !== 0)) },
    _announcePlaying() {
      try { channel?.postMessage({ type: 'playing', id: tabId }) } catch {}
    },
    // Ouvintes globais criados uma única vez, junto com o elemento de áudio.
    _setupLifecycle() {
      if (listenersReady || typeof window === 'undefined') return
      listenersReady = true
      try {
        if (typeof BroadcastChannel === 'function') {
          channel = new BroadcastChannel('repertorio-player')
          // Uma única janela toca por vez: a que começou depois assume e as outras pausam.
          channel.onmessage = event => {
            if (event.data?.type !== 'playing' || event.data.id === tabId || !audio || audio.paused) return
            this.pause(); this.error = 'A música foi pausada porque o Repertório começou a tocar em outra janela.'
          }
        }
      } catch {}
      const hidden = () => this.checkpoint(true)
      window.addEventListener('pagehide', hidden)
      document.addEventListener('freeze', hidden)
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hidden(); else this._resync() })
      window.addEventListener('pageshow', () => this._resync())
      window.addEventListener('online', () => {
        if (resumeWhenOnline && !userPaused) { const { position } = resumeWhenOnline; resumeWhenOnline = null; this._reload(position) }
      })
      window.addEventListener('repertorio:covers-ready', () => this._updateMediaSession())
    },
    // Ao voltar do segundo plano: sincroniza a interface e confere se o sistema não deixou o áudio travado.
    _resync() {
      if (!audio?.src) return
      this.isPlaying = !audio.paused
      this._updateMediaSession(); this._updatePosition(true)
      if (context && context.state !== 'running' && !audio.paused && !userPaused) context.resume().catch(() => {})
      const before = audio.currentTime
      if (!audio.paused && !this.loading) setTimeout(() => {
        if (audio && isStuck({ paused: audio.paused, ended: audio.ended, loading: this.loading, buffering: this.buffering, before, after: audio.currentTime }) && navigator.onLine) this._reload(before)
      }, 3000)
    },
    _watchStall() {
      this.buffering = true
      clearTimeout(stallTimer)
      stallTimer = setTimeout(() => { if (this.buffering && audio && !audio.paused && !userPaused) this._onAudioError({ stalled: true }) }, 20000)
    },
    // Recarrega a faixa atual na posição indicada, consultando o endereço de novo (arquivo salvo ou rede).
    _reload(position) {
      if (this.currentIndex < 0 || userPaused) return
      const startAt = safeResumePosition(position, Number(audio?.duration))
      return this.play(this.currentIndex, { startAt, retry: true })
    },
    _onAudioError(info = {}) {
      if (!activeTrack || (!audio?.src && !info.stalled)) return
      const code = info.stalled ? 2 : audio.error?.code
      const online = navigator.onLine, kind = classifyMediaError(code, online)
      const position = audio.currentTime || this.positionSeconds || 0
      clearTimeout(stallTimer)
      this.loading = false; this.buffering = false
      const plan = recoveryPlan({ kind, attempt: retries, online, hasNext: this.currentIndex < this.queue.length - 1, skipsInARow, wantPlaying: !userPaused })
      if (plan.action === 'wait') {
        this.isPlaying = false
        this.error = 'Sem internet. A música continua sozinha quando a conexão voltar.'
        recovering = true
        resumeWhenOnline = { position }
      } else if (plan.action === 'retry') {
        retries++
        recovering = true
        this.error = 'Conexão instável. Tentando novamente…'
        clearTimeout(retryTimer)
        retryTimer = setTimeout(() => this._reload(position), plan.delay)
      } else if (plan.action === 'skip') {
        skipsInARow++
        const title = this.current?.title || 'esta música'
        this.next()
        this.error = `Não foi possível tocar “${title}”. Passando para a próxima.`
      } else {
        this.isPlaying = false
        if (kind !== 'aborted') this.error = 'Não foi possível carregar o áudio. Confira a conexão, o formato e o CORS do B2/R2 para este endereço do site.'
      }
    },
    // Metadados e capa para a tela de bloqueio, a notificação e os fones.
    _updateMediaSession() {
      if (!('mediaSession' in navigator) || !this.current) return
      try {
        const art = mediaArtwork(this.current)
        const signature = trackKey(this.current) + '|' + (art.custom?.src || art.fallback.src)
        if (signature !== metadataSignature) {
          metadataSignature = signature
          const track = this.current
          const set = artwork => { navigator.mediaSession.metadata = new MediaMetadata({ title: track.title || 'Música', artist: track.cantor || '', album: 'Repertório Atualizado', artwork }) }
          set([art.custom || art.fallback])
          if (art.custom) {
            // Se a imagem personalizada não carregar, a notificação volta para o ícone do aplicativo.
            const probe = new Image()
            probe.onerror = () => { markCoverBroken(art.custom.src); if (metadataSignature === signature) { try { set([art.fallback]) } catch {} } }
            probe.src = art.custom.src
          }
        }
        navigator.mediaSession.playbackState = this.isPlaying ? 'playing' : 'paused'
        this._registerMediaHandlers()
      } catch {}
    },
    _registerMediaHandlers() {
      const handlers = {
        play: () => { if (audio?.paused || !audio?.src) this.togglePlay() },
        pause: () => this.pause(),
        stop: () => this.pause(),
        previoustrack: () => this.prev(),
        nexttrack: () => this.next(),
        seekto: details => this.seekTo(details.seekTime),
        // Sem avançar/voltar 10 s: no iOS esses botões substituem anterior/próxima na tela de bloqueio.
        seekbackward: null, seekforward: null,
      }
      Object.entries(handlers).forEach(([action, handler]) => { try { navigator.mediaSession.setActionHandler(action, handler) } catch {} })
    },
    _updatePosition(force = false) {
      if (!navigator.mediaSession?.setPositionState || !Number.isFinite(audio?.duration) || !audio.duration) return
      const now = Date.now()
      if (!force && now - lastPositionState < 1000) return
      lastPositionState = now
      try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate || 1 }) } catch {}
    },
  },
})
