<template>
  <!-- 可选：顺手归入相册 -->
  <div class="album-assign">
    <div class="assign-label">
      <AppIcon name="folder" :size="15" />
      <span>上传后顺手归入相册（可选）</span>
    </div>
    <div class="assign-chips" role="radiogroup" aria-label="选择目标相册">
      <button
        type="button"
        class="assign-chip"
        :class="{ active: !modelValue }"
        :disabled="uploading"
        role="radio"
        :aria-checked="!modelValue"
        @click="$emit('update:modelValue', '')"
      >
        仅存画廊
      </button>
      <button
        v-for="al in albums"
        :key="al.id"
        type="button"
        class="assign-chip"
        :class="{ active: modelValue === al.id }"
        :disabled="uploading"
        role="radio"
        :aria-checked="modelValue === al.id"
        @click="$emit('update:modelValue', al.id)"
      >
        {{ al.name }}
      </button>
    </div>
  </div>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  albums: { type: Array, default: () => [] },
  modelValue: { type: [String, Number], default: '' },
  uploading: { type: Boolean, default: false },
})

defineEmits(['update:modelValue'])
</script>

<style scoped lang="scss">
/* ===== 归属相册选择 ===== */
.album-assign {
  margin-top: $space-4;
  padding: $space-4;
  border-radius: $radius-md;
  background: var(--bg-card);
  border: 1px solid var(--border);
}

.assign-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: $text-xs;
  color: var(--text-secondary);
  margin-bottom: $space-3;
}

.assign-chips {
  display: flex;
  flex-wrap: wrap;
  gap: $space-2;
}

.assign-chip {
  height: 30px;
  padding: 0 12px;
  border-radius: $radius-full;
  border: 1px solid var(--border);
  background: var(--bg-warm);
  color: var(--text-secondary);
  font-size: $text-xs;
  cursor: pointer;
  transition: background-color 0.12s $ease-out, border-color 0.12s $ease-out, color 0.12s $ease-out;

  &:hover:not(:disabled) {
    border-color: var(--primary);
    color: var(--primary-text);
  }

  &.active {
    background: $primary-soft;
    border-color: var(--primary);
    color: var(--primary-text);
    font-weight: 600;
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
}
</style>
