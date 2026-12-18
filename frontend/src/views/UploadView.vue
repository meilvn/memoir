<template>
  <div class="upload-page">
    <header class="upload-head">
      <p class="eyebrow">Upload</p>
      <h1 class="page-title serif">上传回忆</h1>
      <p class="page-sub">支持 JPG、PNG、MP4、MOV 等格式</p>
    </header>

    <UploadDropZone
      ref="dropZoneRef"
      v-model:dragging="dragging"
      :has-files="Boolean(files.length)"
      :is-mobile="isMobile"
      :is-electron="isElectron"
      :uploading="uploading"
      :picking-folder="pickingFolder"
      :picker-waiting="pickerWaiting"
      :picker-notice="pickerNotice"
      :max-count="MAX_COUNT"
      @drop="onDrop"
      @select="onSelect"
      @mobile-select="onMobileSelect"
      @zone-click="onZoneClick"
      @picker-open="onPickerOpen"
      @picker-cancel="onPickerCancel"
      @desktop-folder="pickDesktopFolder"
    />

    <AlbumAssign
      v-if="albums.length && (files.length || !lastUploadedCount)"
      v-model="selectedAlbumId"
      :albums="albums"
      :uploading="uploading"
    />

    <UploadPreviewQueue
      v-if="files.length"
      :files="files"
      :uploading="uploading"
      @add="triggerAddPicker"
      @clear="clearAll"
      @remove="removeFile"
    />

    <!-- 上传进度条 -->
    <div v-if="uploading" class="upload-progress">
      <div class="progress-track">
        <div class="progress-fill" :style="{ width: `${progress}%` }" />
      </div>
      <span class="progress-label">正在排队上传 {{ completedCount }} / {{ totalToUpload }}（{{ progress }}%）</span>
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
    <div v-if="files.length" ref="uploadActionsRef" class="upload-actions">
      <button class="btn btn-primary" :disabled="uploading || !hasValid" @click="submit">
        {{ uploading ? `上传中 ${progress}%` : `开始上传 (${validCount})` }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useMediaStore } from '@/stores/media'
import { albumsApi } from '@/api'
import { useToast } from 'vue-toastification'
import { celebrateMascot } from '@/composables/useMascot'
import AppIcon from '@/components/AppIcon.vue'
import UploadDropZone from './upload/UploadDropZone.vue'
import AlbumAssign from './upload/AlbumAssign.vue'
import UploadPreviewQueue from './upload/UploadPreviewQueue.vue'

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
const dropZoneRef = ref(null)
const uploadActionsRef = ref(null)
let itemSeq = 0
let thumbJobId = 0

onMounted(async () => {
  try {
    albums.value = (await albumsApi.findAll()) || []
  } catch {
    albums.value = []
  }
})

const MAX_IMAGE_SIZE = 500 * 1024 * 1024 // 图片上限 500 MB；视频不限制大小
const MAX_COUNT = 50
const PHOTO_CONCURRENCY = 2
const PREVIEW_MAX_SIDE = 180
// 预览分批策略：前 EAGER 个快速出图（首屏基本被占满），其余按慢节奏补齐，避免手机端一次性解码几十张
const PREVIEW_EAGER_COUNT = 12
const PREVIEW_SLOW_GAP_MS = 60
const MOBILE_PREVIEW_LIMIT = 18 // 手机端最多生成 18 张预览，剩下的保留文件名占位

function isOversized(f) {
  return !isVideoFile(f.file || f) && (f.file || f).size > MAX_IMAGE_SIZE
}

const hasValid = computed(() => files.value.some((f) => !isOversized(f)))
const validCount = computed(() => files.value.filter((f) => !isOversized(f)).length)

// 手机/触屏设备：照片、视频分开入口；电脑端保持原有拖拽 + 单入口
const isMobile = computed(() => Boolean(
  typeof window !== 'undefined' &&
    !window.electronAPI &&
    (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
      window.matchMedia?.('(pointer: coarse)').matches),
))
const pickerWaiting = ref(false)
const pickerNotice = ref('')
let pickerTimer = null
let pickerOpenTimer = null
let pickerOpenedAt = 0
let pickerSession = false
let pickerKind = ''
let lastPickerKind = ''

function endPickerWait() {
  pickerWaiting.value = false
  clearTimeout(pickerOpenTimer)
  clearTimeout(pickerTimer)
  pickerOpenTimer = null
  pickerTimer = null
}

// 点开相册后延迟显示“正在准备文件”提示：避免在系统相册弹出瞬间重排/改动 DOM 干扰 iOS 的文件回传；
// 选完/取消后自动消失，3 分钟兜底防止提示残留。
function onPickerOpen(kind = '') {
  pickerNotice.value = ''
  pickerKind = kind
  if (kind) lastPickerKind = kind
  pickerSession = true
  pickerOpenedAt = Date.now()
  clearTimeout(pickerOpenTimer)
  clearTimeout(pickerTimer)
  pickerOpenTimer = setTimeout(() => {
    pickerWaiting.value = true
    pickerTimer = setTimeout(endPickerWait, 180000)
  }, 300)
}

function showPickerEmptyTip() {
  if (pickerKind === 'video') {
    pickerNotice.value = '没有读到刚选的文件。iPhone 上选视频时，如果视频还在 iCloud、文件过大或系统转码失败，会直接关闭相册且不返回文件；请先在「照片」里打开确认已下载到本机，再单独选一段重试。实在不行可先把视频存到「文件」App，再从选择菜单里选「选取文件」。'
  } else {
    pickerNotice.value = '没有读到刚选的文件。请确认照片已下载到本机后重试，或一次少选几张。'
  }
}

function onPickerCancel() {
  const shouldTip = pickerSession && Date.now() - pickerOpenedAt > 600
  pickerSession = false
  endPickerWait()
  if (shouldTip) showPickerEmptyTip()
}

function onMobileSelect(e) {
  const picked = Array.from(e.target.files || [])
  const elapsed = Date.now() - pickerOpenedAt
  pickerSession = false
  endPickerWait()
  if (!picked.length) {
    if (elapsed > 600) showPickerEmptyTip()
    return
  }
  pickerNotice.value = ''
  onSelect(e)
}

function onZoneClick() {
  if (isMobile.value) return
  triggerInput()
}

// 已选区域里的“添加”：手机端按当前队列/上次选择类型打开照片或视频入口；电脑端仍走合并选择
function triggerAddPicker() {
  if (uploading.value) return
  if (!isMobile.value) {
    dropZoneRef.value?.fileInput?.click()
    return
  }
  const hasPhoto = files.value.some((f) => !f.isVideo)
  const hasVideo = files.value.some((f) => f.isVideo)
  let kind = lastPickerKind
  if (hasVideo && !hasPhoto) kind = 'video'
  else if (hasPhoto && !hasVideo) kind = 'photo'
  else if (!kind) kind = 'photo'
  if (kind === 'video') dropZoneRef.value?.mobileVideoInput?.click()
  else dropZoneRef.value?.mobilePhotoInput?.click()
}

function triggerInput() {
  if (isMobile.value) {
    dropZoneRef.value?.mobilePickersRef?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return
  }
  dropZoneRef.value?.fileInput?.click()
}

function isVideoFile(file) {
  const t = file?.type || ''
  if (t.startsWith('video/')) return true
  return /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(file?.name || '')
}

const MEDIA_EXT = /\.(jpe?g|png|gif|webp|bmp|heic|heif|mp4|mov|mkv|webm|avi|m4v)$/i

function isMedia(file) {
  const t = file.type || ''
  if (t.startsWith('image/') || t.startsWith('video/')) return true
  return MEDIA_EXT.test(file.name || '')
}

/**
 * 在离屏 canvas 里逐张把高像素原图压成 180px 小预览（约 15 KB），并立刻释放原图 ObjectURL，
 * 避免 iPhone Safari 一次性解码 20~50 张 1200 万像素原图撑爆内存卡死。
 */
function makeLightweightPreview(file) {
  return new Promise((resolve) => {
    if (isVideoFile(file)) {
      resolve('')
      return
    }
    const rawUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const w = img.naturalWidth || 1
        const h = img.naturalHeight || 1
        const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(w, h))
        const cw = Math.max(1, Math.round(w * scale))
        const ch = Math.max(1, Math.round(h * scale))
        const canvas = document.createElement('canvas')
        canvas.width = cw
        canvas.height = ch
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, cw, ch)
          const dataUrl = canvas.toDataURL('image/jpeg', 0.65)
          canvas.width = 0
          canvas.height = 0
          resolve(dataUrl)
        } else {
          resolve('')
        }
      } catch {
        resolve('')
      } finally {
        URL.revokeObjectURL(rawUrl)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(rawUrl)
      resolve('')
    }
    img.src = rawUrl
  })
}

/**
 * 电脑端：本地读取视频元数据，seek 到开头附近抓一帧缩成小封面；
 * 手机端不做本地抓帧（iOS 解码不稳、易卡主线程），直接回退占位。
 * 带 2.5s 超时，任何失败都返回空串，不阻塞上传列表。
 */
function makeVideoFramePreview(file) {
  return new Promise((resolve) => {
    if (isMobile.value) {
      resolve('')
      return
    }
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true
    let settled = false

    const done = (data) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      URL.revokeObjectURL(url)
      resolve(data)
    }
    const timer = setTimeout(() => done(''), 2500)

    video.onerror = () => done('')
    video.onloadedmetadata = () => {
      try {
        video.currentTime = Math.min(0.3, (video.duration || 1) * 0.1)
      } catch {
        done('')
      }
    }
    video.onseeked = () => {
      try {
        const w = video.videoWidth
        const h = video.videoHeight
        if (!w || !h) return done('')
        const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(w, h))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(w * scale))
        canvas.height = Math.max(1, Math.round(h * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) return done('')
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        done(canvas.toDataURL('image/jpeg', 0.65))
      } catch {
        done('')
      }
    }
    video.src = url
  })
}

async function fillPreviewsSequentially(newItems, jobId) {
  // 不做"超过 N 个就整批跳过"的一刀切：先快出前 EAGER 个，剩下的慢慢补。
  // 这样电脑端批量也有缩略图，手机端也不会一次性解码几十张把主线程压死。
  const cap = isMobile.value ? MOBILE_PREVIEW_LIMIT : newItems.length
  const queue = newItems.slice(0, cap)
  for (let i = 0; i < queue.length; i++) {
    if (jobId !== thumbJobId || uploading.value) break
    const item = queue[i]
    if (!files.value.some((f) => f.id === item.id)) continue
    if (item.preview) continue
    const thumb = item.isVideo
      ? await makeVideoFramePreview(item.file)
      : await makeLightweightPreview(item.file)
    if (jobId !== thumbJobId) break
    if (thumb) {
      // 经响应式条目写入，避免直接改闭包里的原始对象导致视图不刷新
      const target = files.value.find((f) => f.id === item.id)
      if (target) target.preview = thumb
    }
    // 前 EAGER 个之间只让出一帧尽快出图；之后放慢节奏，保证页面始终可滚动可点击
    await new Promise((r) => setTimeout(r, i < PREVIEW_EAGER_COUNT ? 16 : PREVIEW_SLOW_GAP_MS))
  }
}

function wrapFile(file) {
  return {
    id: ++itemSeq,
    file,
    name: file.name,
    size: file.size,
    type: file.type || '',
    isVideo: isVideoFile(file),
    status: 'idle',
    errorMsg: '',
    preview: '',
  }
}

function revokePreview(item) {
  if (item?.preview?.startsWith('blob:')) {
    URL.revokeObjectURL(item.preview)
  }
  if (item) item.preview = ''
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
  const myJob = ++thumbJobId
  void fillPreviewsSequentially(items, myJob)
  nextTick(() => {
    uploadActionsRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  })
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
  // iOS Safari 必须先拷贝 FileList 再清空 input.value，否则会当场清空已选文件
  const picked = Array.from(e.target.files || [])
  e.target.value = ''
  if (picked.length) addFiles(picked)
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

function formatUploadError(err) {
  const status = err?.response?.status
  if (status === 413) return '文件过大'
  if (status === 429) return '服务器繁忙'
  if (status === 401) return '登录已过期'
  const msg = err?.message || ''
  if (/timeout|network/i.test(msg)) return '网络超时'
  return msg.slice(0, 14) || '上传失败'
}

const UPLOAD_MAX_RETRY = 2

async function uploadOneWithRetry(file) {
  let lastErr = null
  for (let attempt = 0; attempt <= UPLOAD_MAX_RETRY; attempt++) {
    try {
      return await mediaStore.uploadMedia(file)
    } catch (err) {
      lastErr = err
      const status = err?.response?.status
      // 4xx（除 429 限流）为确定性错误，不重试；网络抖动 / 5xx / 429 退避重试
      if (status && status >= 400 && status < 500 && status !== 429) throw err
      if (attempt === UPLOAD_MAX_RETRY) throw err
      // 退避：800ms、1600ms
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)))
    }
  }
  throw lastErr
}

async function submit() {
  if (!hasValid.value || uploading.value) return
  uploading.value = true
  thumbJobId++
  progress.value = 0
  completedCount.value = 0
  lastUploadedCount.value = 0
  error.value = ''
  window.addEventListener('beforeunload', onBeforeUnload)

  const valid = files.value.filter((f) => !isOversized(f))
  totalToUpload.value = valid.length
  const targetAlbumId = selectedAlbumId.value
  const targetAlbumName = albums.value.find((a) => a.id === targetAlbumId)?.name || ''
  let ok = 0
  let dup = 0
  let fail = 0
  const failedItems = []

  // 照片 2 并发稳步上传，视频 1 并发串行上传：避免占满手机 Safari 连接数与内存
  const photoQueue = valid.filter((f) => !isVideoFile(f))
  const videoQueue = valid.filter((f) => isVideoFile(f))

  async function processItem(item) {
    item.status = 'uploading'
    item.errorMsg = ''
    try {
      const uploaded = await uploadOneWithRetry(item.file)
      if (targetAlbumId && uploaded?.id) {
        await albumsApi.addMedia(targetAlbumId, uploaded.id).catch(() => {})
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
        item.errorMsg = formatUploadError(err)
        fail++
        failedItems.push(item)
      }
    } finally {
      completedCount.value++
      progress.value = Math.round((completedCount.value / valid.length) * 100)
    }
  }

  async function runQueue(queue, concurrency) {
    let idx = 0
    async function worker() {
      while (idx < queue.length) {
        const item = queue[idx++]
        await processItem(item)
      }
    }
    if (!queue.length) return
    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()))
  }

  try {
    await runQueue(photoQueue, PHOTO_CONCURRENCY)
    await runQueue(videoQueue, 1)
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
    toast.error(`${fail} 个文件上传失败，可直接点「开始上传」重试失败项`)
    files.value = failedItems
    return
  }
  clearAll()
  lastUploadedCount.value = ok
  lastAlbumId.value = targetAlbumId
  lastAlbumName.value = targetAlbumName
}

onBeforeUnmount(() => {
  clearTimeout(pickerOpenTimer)
  clearTimeout(pickerTimer)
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

/* 手机 ≤640：上传按钮全宽 */
@media (max-width: $bp-mobile) {
  .upload-page {
    padding: $space-5 $space-4 $space-6;
  }

  .upload-actions {
    justify-content: stretch;
    scroll-margin-bottom: 112px;
  }

  .upload-actions .btn {
    width: 100%;
  }
}
</style>
