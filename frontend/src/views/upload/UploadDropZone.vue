<template>
  <!-- 拖拽区域 -->
  <div
    class="drop-zone"
    :class="{ active: dragging, hasFiles }"
    @dragover.prevent="$emit('update:dragging', true)"
    @dragleave.prevent="$emit('update:dragging', false)"
    @drop.prevent="$emit('drop', $event)"
    @click="$emit('zone-click')"
  >
    <input
      v-if="!isMobile"
      ref="fileInput"
      type="file"
      multiple
      accept="image/*,video/*"
      class="sr-only"
      @change="$emit('select', $event)"
    />

    <!-- 手机端：照片、视频分开两个入口；input 直接铺满按钮由用户点到，避免 iPhone 上 label 转发点击在系统相册打开时被中断 -->
    <div v-if="isMobile" ref="mobilePickersRef" class="drop-content mobile-pickers" @click.stop>
      <span class="drop-icon"><AppIcon name="upload" :size="28" /></span>
      <p class="drop-text">选择要上传的回忆</p>
      <div class="mobile-pick-row">
        <div class="btn btn-primary mobile-pick-btn" :class="{ busy: uploading }">
          <AppIcon name="image" :size="16" class="mobile-pick-glyph" />
          <span>选照片</span>
          <input
            ref="mobilePhotoInput"
            type="file"
            multiple
            accept="image/*"
            class="mobile-pick-input"
            :disabled="uploading"
            aria-label="选择照片"
            @click="$emit('picker-open', 'photo')"
            @change="$emit('mobile-select', $event)"
            @cancel="$emit('picker-cancel')"
          />
        </div>
        <div class="btn btn-secondary mobile-pick-btn" :class="{ busy: uploading }">
          <AppIcon name="film" :size="16" class="mobile-pick-glyph" />
          <span>选视频</span>
          <!-- 支持一次多选视频，选完统一加入待上传队列 -->
          <input
            ref="mobileVideoInput"
            type="file"
            multiple
            accept="video/*"
            class="mobile-pick-input"
            :disabled="uploading"
            aria-label="选择视频"
            @click="$emit('picker-open', 'video')"
            @change="$emit('mobile-select', $event)"
            @cancel="$emit('picker-cancel')"
          />
        </div>
      </div>
      <p v-show="pickerWaiting" class="picker-waiting">
        iPhone 正在准备文件，视频较大或较多时可能需要几十秒，请稍候…
      </p>
      <ul v-show="!pickerWaiting" class="mobile-tips">
        <li>照片建议每次选 30 张以内；视频支持一次多选，也可继续添加</li>
        <li>如果选完没有出现文件，请先确认视频已从 iCloud 下载到本机，或换一段较短视频重试</li>
        <li>可在「设置 → 照片」选「下载并保留原片」，读取会更快</li>
      </ul>
      <p v-if="pickerNotice" class="picker-notice">{{ pickerNotice }}</p>
      <p class="drop-hint">最多 {{ maxCount }} 个文件，图片单张不超过 500 MB，视频不限大小</p>
    </div>

    <div v-else class="drop-content">
      <span class="drop-icon"><AppIcon name="upload" :size="28" /></span>
      <p class="drop-text">拖拽文件或文件夹到这里，或点击选择</p>
      <p class="drop-hint">最多 {{ maxCount }} 个文件，图片单张不超过 500 MB，视频不限大小</p>
      <button
        v-if="isElectron"
        type="button"
        class="btn btn-secondary folder-pick-btn"
        :disabled="uploading || pickingFolder"
        @click.stop="$emit('desktop-folder')"
      >
        <AppIcon name="folder" :size="15" />
        <span>{{ pickingFolder ? '正在扫描文件夹…' : '选择本地文件夹批量导入' }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  dragging: { type: Boolean, default: false },
  hasFiles: { type: Boolean, default: false },
  isMobile: { type: Boolean, default: false },
  isElectron: { type: Boolean, default: false },
  uploading: { type: Boolean, default: false },
  pickingFolder: { type: Boolean, default: false },
  pickerWaiting: { type: Boolean, default: false },
  pickerNotice: { type: String, default: '' },
  maxCount: { type: Number, default: 50 },
})

defineEmits(['update:dragging', 'drop', 'select', 'mobile-select', 'zone-click', 'picker-open', 'picker-cancel', 'desktop-folder'])

const fileInput = ref(null)
const mobilePickersRef = ref(null)
const mobilePhotoInput = ref(null)
const mobileVideoInput = ref(null)

defineExpose({ fileInput, mobilePickersRef, mobilePhotoInput, mobileVideoInput })
</script>

<style scoped lang="scss">
/* ===== 拖拽区域 ===== */
.drop-zone {
  border: 2px dashed var(--border-strong);
  border-radius: $radius-lg;
  padding: $space-8 $space-5;
  text-align: center;
  cursor: pointer;
  background: var(--bg-card);
  transition: $transition;
  position: relative;
  overflow: hidden;

  &:hover, &.active {
    border-color: var(--primary);
    background: linear-gradient(135deg, rgba(var(--primary-rgb), 0.08) 0%, rgba(var(--primary-rgb), 0.04) 100%);
    transform: translateY(-2px);
    box-shadow: 0 8px 24px rgba(var(--primary-rgb), 0.15);
  }

  &.hasFiles {
    border-style: solid;
    border-color: var(--border);
    background: var(--bg-light);
    padding: $space-4 $space-5;
  }
}

.drop-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $space-2;
}

.drop-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: $primary-soft;
  color: var(--primary);
  margin-bottom: $space-2;
}

.drop-text {
  font-size: $text-base;
  font-weight: 500;
  color: var(--text-primary);
}

.drop-hint {
  font-size: $text-sm;
  color: var(--text-muted);
  margin-top: 4px;
}

.folder-pick-btn {
  margin-top: $space-3;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.mobile-pick-row {
  display: flex;
  gap: $space-3;
  width: 100%;
  max-width: 360px;
  margin-top: $space-2;
}

.mobile-pick-btn {
  position: relative;
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 46px;
  cursor: pointer;
  overflow: hidden;

  &.busy {
    opacity: 0.6;
  }

  > span,
  .mobile-pick-glyph {
    pointer-events: none;
  }
}

.mobile-pick-input {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  opacity: 0;
  cursor: pointer;
  font-size: 16px;
  z-index: 2;
  -webkit-appearance: none;
  appearance: none;

  &:disabled {
    cursor: default;
  }
}

.picker-waiting {
  margin-top: $space-3;
  padding: $space-2 $space-3;
  border-radius: $radius-sm;
  background: $primary-soft;
  color: var(--primary-text);
  font-size: $text-sm;
  line-height: 1.5;
}

.picker-notice {
  margin: $space-2 0 0;
  padding: $space-2 $space-3;
  border-radius: $radius-sm;
  background: rgba(var(--warning-rgb), 0.1);
  color: var(--warning);
  font-size: $text-xs;
  line-height: 1.6;
  text-align: left;
}

.mobile-tips {
  margin: $space-3 0 0;
  padding: 0;
  list-style: none;
  text-align: left;
  font-size: $text-xs;
  color: var(--text-muted);
  line-height: 1.7;

  li::before {
    content: '· ';
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border-width: 0;
}
</style>
