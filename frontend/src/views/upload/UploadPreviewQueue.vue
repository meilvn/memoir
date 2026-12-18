<template>
  <!-- 已选文件预览 -->
  <div class="preview-section">
    <div class="preview-head">
      <span>已选 {{ files.length }} 个文件</span>
      <div class="preview-head-actions">
        <button type="button" class="link-btn add-more-btn" :disabled="uploading" @click="$emit('add')">添加</button>
        <button type="button" class="link-btn" :disabled="uploading" @click="$emit('clear')">清空</button>
      </div>
    </div>
    <div class="preview-grid">
      <div v-for="(f, i) in files" :key="f.id" class="preview-item" :class="`st-${f.status}`">
        <img v-if="f.preview" :src="f.preview" :alt="f.name" />
        <span v-if="f.isVideo && f.preview" class="video-badge">
          <AppIcon name="play" :size="12" />
        </span>
        <div v-else class="preview-placeholder">
          <AppIcon :name="f.isVideo ? 'play' : 'image'" :size="20" />
          <span class="placeholder-name">{{ f.name }}</span>
        </div>
        <button v-if="!uploading" class="preview-remove" @click.stop="$emit('remove', i)" title="移除">
          <AppIcon name="close" :size="12" />
        </button>
        <span v-if="isOversized(f)" class="preview-warn">图片超出 500 MB</span>
        <span v-else-if="f.status === 'uploading'" class="preview-status is-uploading">上传中…</span>
        <span v-else-if="f.status === 'done'" class="preview-status is-done">✓ 已上传</span>
        <span v-else-if="f.status === 'dup'" class="preview-status is-dup">已存在跳过</span>
        <span v-else-if="f.status === 'error'" class="preview-status is-error" :title="f.errorMsg || '上传失败'">
          {{ f.errorMsg || '上传失败' }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  files: { type: Array, default: () => [] },
  uploading: { type: Boolean, default: false },
})

defineEmits(['add', 'clear', 'remove'])

const MAX_IMAGE_SIZE = 500 * 1024 * 1024 // 图片上限 500 MB；视频不限制大小

function isVideoFile(file) {
  const t = file?.type || ''
  if (t.startsWith('video/')) return true
  return /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(file?.name || '')
}

function isOversized(f) {
  return !isVideoFile(f.file || f) && (f.file || f).size > MAX_IMAGE_SIZE
}
</script>

<style scoped lang="scss">
/* ===== 预览网格 ===== */
.preview-section {
  margin-top: $space-5;
}

.preview-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: $space-3;
  font-size: $text-sm;
  color: var(--text-secondary);
}

.preview-head-actions {
  display: flex;
  align-items: center;
  gap: $space-1;
}

.link-btn {
  background: none;
  border: none;
  color: var(--error);
  cursor: pointer;
  font-size: $text-sm;
  padding: 4px 8px;
  border-radius: $radius-sm;

  &:hover:not(:disabled) {
    background: rgba(var(--error-rgb), 0.08);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.add-more-btn {
  color: var(--primary-text);

  &:hover:not(:disabled) {
    background: $primary-soft;
  }
}

.preview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: $space-3;
}

.preview-item {
  position: relative;
  aspect-ratio: 1;
  border-radius: $radius-sm;
  overflow: hidden;
  border: 1px solid var(--border);
  background: var(--bg-light);

  img, video {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  video {
    object-fit: cover;
  }
}

.video-badge {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  display: grid;
  place-items: center;
  pointer-events: none;
}

.preview-remove {  position: absolute;
  top: 6px;
  right: 6px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  border: none;
  cursor: pointer;
  display: grid;
  place-items: center;
  transition: $transition-fast;

  &:hover {
    background: var(--error);
  }
}

.preview-warn,
.preview-status {
  position: absolute;
  bottom: 6px;
  left: 6px;
  right: 6px;
  padding: 3px 6px;
  background: rgba(28, 25, 22, 0.72);
  color: #fff;
  font-size: 0.7rem;
  text-align: center;
  border-radius: 4px;
  backdrop-filter: blur(4px);
}

.preview-status {
  &.is-uploading {
    background: rgba(var(--primary-rgb), 0.9);
  }
  &.is-done {
    background: rgba(var(--success-rgb), 0.9);
  }
  &.is-dup {
    background: rgba(var(--warning-rgb), 0.92);
  }
  &.is-error {
    background: rgba(var(--error-rgb), 0.9);
  }
}

.preview-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px;
  background: var(--bg-subtle, rgba(0, 0, 0, 0.04));
  color: var(--text-muted);
  text-align: center;

  .placeholder-name {
    font-size: 10px;
    line-height: 1.25;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* 平板 641–1024：预览 4 列 */
@media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-tablet) {
  .preview-grid {
    grid-template-columns: repeat(4, 1fr);
  }
}

/* 手机 ≤640：预览 3 列 */
@media (max-width: $bp-mobile) {
  .preview-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}
</style>
