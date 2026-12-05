<template>
  <img
    class="cover-img"
    :src="resolved.src"
    :alt="alt"
    :loading="eager ? 'eager' : 'lazy'"
    :fetchpriority="eager ? 'high' : undefined"
    decoding="async"
    draggable="false"
    :data-cover="resolved.custom ? 'custom' : 'default'"
    @error="onError"
  />
</template>

<script setup>
// Uma única imagem para cantor, estilo, pasta ou música. Se a personalizada não existe ou
// falha ao carregar, troca sozinha pela padrão: nunca fica espaço vazio nem imagem quebrada.
import { computed } from 'vue'
import { coverSource, markCoverBroken } from '@/services/covers'

const props = defineProps({
  kind: { type: String, default: 'musica' },
  name: { type: String, default: '' },
  track: { type: Object, default: null },
  size: { type: String, default: 'thumb' },
  alt: { type: String, default: '' },
  eager: { type: Boolean, default: false },
})
const resolved = computed(() => coverSource({ kind: props.kind, name: props.name, track: props.track, size: props.size }))
function onError() { if (resolved.value.custom) markCoverBroken(resolved.value.custom) }
</script>

<style scoped>
.cover-img { object-fit: cover; background: #132019; }
</style>
