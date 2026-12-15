<template>
  <transition name="fade">
    <div v-if="count > 0" class="batch-bar">
      <button class="batch-btn ghost" @click="emit('toggle-select-all')">
        <AppIcon :name="allSelected ? 'check' : 'grid'" :size="14" />
        {{ allSelected ? '取消全选' : '全选当前' }}
      </button>
      <span class="batch-count">已选 {{ count }} 项</span>
      <button class="batch-btn" @click="emit('favorite')">
        <AppIcon name="heart" :size="14" />批量收藏
      </button>
      <button class="batch-btn" @click="emit('add-to-album')">
        <AppIcon name="folder" :size="14" />加入相册
      </button>
      <button class="batch-btn" @click="emit('edit-metadata')">
        <AppIcon name="pin" :size="14" />补录时间/地点
      </button>
      <button class="batch-btn" @click="emit('download')">
        <AppIcon name="download" :size="14" />批量下载
      </button>
      <button class="batch-btn danger" @click="emit('delete')">
        <AppIcon name="trash" :size="14" />批量删除
      </button>
      <button class="batch-btn ghost" @click="emit('cancel')">取消选择</button>
    </div>
  </transition>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  count: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  allSelected: { type: Boolean, default: false },
})

const emit = defineEmits([
  'toggle-select-all', 'favorite', 'add-to-album', 'edit-metadata', 'download', 'delete', 'cancel',
])
</script>

<style scoped lang="scss">
/* 吸底悬浮批量工具条 */
.batch-bar {
  position: fixed;
  bottom: $space-5;
  left: 50%;
  transform: translateX(-50%);
  z-index: 900;
  display: flex;
  align-items: center;
  gap: $space-3;
  flex-wrap: wrap;
  justify-content: center;
  max-width: calc(100vw - 32px);
  padding: $space-3 $space-4;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: $radius-full;
  box-shadow: $shadow-lg;

  .batch-count {
    font-weight: 600;
    color: var(--primary);
  }

  .batch-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px $space-3;
    border: 1px solid var(--border);
    border-radius: $radius-sm;
    background: var(--bg-card);
    color: var(--text-secondary);
    font-size: $text-sm;
    font-family: inherit;
    cursor: pointer;
    transition: $transition-fast;

    &:hover {
      border-color: var(--primary);
      color: var(--primary);
    }

    &.danger {
      color: var(--error);
      border-color: rgba(var(--error-rgb), 0.3);

      &:hover {
        background: rgba(var(--error-rgb), 0.08);
        border-color: var(--error);
      }
    }

    &.ghost {
      background: none;
      border-color: transparent;
      color: var(--text-muted);

      &:hover {
        color: var(--text-primary);
      }
    }
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* 手机：抬到顶部导航（底部 Tab）之上，并让出安全区，避免压住导航和小陶 */
@media (max-width: $bp-mobile) {
  .batch-bar {
    bottom: calc(74px + env(safe-area-inset-bottom));
    z-index: 89;
    max-width: calc(100vw - 24px);
    padding: $space-2 $space-3;
    gap: $space-2;
    border-radius: $radius-lg;

    .batch-btn {
      padding: 6px 10px;
      font-size: $text-xs;
    }
  }
}
</style>
