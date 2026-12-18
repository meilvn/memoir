<template>
  <teleport to="body">
    <div v-if="open" class="album-picker-overlay" @click.self="open = false">
      <div class="album-picker-card">
        <h3 class="picker-title">加入相册</h3>
        <p class="picker-sub">已选 {{ selectedCount }} 张，选择要加入的相册</p>
        <div class="picker-list">
          <button
            v-for="al in albums"
            :key="al.id"
            class="picker-item"
            :disabled="saving"
            @click="emit('add', al.id)"
          >
            <AppIcon name="folder" :size="16" />
            <span>{{ al.name }}</span>
          </button>
          <p v-if="!albums.length" class="picker-empty">还没有相册</p>
        </div>
        <button class="btn btn-secondary" @click="open = false">取消</button>
      </div>
    </div>
  </teleport>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

const open = defineModel('open', { type: Boolean, default: false })
defineProps({
  albums: { type: Array, default: () => [] },
  selectedCount: { type: Number, default: 0 },
  saving: Boolean,
})
const emit = defineEmits(['add'])
</script>

<style scoped lang="scss">
/* ===== 批量加入相册弹层 ===== */
.album-picker-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(22, 20, 18, 0.55);
  backdrop-filter: blur(6px);
  padding: $space-5;
}

.album-picker-card {
  width: 100%;
  max-width: 384px;
  padding: $space-6;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: $radius-lg;
  box-shadow: $shadow-lg;
  text-align: center;
}

.picker-title {
  font-family: $font-serif;
  font-size: $text-lg;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: $space-2;
}

.picker-sub {
  font-size: $text-sm;
  color: var(--text-secondary);
  margin-bottom: $space-4;
}

.picker-list {
  display: flex;
  flex-direction: column;
  gap: $space-2;
  margin-bottom: $space-5;
  max-height: 280px;
  overflow-y: auto;
}

.picker-item {
  display: flex;
  align-items: center;
  gap: $space-3;
  padding: $space-3 $space-4;
  border: 1px solid var(--border);
  border-radius: $radius-md;
  background: var(--bg-warm);
  color: var(--text-primary);
  font-size: $text-sm;
  font-family: inherit;
  cursor: pointer;
  transition: $transition-fast;

  &:hover:not(:disabled) {
    border-color: var(--primary);
    background: $primary-soft;
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
}

.picker-empty {
  font-size: $text-sm;
  color: var(--text-muted);
  padding: $space-4 0;
}
</style>
