<template>
  <div class="upload-page">
    <header class="upload-head">
      <p class="eyebrow">Upload</p>
      <h1 class="page-title serif">上传回忆</h1>
      <p class="page-sub">支持 JPG、PNG、MP4、MOV 等格式</p>
    </header>

    <!-- 拖拽区域 -->
    <div
      class="drop-zone"
      :class="{ active: dragging, hasFiles: files.length }"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
      @click="triggerInput"
    >
      <input ref="fileInput" type="file" multiple accept="image/*,video/*" class="sr-only" @change="onSelect" />
      <div class="drop-content">
        <span class="drop-icon"><AppIcon name="upload" :size="28" /></span>
        <p class="drop-text">拖拽文件或文件夹到这里，或点击选择</p>
        <p class="drop-hint">最多 {{ MAX_COUNT }} 个文件，单文件不超过 50 MB</p>
        <button
          v-if="isElectron"
          type="button"
          class="btn btn-secondary folder-pick-btn"
          :disabled="uploading || pickingFolder"
          @click.stop="pickDesktopFolder"
        >
          <AppIcon name="folder" :size="15" />
          <span>{{ pickingFolder ? '正在扫描文件夹…' : '选择本地文件夹批量导入' }}</span>
        </button>
      </div>
    </div>

    <!-- 可选：顺手归入相册 -->
    <div v-if="albums.length && (files.length || !lastUploadedCount)" class="album-assign">
      <div class="assign-label">
        <AppIcon name="folder" :size="15" />
        <span>上传后顺手归入相册（可选）</span>
      </div>
      <div class="assign-chips" role="radiogroup" aria-label="选择目标相册">
        <button
          type="button"
          class="assign-chip"
          :class="{ active: !selectedAlbumId }"
          :disabled="uploading"
          role="radio"
          :aria-checked="!selectedAlbumId"
          @click="selectedAlbumId = ''"
        >
          仅存画廊
        </button>
        <button
          v-for="al in albums"
          :key="al.id"
          type="button"
          class="assign-chip"
          :class="{ active: selectedAlbumId === al.id }"
          :disabled="uploading"
          role="radio"
          :aria-checked="selectedAlbumId === al.id"
          @click="selectedAlbumId = al.id"
        >
          {{ al.name }}
        </button>
      </div>
    </div>

    <!-- 已选文件预览 -->
    <div v-if="files.length" class="preview-section">
      <div class="preview-head">
        <span>已选 {{ files.length }} 个文件</span>
        <button class="link-btn" :disabled="uploading" @click="clearAll">清空</button>
      </div>
      <div class="preview-grid">
        <div v-for="(f, i) in files" :key="f.id" class="preview-item" :class="`st-${f.status}`">
          <img v-if="isImage(f)" :src="f.preview" :alt="f.name" />
          <video v-else :src="f.preview" muted playsinline />
          <button v-if="!uploading" class="preview-remove" @click.stop="removeFile(i)" title="移除">
            <AppIcon name="close" :size="12" />
          </button>
          <span v-if="f.size > MAX_SIZE" class="preview-warn">超出 50 MB</span>
          <span v-else-if="f.status === 'uploading'" class="preview-status is-uploading">上传中…</span>
          <span v-else-if="f.status === 'done'" class="preview-status is-done">✓ 已上传</span>
          <span v-else-if="f.status === 'dup'" class="preview-status is-dup">已存在跳过</span>
          <span v-else-if="f.status === 'error'" class="preview-status is-error">上传失败</span>
        </div>
      </div>
    </div>

    <!-- 上传进度条 -->
    <div v-if="uploading" class="upload-progress">
      <div class="progress-track">
        <div class="progress-fill" :style="{ width: `${progress}%` }" />
      </div>
      <span class="progress-label">正在并发上传 {{ completedCount }} / {{ totalToUpload }}（{{ progress }}%）</span>
    </div>

    <!-- 全部上传完成提示 -->
    <div v-if="lastUploadedCount > 0 && !files.length && !uploading" class="upload-done">
      <div class="done-text">
        <AppIcon name="check" :size="18" class="done-icon" />
        <span>
          已成功上传 <strong>{{ lastUploadedCount }}</strong> 个回忆
          <template v-if="lastAlbumName">，并加入相册「<strong>{{ lastAlbumName }}</strong>」</template>
        </span>
      </div>
      <div class="done-actions">
        <button type="button" class="btn btn-secondary" @click="triggerInput">继续上传</button>
        <router-link v-if="lastAlbumId" :to="`/albums/${lastAlbumId}`" class="btn btn-primary">查看相册</router-link>
        <router-link v-else to="/gallery" class="btn btn-primary">前往画廊</router-link>
      </div>
    </div>

    <!-- 错误提示 -->
    <div v-if="error" class="upload-error">{{ error }}</div>

    <!-- 上传按钮 -->
    <div v-if="files.length" class="upload-actions">
      <button class="btn btn-primary" :disabled="uploading || !hasValid" @click="submit">
        {{ uploading ? `上传中 ${progress}%` : `开始上传 (${validCount})` }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useMediaStore } from '@/stores/media'
import { albumsApi } from '@/api'
import { scanUploadedFileSilently } from '@/composables/useFaceScanner'
import { useToast } from 'vue-toastification'
import { celebrateMascot } from '@/composables/useMascot'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const mediaStore = useMediaStore()
const toast = useToast()

const files = ref([])
const dragging = ref(false)
const uploading = ref(false)
const progress = ref(0)
const completedCount = ref(0)
const totalToUpload = ref(0)
const lastUploadedCount = ref(0)
const albums = ref([])
const selectedAlbumId = ref('')
const lastAlbumId = ref('')
const lastAlbumName = ref('')
const error = ref('')
const fileInput = ref(null)
let itemSeq = 0

onMounted(async () => {
  try {
    albums.value = (await albumsApi.findAll()) || []
  } catch {
    albums.value = []
  }
})

const MAX_SIZE = 50 * 1024 * 1024 // 50 MB
const MAX_COUNT = 20
const CONCURRENCY = 3

const hasValid = computed(() => files.value.some((f) => f.size <= MAX_SIZE))
const validCount = computed(() => files.value.filter((f) => f.size <= MAX_SIZE).length)

function triggerInput() {
  fileInput.value?.click()
}

function isImage(file) {
  return (file.type || '').startsWith('image/')
}

const MEDIA_EXT = /\.(jpe?g|png|gif|webp|bmp|mp4|mov|mkv|webm|avi|m4v)$/i

function isMedia(file) {
  const t = file.type || ''
  if (t.startsWith('image/') || t.startsWith('video/')) return true
  return MEDIA_EXT.test(file.name || '')
}

function wrapFile(file) {
  return {
    id: ++itemSeq,
    file,
    name: file.name,
    size: file.size,
    type: file.type || '',
    status: 'idle',
    preview: URL.createObjectURL(file),
  }
}

function revokePreview(item) {
  if (item?.preview?.startsWith('blob:')) {
    URL.revokeObjectURL(item.preview)
  }
}

function addFiles(list) {
  error.value = ''
  lastUploadedCount.value = 0
  const remaining = MAX_COUNT - files.value.length
  if (remaining <= 0) {
    error.value = `最多上传 ${MAX_COUNT} 个文件`
    return
  }
  const incoming = Array.from(list).filter(isMedia)
  if (!incoming.length) {
    error.value = '没有可上传的图片或视频'
    return
  }
  if (incoming.length > remaining) {
    error.value = `单次最多 ${MAX_COUNT} 个文件，已截取前 ${remaining} 个`
  }
  const items = incoming.slice(0, remaining).map(wrapFile)
  files.value.push(...items)
}

// 递归读取拖拽进来的文件/文件夹；浏览器不支持目录条目时回退到普通文件列表
function readEntries(entries) {
  const walker = []
  const queue = [...entries]
  return new Promise((resolve) => {
    const step = () => {
      if (!queue.length) {
        resolve(walker)
        return
      }
      const entry = queue.shift()
      if (entry.isFile) {
        entry.file(
          (file) => { walker.push(file); step() },
          () => step(),
        )
      } else if (entry.isDirectory) {
        const reader = entry.createReader()
        const readBatch = () => {
          reader.readEntries((batch) => {
            if (batch.length) {
              queue.push(...batch)
              readBatch()
            } else {
              step()
            }
          }, () => step())
        }
        readBatch()
      } else {
        step()
      }
    }
    step()
  })
}

async function collectDropFiles(dt) {
  const entries = []
  if (dt?.items?.length && typeof dt.items[0].webkitGetAsEntry === 'function') {
    for (const item of dt.items) {
      const entry = item.webkitGetAsEntry()
      if (entry) entries.push(entry)
    }
  }
  if (entries.length) return readEntries(entries)
  return Array.from(dt?.files || [])
}

async function onDrop(e) {
  dragging.value = false
  const dropped = await collectDropFiles(e.dataTransfer)
  if (dropped.length) addFiles(dropped)
}

function onSelect(e) {
  if (e.target.files.length) addFiles(e.target.files)
  e.target.value = ''
}

// Electron 桌面端原生文件夹批量导入（通过安全 IPC 逐个读取）
const isElectron = Boolean(typeof window !== 'undefined' && window.electronAPI?.pickMediaFolder)
const pickingFolder = ref(false)

async function pickDesktopFolder() {
  if (!isElectron || pickingFolder.value || uploading.value) return
  pickingFolder.value = true
  error.value = ''
  try {
    const res = await window.electronAPI.pickMediaFolder()
    if (!res || res.canceled) return
    if (!res.files?.length) {
      toast.info('所选文件夹中没有发现可导入的照片或视频')
      return
    }
    const remaining = MAX_COUNT - files.value.length
    if (remaining <= 0) {
      error.value = `最多上传 ${MAX_COUNT} 个文件`
      return
    }
    const slice = res.files.slice(0, remaining)
    const built = []
    for (const meta of slice) {
      try {
        const bytes = await window.electronAPI.readPickedFile(meta.path)
        const file = new File([bytes], meta.name, { type: meta.mimeType })
        built.push(file)
      } catch {
        // skip single unreadable file
      }
    }
    if (built.length) {
      addFiles(built)
      toast.success(`已从文件夹载入 ${built.length} 个回忆文件`)
    }
  } catch (err) {
    toast.error(err?.message || '读取本地文件夹失败')
  } finally {
    pickingFolder.value = false
  }
}

function removeFile(i) {
  const [removed] = files.value.splice(i, 1)
  revokePreview(removed)
}

function clearAll() {
  files.value.forEach(revokePreview)
  files.value = []
  error.value = ''
}

function onBeforeUnload(e) {
  if (!uploading.value) return
  e.preventDefault()
  e.returnValue = ''
}

async function submit() {
  if (!hasValid.value || uploading.value) return
  uploading.value = true
  progress.value = 0
  completedCount.value = 0
  lastUploadedCount.value = 0
  error.value = ''
  window.addEventListener('beforeunload', onBeforeUnload)

  const valid = files.value.filter((f) => f.size <= MAX_SIZE)
  totalToUpload.value = valid.length
  const targetAlbumId = selectedAlbumId.value
  const targetAlbumName = albums.value.find((a) => a.id === targetAlbumId)?.name || ''
  let ok = 0
  let dup = 0
  let fail = 0
  let cursor = 0
  const failedItems = []

  // 3 并发队列上传：显著缩短多图等待时间，并保留单图状态（409 重复自动跳过）
  async function worker() {
    while (cursor < valid.length) {
      const item = valid[cursor++]
      item.status = 'uploading'
      try {
        const uploaded = await mediaStore.uploadMedia(item.file)
        if (targetAlbumId && uploaded?.id) {
          await albumsApi.addMedia(targetAlbumId, uploaded.id).catch(() => {})
        }
        // 本地后台静默离线认人，不阻塞上传流程，照片不上传外网
        if (uploaded?.id && item.file?.type?.startsWith('image/')) {
          scanUploadedFileSilently(uploaded.id, item.file).catch(() => {})
        }
        item.status = 'done'
        ok++
        revokePreview(item)
      } catch (err) {
        if (err?.response?.status === 409) {
          item.status = 'dup'
          dup++
          revokePreview(item)
        } else {
          item.status = 'error'
          fail++
          failedItems.push(item)
        }
      } finally {
        completedCount.value++
        progress.value = Math.round((completedCount.value / valid.length) * 100)
      }
    }
  }

  try {
    const workers = Array.from({ length: Math.min(CONCURRENCY, valid.length) }, () => worker())
    await Promise.all(workers)
  } finally {
    uploading.value = false
    window.removeEventListener('beforeunload', onBeforeUnload)
  }

  if (ok) {
    toast.success(targetAlbumName ? `已上传 ${ok} 个文件并加入「${targetAlbumName}」` : `成功上传 ${ok} 个文件`)
    celebrateMascot('upload')
  }
  if (dup) toast.info(`跳过 ${dup} 个已存在的重复文件`)
  if (fail) {
    toast.error(`${fail} 个文件上传失败，可保留重试`)
    files.value = failedItems
    return
  }
  clearAll()
  lastUploadedCount.value = ok
  lastAlbumId.value = targetAlbumId
  lastAlbumName.value = targetAlbumName
}

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  files.value.forEach(revokePreview)
})
</script>

<style scoped lang="scss">
.upload-page {
  max-width: 720px;
  margin: 0 auto;
  padding: 0 0 $space-8;
}

.upload-head {
  margin-bottom: $space-6;
  padding: $space-1 0 $space-5;
  border-bottom: 1px solid var(--border);
}

.page-title {
  font-size: $text-3xl;
  font-weight: 600;
  margin: $space-2 0 $space-1;
}

.page-sub {
  color: var(--text-secondary);
  font-size: $text-sm;
  margin-top: $space-1;
}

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

.link-btn {
  background: none;
  border: none;
  color: var(--error);
  cursor: pointer;
  font-size: $text-sm;
  padding: 4px 8px;
  border-radius: $radius-sm;

  &:hover {
    background: rgba(var(--error-rgb), 0.08);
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

.preview-remove {
  position: absolute;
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

.upload-progress {
  margin-top: $space-4;
  display: flex;
  flex-direction: column;
  gap: $space-2;
}

.progress-track {
  height: 6px;
  border-radius: $radius-full;
  background: var(--bg-light);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: $radius-full;
  background: linear-gradient(90deg, var(--primary), var(--primary-light));
  transition: width 0.2s $ease-out;
}

.progress-label {
  font-size: $text-xs;
  color: var(--text-muted);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.upload-done {
  margin-top: $space-5;
  padding: $space-4 $space-5;
  border-radius: $radius-md;
  background: var(--bg-card);
  border: 1px solid var(--border);
  box-shadow: $shadow-sm;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-4;
  flex-wrap: wrap;
}

.done-text {
  display: inline-flex;
  align-items: center;
  gap: $space-2;
  font-size: $text-sm;
  color: var(--text-primary);

  strong {
    color: var(--primary-text);
  }
}

.done-icon {
  color: var(--success);
}

.done-actions {
  display: flex;
  gap: $space-2;
}

.upload-error {
  margin-top: $space-4;
  padding: $space-3 $space-4;
  background: rgba(var(--error-rgb), 0.08);
  color: var(--error);
  border-radius: $radius-sm;
  font-size: $text-sm;
  border: 1px solid rgba(var(--error-rgb), 0.2);
}

.upload-actions {
  margin-top: $space-5;
  display: flex;
  justify-content: flex-end;
}

/* 平板 641–1024：预览 4 列 */
@media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-tablet) {
  .preview-grid {
    grid-template-columns: repeat(4, 1fr);
  }
}

/* 手机 ≤640：预览 3 列，上传按钮全宽 */
@media (max-width: $bp-mobile) {
  .upload-page {
    padding: $space-5 $space-4 $space-6;
  }

  .preview-grid {
    grid-template-columns: repeat(3, 1fr);
  }

  .upload-actions {
    justify-content: stretch;
  }

  .upload-actions .btn {
    width: 100%;
  }
}
</style>
