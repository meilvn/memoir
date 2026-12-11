<template>
  <div class="person-avatar" :style="{ width: `${size}px`, height: `${size}px` }">
    <img
      v-if="imgUrl && !errored"
      :src="imgUrl"
      :alt="name || '人物头像'"
      :style="imgStyle"
      decoding="async"
      @error="errored = true"
    />
    <span v-else class="avatar-fallback" :style="{ fontSize: `${Math.round(size * 0.36)}px` }">
      {{ fallbackChar }}
    </span>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useMediaStore } from '@/stores/media'

const props = defineProps({
  coverPath: { type: String, default: '' },
  box: { type: Object, default: null },
  name: { type: String, default: '' },
  size: { type: Number, default: 88 },
})

const mediaStore = useMediaStore()
const errored = ref(false)

watch(() => props.coverPath, () => {
  errored.value = false
})

const imgUrl = computed(() => (props.coverPath ? mediaStore.getMediaUrl(props.coverPath) : ''))

const fallbackChar = computed(() => {
  const clean = (props.name || '').trim()
  return clean ? clean[0].toUpperCase() : '?'
})

// 按归一化人脸框 [0..1] 居中放大裁切，让人物面庞自然充满头像圆框
const imgStyle = computed(() => {
  const b = props.box
  if (!b || !b.width || !b.height) {
    return { objectPosition: '50% 35%' }
  }
  const cx = Math.max(5, Math.min(95, (b.x + b.width / 2) * 100))
  const cy = Math.max(5, Math.min(95, (b.y + b.height / 2) * 100))
  const faceSpan = Math.max(b.width, b.height, 0.14)
  const zoom = Math.min(3.4, Math.max(1.25, 0.56 / faceSpan))
  return {
    objectPosition: `${cx.toFixed(1)}% ${cy.toFixed(1)}%`,
    transformOrigin: `${cx.toFixed(1)}% ${cy.toFixed(1)}%`,
    transform: `scale(${zoom.toFixed(2)})`,
  }
})
</script>

<style scoped lang="scss">
.person-avatar {
  border-radius: 50%;
  overflow: hidden;
  background: color-mix(in srgb, var(--primary) 12%, var(--bg-light));
  border: 2px solid var(--border);
  display: grid;
  place-items: center;
  flex-shrink: 0;
  position: relative;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.25s $ease-out;
  }
}

.avatar-fallback {
  font-weight: 600;
  color: var(--primary);
  user-select: none;
}
</style>
