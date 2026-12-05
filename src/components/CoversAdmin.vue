<template>
  <section class="covers-admin">
    <header class="covers-head">
      <div>
        <h2>Capas e imagens</h2>
        <p>Personalize a imagem de cada estilo e de cada cantor. Quem não tiver imagem usa automaticamente a imagem padrão do Repertório.</p>
      </div>
      <button class="ghost" type="button" :disabled="checking" @click="checkApi">{{ checking ? 'Verificando…' : 'Verificar API R2 local' }}</button>
    </header>

    <p class="covers-note"><i class="mdi mdi-folder-multiple-image" aria-hidden="true" /> As <strong>pastas de estilo</strong> mostram a imagem do estilo. As <strong>pastas de cada cantor</strong> mostram a foto do cantor. Elas são montadas a partir do catálogo, então não existe cadastro separado de pastas.</p>

    <p v-if="notice" class="covers-ok" role="status">{{ notice }}</p>
    <p v-if="listError" class="covers-error" role="alert">{{ listError }}</p>

    <div class="covers-tabs" role="tablist" aria-label="Tipo de imagem">
      <button v-for="t in tabs" :key="t.id" role="tab" type="button" :aria-selected="tab === t.id" :class="{ active: tab === t.id }" @click="selectTab(t.id)">
        <i :class="'mdi ' + t.icon" aria-hidden="true" />{{ t.label }}<span>{{ stats(t.id) }}</span>
      </button>
    </div>

    <div class="covers-tools">
      <input v-model="search" type="search" :placeholder="tab === 'cantor' ? 'Buscar cantor…' : 'Buscar estilo…'" :aria-label="tab === 'cantor' ? 'Buscar cantor' : 'Buscar estilo'" />
      <label><input v-model="onlyMissing" type="checkbox" /> Somente sem imagem</label>
    </div>

    <div v-if="loading" class="covers-state" role="status">Carregando…</div>
    <div v-else-if="!visible.length" class="covers-state">{{ list.length ? 'Nenhum resultado para este filtro.' : 'Nenhum registro cadastrado ainda. Cadastre cantores e estilos na seção de envio de músicas.' }}</div>
    <div v-else class="covers-grid">
      <button v-for="item in shown" :key="item.id" type="button" class="cover-card" :aria-label="(item.cover ? 'Alterar imagem de ' : 'Adicionar imagem a ') + item.nome" @click="openEditor(item)">
        <img :src="item.cover?.thumbUrl || defaultImage" :alt="''" loading="lazy" decoding="async" @error="$event.target.src = defaultImage" />
        <strong>{{ item.nome }}</strong>
        <span :class="item.cover ? 'tag custom' : 'tag'">{{ item.cover ? 'Personalizada' : 'Imagem padrão' }}</span>
      </button>
    </div>
    <button v-if="visible.length > limit" class="ghost more" type="button" @click="limit += 60">Mostrar mais ({{ visible.length - limit }})</button>

    <v-dialog v-model="open" max-width="620" scrollable @update:model-value="value => { if (!value) closeEditor() }">
      <div v-if="editing" class="editor" role="dialog" aria-modal="true" :aria-label="'Imagem de ' + editing.nome">
        <header>
          <div><small>{{ tab === 'cantor' ? 'CANTOR' : 'ESTILO MUSICAL' }}</small><h3>{{ editing.nome }}</h3></div>
          <button class="icon" type="button" :disabled="busy" aria-label="Fechar" @click="closeEditor"><i class="mdi mdi-close" aria-hidden="true" /></button>
        </header>

        <div class="editor-body">
          <div class="stage-wrap">
            <div ref="stage" class="stage" :class="{ draggable: canDrag }" @pointerdown="dragStart" @pointermove="dragMove" @pointerup="dragEnd" @pointercancel="dragEnd">
              <img :src="previewSrc" :alt="picked ? 'Nova imagem escolhida' : 'Imagem atual'" :style="previewStyle" draggable="false" />
              <span v-if="canDrag" class="hint-drag"><i class="mdi mdi-cursor-move" aria-hidden="true" /> Arraste para enquadrar</span>
            </div>
            <p class="stage-caption">{{ picked ? 'Nova imagem — ainda não salva' : editing.cover ? 'Imagem atual' : 'Imagem padrão (nenhuma personalizada)' }}</p>
          </div>

          <div class="controls">
            <label class="choose" :class="{ disabled: busy }">
              <i class="mdi mdi-image-plus" aria-hidden="true" />
              {{ editing.cover || picked ? 'Escolher outra imagem' : 'Escolher imagem' }}
              <input type="file" :accept="accept" :disabled="busy" @change="onFile" />
            </label>
            <small>JPG, PNG ou WebP, até 12 MB e no mínimo 400 px. No celular, abre a galeria. A imagem é recortada em formato quadrado e reduzida automaticamente.</small>

            <template v-if="picked && (canMoveX || canMoveY)">
              <label v-if="canMoveX">Posição horizontal<input v-model.number="focus.x" type="range" min="0" max="1" step="0.01" :disabled="busy" /></label>
              <label v-if="canMoveY">Posição vertical<input v-model.number="focus.y" type="range" min="0" max="1" step="0.01" :disabled="busy" /></label>
            </template>

            <div class="previews" aria-label="Como a imagem aparece para os usuários">
              <figure><img class="p-card" :src="previewSrc" alt="" :style="previewStyle" /><figcaption>Pastas e listas</figcaption></figure>
              <figure><img class="p-round" :src="previewSrc" alt="" :style="previewStyle" /><figcaption>Miniatura</figcaption></figure>
              <figure><img class="p-player" :src="previewSrc" alt="" :style="previewStyle" /><figcaption>Player e tela de bloqueio</figcaption></figure>
            </div>
          </div>
        </div>

        <div v-if="busy" class="progress" role="status" aria-live="polite">
          <span>{{ step }}<template v-if="step === steps.upload && progress"> · {{ progress }}%</template></span>
          <progress :value="step === steps.upload ? progress : undefined" max="100" />
        </div>
        <p v-if="error" class="covers-error" role="alert">{{ error }}</p>
        <p v-if="message" class="covers-ok" role="status">{{ message }}</p>

        <footer>
          <template v-if="confirmingRemove">
            <span>Remover a imagem personalizada? Voltará a imagem padrão.</span>
            <button type="button" class="danger" :disabled="busy" @click="remove">Sim, remover</button>
            <button type="button" class="ghost" :disabled="busy" @click="confirmingRemove = false">Cancelar</button>
          </template>
          <template v-else>
            <button type="button" class="primary" :disabled="busy || !picked" @click="save">{{ busy ? 'Salvando…' : editing.cover ? 'Substituir imagem' : 'Salvar imagem' }}</button>
            <button v-if="editing.cover" type="button" class="danger" :disabled="busy" @click="confirmingRemove = true"><i class="mdi mdi-delete-outline" aria-hidden="true" /> Remover</button>
            <button type="button" class="ghost" :disabled="busy" @click="closeEditor">Fechar</button>
          </template>
        </footer>
      </div>
    </v-dialog>
  </section>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import axios from 'axios'
import { collection, getDocs } from 'firebase/firestore'
import { db } from '@/firebase'
import { V2_UPLOAD_URL } from '@/services/music-v2'
import { replaceCover, removeCover, openImage, coverError, STEPS } from '@/services/cover-upload'
import { COVER_COLLECTIONS, DEFAULT_COVERS, coverFromDoc } from '@/utils/covers.mjs'
import { COVER_ACCEPT, dragFocus } from '@/utils/cover-image.mjs'
import { foldText } from '@/utils/folders.mjs'

const tabs = [{ id: 'estilo', label: 'Estilos musicais', icon: 'mdi-vinyl' }, { id: 'cantor', label: 'Cantores e cantoras', icon: 'mdi-account-music' }]
const steps = STEPS, accept = COVER_ACCEPT
const tab = ref('estilo'), search = ref(''), onlyMissing = ref(false), limit = ref(60)
const lists = ref({ estilo: [], cantor: [] }), loading = ref(true), listError = ref(''), notice = ref(''), checking = ref(false)
const open = ref(false), editing = ref(null), picked = ref(null), focus = ref({ x: 0.5, y: 0.5 })
const busy = ref(false), step = ref(''), progress = ref(0), error = ref(''), message = ref(''), confirmingRemove = ref(false)
const stage = ref(null)

const defaultImage = computed(() => DEFAULT_COVERS[tab.value === 'cantor' ? 'cantor' : 'estilo'])
const list = computed(() => lists.value[tab.value])
const visible = computed(() => {
  const term = foldText(search.value)
  return list.value.filter(item => (!term || foldText(item.nome).includes(term)) && (!onlyMissing.value || !item.cover))
})
const shown = computed(() => visible.value.slice(0, limit.value))
const stats = kind => `${lists.value[kind].filter(item => item.cover).length}/${lists.value[kind].length}`
watch([search, onlyMissing, tab], () => { limit.value = 60 })

async function fetchList(kind) {
  const snapshot = await getDocs(collection(db, COVER_COLLECTIONS[kind]))
  return snapshot.docs.map(item => { const data = item.data(); return { id: item.id, nome: String(data.nome || '').trim(), cover: coverFromDoc(data) ? data.cover : null } })
    .filter(item => item.nome).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }))
}
async function load() {
  loading.value = true; listError.value = ''
  try { const [estilo, cantor] = await Promise.all([fetchList('estilo'), fetchList('cantor')]); lists.value = { estilo, cantor } }
  catch (e) { listError.value = coverError(e) }
  finally { loading.value = false }
}
function selectTab(id) { tab.value = id }

async function checkApi() {
  checking.value = true; notice.value = ''; listError.value = ''
  try {
    const { data } = await axios.get(V2_UPLOAD_URL + '/health', { timeout: 5000 })
    if (!data.ok || data.storage !== 'R2' || data.objectPrefix !== 'musicas-v2') throw new Error('Servidor diferente do R2 esperado. Use npm run api.')
    notice.value = 'API R2 local configurada. As imagens são gravadas no mesmo bucket das músicas, na pasta capas-v2.'
  } catch (e) { listError.value = coverError(e) }
  finally { checking.value = false }
}

// ---- editor ----
const previewSrc = computed(() => picked.value?.url || editing.value?.cover?.url || editing.value?.cover?.thumbUrl || defaultImage.value)
const sourceSize = computed(() => picked.value ? { w: picked.value.image.width, h: picked.value.image.height } : null)
const canMoveX = computed(() => !!sourceSize.value && sourceSize.value.w > sourceSize.value.h)
const canMoveY = computed(() => !!sourceSize.value && sourceSize.value.h > sourceSize.value.w)
const canDrag = computed(() => canMoveX.value || canMoveY.value)
// object-position em porcentagem equivale ao recorte feito no envio.
const previewStyle = computed(() => picked.value ? { objectFit: 'cover', objectPosition: `${focus.value.x * 100}% ${focus.value.y * 100}%` } : { objectFit: 'cover' })

function releasePicked() { if (picked.value) { URL.revokeObjectURL(picked.value.url); picked.value.image.release?.() } picked.value = null }
function openEditor(item) {
  releasePicked(); editing.value = item; focus.value = { x: 0.5, y: 0.5 }
  error.value = ''; message.value = ''; confirmingRemove.value = false; open.value = true
}
function closeEditor() {
  if (busy.value) return
  releasePicked(); open.value = false; editing.value = null
}
async function onFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  error.value = ''; message.value = ''
  try {
    const image = await openImage(file)
    releasePicked()
    picked.value = { image, url: URL.createObjectURL(file) }
    focus.value = { x: 0.5, y: 0.5 }
  } catch (e) { error.value = e.message }
}

let drag = null
function dragStart(event) {
  if (!canDrag.value || busy.value) return
  stage.value?.setPointerCapture?.(event.pointerId)
  drag = { x: event.clientX, y: event.clientY, focus: { ...focus.value } }
}
function dragMove(event) {
  if (!drag || !stage.value) return
  const side = stage.value.getBoundingClientRect().width
  focus.value = dragFocus(drag.focus, { x: event.clientX - drag.x, y: event.clientY - drag.y }, sourceSize.value.w, sourceSize.value.h, side)
}
function dragEnd() { drag = null }

async function save() {
  if (!picked.value || busy.value) return
  busy.value = true; error.value = ''; message.value = ''; progress.value = 0
  try {
    const result = await replaceCover({ kind: tab.value, entity: editing.value, image: picked.value.image, focus: focus.value, onStep: value => { step.value = value }, onProgress: value => { progress.value = value } })
    Object.assign(editing.value, { id: result.id, cover: result.cover })
    releasePicked()
    message.value = result.cleaned ? 'Imagem salva. Ela já aparece para os usuários (pode levar alguns minutos nos aparelhos que guardaram a lista).' : 'Imagem salva. O arquivo anterior não pôde ser apagado do R2 agora; rode npm run capas:orfaos para limpar.'
  } catch (e) { error.value = coverError(e) }
  finally { busy.value = false; step.value = '' }
}
async function remove() {
  if (busy.value) return
  busy.value = true; error.value = ''; message.value = ''; step.value = 'Removendo imagem'
  try {
    const result = await removeCover({ kind: tab.value, entity: editing.value })
    editing.value.cover = null
    releasePicked()
    confirmingRemove.value = false
    message.value = result.cleaned ? 'Imagem removida. Voltou a imagem padrão.' : 'Imagem removida do cadastro. O arquivo não pôde ser apagado do R2 agora; rode npm run capas:orfaos para limpar.'
  } catch (e) { error.value = coverError(e) }
  finally { busy.value = false; step.value = '' }
}

onMounted(load)
onBeforeUnmount(() => { releasePicked() })
</script>

<style scoped>
.covers-admin { width: min(100%, 1000px); background: #1a1a1a; padding: 24px; border: 1px solid #333; border-radius: 14px; margin: 20px auto; color: #fff; }
.covers-head { display: flex; gap: 16px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; }
.covers-head h2 { margin: 0 0 6px; font-size: 24px; }
.covers-head p { margin: 0; color: #b8c9be; font-size: 13px; line-height: 1.6; max-width: 620px; }
.covers-note { background: #14231a; border: 1px solid #28452f; color: #bfe9cf; border-radius: 10px; padding: 12px 14px; font-size: 12.5px; line-height: 1.6; margin: 16px 0; }
.covers-note i { color: #5ee4a0; margin-right: 4px; }
.covers-ok { color: #a3e9b2; font-size: 13px; margin: 10px 0; }
.covers-error { color: #ffb0b0; font-size: 13px; margin: 10px 0; }
button { font: inherit; cursor: pointer; }
button:disabled { opacity: .5; cursor: not-allowed; }
.ghost { background: #2b2b2b; color: #fff; border: 1px solid #3a3a3a; border-radius: 10px; padding: 10px 14px; min-height: 44px; }
.primary { background: #1db954; color: #04130a; border: 0; border-radius: 10px; padding: 10px 16px; font-weight: 700; min-height: 44px; }
.danger { background: #3a1818; color: #ffb4b4; border: 1px solid #6a2a2a; border-radius: 10px; padding: 10px 14px; min-height: 44px; }
.covers-tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.covers-tabs button { display: flex; align-items: center; gap: 8px; background: #232323; color: #cfd8d2; border: 1px solid #333; border-radius: 10px; padding: 10px 14px; min-height: 44px; }
.covers-tabs button.active { background: #1c3728; color: #baffd6; border-color: #2f6a47; }
.covers-tabs button span { font-size: 11px; opacity: .75; }
.covers-tools { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; margin-bottom: 16px; }
.covers-tools input[type=search] { flex: 1; min-width: 200px; padding: 12px; border-radius: 10px; background: #202020; color: #fff; border: 1px solid #2a2a2a; }
.covers-tools label { font-size: 13px; color: #cfd8d2; display: flex; gap: 8px; align-items: center; min-height: 44px; }
.covers-state { padding: 30px 10px; text-align: center; color: #9aa; font-size: 14px; }
.covers-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; }
.cover-card { background: #222; border: 1px solid #303030; border-radius: 12px; padding: 10px; display: flex; flex-direction: column; gap: 8px; align-items: stretch; text-align: left; color: #fff; }
.cover-card:hover, .cover-card:focus-visible { border-color: #5ee4a0; background: #1f2a23; }
.cover-card img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; background: #132019; }
.cover-card strong { font-size: 13px; line-height: 1.3; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.tag { font-size: 10.5px; color: #9aa; }
.tag.custom { color: #5ee4a0; }
.more { display: block; margin: 16px auto 0; }

.editor { background: #181818; border: 1px solid #333; border-radius: 16px; color: #fff; padding: 20px; max-height: 92vh; max-height: 92dvh; overflow-y: auto; }
.editor header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin-bottom: 14px; }
.editor header small { color: #8de7b2; letter-spacing: 1.6px; font-size: 10px; }
.editor header h3 { margin: 4px 0 0; font-size: 20px; overflow-wrap: anywhere; }
.icon { background: #2b2b2b; border: 0; color: #fff; width: 44px; height: 44px; border-radius: 10px; font-size: 20px; }
.editor-body { display: grid; grid-template-columns: 240px 1fr; gap: 18px; }
.stage { position: relative; width: 100%; aspect-ratio: 1; border-radius: 14px; overflow: hidden; background: #0e1511; border: 1px solid #2c3a31; touch-action: pan-y; }
.stage.draggable { cursor: grab; touch-action: none; }
.stage img { width: 100%; height: 100%; display: block; user-select: none; -webkit-user-drag: none; }
.hint-drag { position: absolute; left: 8px; bottom: 8px; background: rgba(0,0,0,.65); color: #d9f7e5; font-size: 11px; padding: 4px 8px; border-radius: 999px; pointer-events: none; }
.stage-caption { font-size: 12px; color: #9fb3a6; margin: 8px 0 0; }
.controls { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.controls small { color: #8fa397; font-size: 11.5px; line-height: 1.5; }
.controls label:not(.choose) { font-size: 12px; color: #cfd8d2; display: flex; flex-direction: column; gap: 6px; }
.controls input[type=range] { width: 100%; min-height: 32px; accent-color: #1db954; }
.choose { position: relative; display: inline-flex; gap: 8px; align-items: center; justify-content: center; background: #1c3728; color: #baffd6; border: 1px dashed #3b8a5d; border-radius: 12px; padding: 12px 14px; min-height: 48px; cursor: pointer; font-weight: 600; }
.choose.disabled { opacity: .5; pointer-events: none; }
.choose input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; font-size: 0; }
.choose:focus-within { outline: 2px solid #5ee4a0; outline-offset: 2px; }
.previews { display: flex; gap: 14px; align-items: flex-end; flex-wrap: wrap; margin-top: 4px; }
.previews figure { margin: 0; display: flex; flex-direction: column; gap: 6px; align-items: center; }
.previews figcaption { font-size: 10.5px; color: #8fa397; max-width: 90px; text-align: center; }
.p-card { width: 84px; height: 84px; border-radius: 10px; object-fit: cover; }
.p-round { width: 52px; height: 52px; border-radius: 50%; object-fit: cover; }
.p-player { width: 64px; height: 64px; border-radius: 12px; object-fit: cover; box-shadow: 0 6px 18px rgba(94,228,160,.18); }
.progress { margin: 14px 0 4px; font-size: 12.5px; color: #cfe9d9; display: flex; flex-direction: column; gap: 6px; }
.progress progress { width: 100%; height: 8px; accent-color: #1db954; }
.editor footer { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-top: 12px; padding: 12px 0 4px; position: sticky; bottom: -20px; background: #181818; border-top: 1px solid #262626; }
.editor footer span { font-size: 12.5px; color: #ffcdcd; flex: 1 1 100%; }
@media (max-width: 600px) {
  .covers-admin { padding: 16px; }
  .editor { padding: 16px; }
  .editor footer { bottom: -16px; }
  .editor-body { grid-template-columns: 1fr; }
  .stage-wrap { max-width: 300px; margin: 0 auto; width: 100%; }
  .editor footer > button { flex: 1 1 auto; }
}
</style>
