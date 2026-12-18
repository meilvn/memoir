<template>
  <teleport to="body">
    <transition name="fade">
      <div
        v-if="visible"
        class="drop-overlay"
        @dragover.prevent
        @dragleave.prevent="emit('dragleave')"
        @drop.prevent="emit('drop', $event)"
      >
        <div class="drop-overlay-card">
          <span class="drop-overlay-icon"><AppIcon name="upload" :size="28" /></span>
          <p class="drop-overlay-title serif">松开即可上传到回忆画廊</p>
          <p class="drop-overlay-sub">支持批量拖入照片或视频，自动并发上传</p>
        </div>
      </div>
    </transition>
  </teleport>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  visible: Boolean,
})
const emit = defineEmits(['dragleave', 'drop'])
</script>

<style scoped lang="scss">
/* ===== 全屏拖拽上传蒙层 ===== */
.drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 1500;
  display: grid;
  place-items: center;
  padding: $space-5;
  background: rgba(28, 25, 22, 0.56);
  backdrop-filter: blur(6px);
}

.drop-overlay-card {
  width: min(440px, 92vw);
  padding: $space-7 $space-6;
  border-radius: $radius-lg;
  border: 2px dashed var(--primary);
  background: var(--bg-card);
  box-shadow: $shadow-lg;
  text-align: center;
  pointer-events: none;
}

.drop-overlay-icon {
  width: 58px;
  height: 58px;
  margin: 0 auto $space-4;
  border-radius: 50%;
  background: $primary-soft;
  color: var(--primary);
  display: grid;
  place-items: center;
}

.drop-overlay-title {
  font-size: $text-xl;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: $space-2;
}

.drop-overlay-sub {
  font-size: $text-sm;
  color: var(--text-secondary);
}
</style>
