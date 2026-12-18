<template>
  <Teleport to="body">
    <div v-if="modelValue" class="avatar-crop-overlay" @click.self="cancelCrop">
      <div class="avatar-crop-dialog" role="dialog" aria-modal="true" aria-label="裁剪头像">
        <div class="avatar-crop-head">
          <h3>裁剪头像</h3>
          <button type="button" class="crop-close" :disabled="cropUploading" aria-label="关闭" @click="cancelCrop">
            <AppIcon name="close" :size="16" />
          </button>
        </div>
        <div
          class="avatar-crop-stage"
          :style="{ width: `${CROP_STAGE}px`, height: `${CROP_STAGE}px` }"
          @pointerdown="onCropPointerDown"
          @pointermove="onCropPointerMove"
          @pointerup="onCropPointerUp"
          @pointercancel="onCropPointerUp"
          @wheel.prevent="onCropWheel"
        >
          <img
            v-if="cropSrc"
            ref="cropImgEl"
            :src="cropSrc"
            :style="cropImageStyle"
            alt="裁剪预览"
            draggable="false"
            @load="onCropImageLoad"
            @dragstart.prevent
          />
        </div>
        <p class="avatar-crop-tip">拖动图片选择任意位置，可用滑块或双指缩放</p>
        <div class="avatar-crop-zoom">
          <span>缩放</span>
          <input
            type="range"
            min="1"
            max="4"
            step="0.01"
            :value="cropZoom"
            :disabled="cropUploading || !cropReady"
            aria-label="缩放头像"
            @input="onCropZoomInput"
          />
        </div>
        <div class="avatar-crop-actions">
          <button type="button" class="btn btn-ghost" :disabled="cropUploading" @click="cancelCrop">取消</button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="cropUploading || !cropReady"
            @click="confirmCrop"
          >
            {{ cropUploading ? '保存中…' : '保存头像' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useToast } from 'vue-toastification'
import { usersApi } from '@/api'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  file: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'saved', 'uploading-change'])

const toast = useToast()

const CROP_STAGE = 280
const CROP_OUTPUT = 512
const CROP_MAX_ZOOM = 4

const cropSrc = ref('')
const cropImgEl = ref(null)
const cropZoom = ref(1)
const cropX = ref(0)
const cropY = ref(0)
const cropW = ref(0)
const cropH = ref(0)
const cropUploading = ref(false)
let cropObjectUrl = ''
let cropBitmap = null
let cropSourceMime = 'image/jpeg'
const cropPointers = new Map()
let cropDragStart = null
let cropPinchStart = null

const cropScale = computed(() => {
  if (!cropW.value || !cropH.value) return 1
  const cover = Math.max(CROP_STAGE / cropW.value, CROP_STAGE / cropH.value)
  return cover * cropZoom.value
})
const cropReady = computed(() => cropW.value > 0 && cropH.value > 0)
const cropImageStyle = computed(() => {
  const s = cropScale.value
  return {
    width: `${cropW.value * s}px`,
    height: `${cropH.value * s}px`,
    transform: `translate3d(${cropX.value}px, ${cropY.value}px, 0)`,
  }
})

function clampCrop() {
  if (!cropW.value || !cropH.value) return
  const s = cropScale.value
  const dw = cropW.value * s
  const dh = cropH.value * s
  cropX.value = Math.min(0, Math.max(CROP_STAGE - dw, cropX.value))
  cropY.value = Math.min(0, Math.max(CROP_STAGE - dh, cropY.value))
}

function centerCrop() {
  const s = cropScale.value
  cropX.value = (CROP_STAGE - cropW.value * s) / 2
  cropY.value = (CROP_STAGE - cropH.value * s) / 2
}

function applyCropZoom(next) {
  const nz = Math.min(CROP_MAX_ZOOM, Math.max(1, next))
  if (!cropW.value || !cropH.value) {
    cropZoom.value = nz
    return
  }
  const prev = cropScale.value
  const cx = (CROP_STAGE / 2 - cropX.value) / prev
  const cy = (CROP_STAGE / 2 - cropY.value) / prev
  cropZoom.value = nz
  const s = cropScale.value
  cropX.value = CROP_STAGE / 2 - cx * s
  cropY.value = CROP_STAGE / 2 - cy * s
  clampCrop()
}

function onCropZoomInput(e) {
  applyCropZoom(Number(e.target.value))
}

function onCropWheel(e) {
  applyCropZoom(cropZoom.value * (e.deltaY < 0 ? 1.08 : 1 / 1.08))
}

function onCropPointerDown(e) {
  if (!cropReady.value || cropUploading.value) return
  e.preventDefault()
  e.currentTarget.setPointerCapture?.(e.pointerId)
  cropPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (cropPointers.size === 1) {
    cropDragStart = { sx: e.clientX, sy: e.clientY, ox: cropX.value, oy: cropY.value }
    cropPinchStart = null
  } else if (cropPointers.size === 2) {
    const pts = [...cropPointers.values()]
    cropPinchStart = {
      dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
      zoom: cropZoom.value,
    }
    cropDragStart = null
  }
}

function onCropPointerMove(e) {
  if (!cropPointers.has(e.pointerId)) return
  cropPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (cropPointers.size === 2 && cropPinchStart) {
    const pts = [...cropPointers.values()]
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
    applyCropZoom(cropPinchStart.zoom * (dist / cropPinchStart.dist))
  } else if (cropPointers.size === 1 && cropDragStart) {
    cropX.value = cropDragStart.ox + (e.clientX - cropDragStart.sx)
    cropY.value = cropDragStart.oy + (e.clientY - cropDragStart.sy)
    clampCrop()
  }
}

function onCropPointerUp(e) {
  cropPointers.delete(e.pointerId)
  if (cropPointers.size === 1) {
    const p = [...cropPointers.values()][0]
    cropDragStart = { sx: p.x, sy: p.y, ox: cropX.value, oy: cropY.value }
    cropPinchStart = null
  } else if (cropPointers.size === 0) {
    cropDragStart = null
    cropPinchStart = null
  }
}

function releaseCropResources() {
  if (cropBitmap && cropBitmap !== cropImgEl.value) {
    try { cropBitmap.close?.() } catch {}
  }
  cropBitmap = null
  if (cropObjectUrl) {
    URL.revokeObjectURL(cropObjectUrl)
    cropObjectUrl = ''
  }
  cropSrc.value = ''
  cropPointers.clear()
  cropDragStart = null
  cropPinchStart = null
  cropW.value = 0
  cropH.value = 0
  cropZoom.value = 1
  cropX.value = 0
  cropY.value = 0
}

function openCrop(file) {
  releaseCropResources()
  cropSourceMime = file.type
  cropObjectUrl = URL.createObjectURL(file)
  cropSrc.value = cropObjectUrl
  cropZoom.value = 1
}

async function onCropImageLoad(e) {
  const img = e.target
  let bitmap = img
  try {
    bitmap = await createImageBitmap(img, { imageOrientation: 'from-image' })
  } catch {
    bitmap = img
  }
  if (!props.modelValue) {
    if (bitmap !== img) {
      try { bitmap.close?.() } catch {}
    }
    return
  }
  if (cropBitmap && cropBitmap !== img && cropBitmap !== cropImgEl.value) {
    try { cropBitmap.close?.() } catch {}
  }
  cropBitmap = bitmap
  cropW.value = bitmap.width || img.naturalWidth
  cropH.value = bitmap.height || img.naturalHeight
  cropZoom.value = 1
  centerCrop()
}

function closeCrop() {
  releaseCropResources()
  emit('update:modelValue', false)
}

function cancelCrop() {
  if (cropUploading.value) return
  closeCrop()
}

async function confirmCrop() {
  if (!cropBitmap || !cropReady.value || cropUploading.value) return
  cropUploading.value = true
  emit('uploading-change', true)
  try {
    const scale = cropScale.value
    const sx = (0 - cropX.value) / scale
    const sy = (0 - cropY.value) / scale
    const sw = CROP_STAGE / scale
    const sh = CROP_STAGE / scale
    const canvas = document.createElement('canvas')
    canvas.width = CROP_OUTPUT
    canvas.height = CROP_OUTPUT
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('浏览器不支持图片裁剪')
    const outputMime = cropSourceMime === 'image/png' ? 'image/png' : 'image/jpeg'
    if (outputMime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, CROP_OUTPUT, CROP_OUTPUT)
    }
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(cropBitmap, sx, sy, sw, sh, 0, 0, CROP_OUTPUT, CROP_OUTPUT)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outputMime, 0.92))
    if (!blob) throw new Error('生成裁剪图片失败')
    const ext = outputMime === 'image/png' ? 'png' : 'jpg'
    const croppedFile = new File([blob], `avatar.${ext}`, { type: outputMime })
    const user = await usersApi.uploadAvatar(croppedFile)
    emit('saved', user)
    toast.success('头像已更新')
    closeCrop()
  } catch (err) {
    const msg = err.response?.data?.message
    toast.error(typeof msg === 'string' ? msg : err?.message || '头像上传失败')
  } finally {
    cropUploading.value = false
    emit('uploading-change', false)
  }
}

watch(
  () => [props.modelValue, props.file],
  ([open, file]) => {
    if (open && file) openCrop(file)
    else if (!open) releaseCropResources()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  releaseCropResources()
})
</script>

<style scoped lang="scss">
/* ===== 头像裁剪弹窗 ===== */
.avatar-crop-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: rgba(12, 10, 8, 0.58);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.avatar-crop-dialog {
  width: min(360px, 100%);
  padding: $space-4 $space-5 $space-5;
  border-radius: $radius-lg;
  background: var(--bg-card);
  border: 1px solid var(--border);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.28);
  color: var(--text-primary);
}

.avatar-crop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: $space-3;

  h3 {
    margin: 0;
    font-size: $text-lg;
    font-weight: 600;
  }
}

.crop-close {
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--text-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: var(--bg-light);
    color: var(--text-primary);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.avatar-crop-stage {
  position: relative;
  margin: 0 auto;
  border-radius: 50%;
  overflow: hidden;
  background: #1f1b17;
  touch-action: none;
  user-select: none;
  cursor: grab;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.35), inset 0 0 0 1px rgba(0, 0, 0, 0.12);

  &:active {
    cursor: grabbing;
  }

  img {
    position: absolute;
    top: 0;
    left: 0;
    max-width: none;
    display: block;
    pointer-events: none;
    transform-origin: 0 0;
    will-change: transform;
  }
}

.avatar-crop-tip {
  margin: $space-3 0 $space-2;
  text-align: center;
  font-size: $text-xs;
  color: var(--text-muted);
}

.avatar-crop-zoom {
  display: flex;
  align-items: center;
  gap: $space-3;
  padding: 0 $space-1;
  font-size: $text-xs;
  color: var(--text-secondary);

  input[type='range'] {
    flex: 1;
    accent-color: var(--primary);
    cursor: pointer;

    &:disabled {
      cursor: default;
    }
  }
}

.avatar-crop-actions {
  display: flex;
  justify-content: flex-end;
  gap: $space-2;
  margin-top: $space-4;
}
</style>
