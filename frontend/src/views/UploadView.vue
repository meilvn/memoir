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
      @click="onZoneClick"
    >
      <input
        v-if="!isMobile"
        ref="fileInput"
        type="file"
        multiple
        accept="image/*,video/*"
        class="sr-only"
        @change="onSelect"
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
              @click="onPickerOpen('photo')"
              @change="onMobileSelect"
              @cancel="onPickerCancel"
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
              @click="onPickerOpen('video')"
              @change="onMobileSelect"
              @cancel="onPickerCancel"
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
        <p class="drop-hint">最多 {{ MAX_COUNT }} 个文件，图片单张不超过 500 MB，视频不限大小</p>
      </div>

      <div v-else class="drop-content">
        <span class="drop-icon"><AppIcon name="upload" :size="28" /></span>
        <p class="drop-text">拖拽文件或文件夹到这里，或点击选择</p>
        <p class="drop-hint">最多 {{ MAX_COUNT }} 个文件，图片单张不超过 500 MB，视频不限大小</p>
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
        <div class="preview-head-actions">
          <button type="button" class="link-btn add-more-btn" :disabled="uploading" @click="triggerAddPicker">添加</button>
          <button type="button" class="link-btn" :disabled="uploading" @click="clearAll">清空</button>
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
          <button v-if="!uploading" class="preview-remove" @click.stop="removeFile(i)" title="移除">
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
const mobilePickersRef = ref(null)
const mobilePhotoInput = ref(null)
const mobileVideoInput = ref(null)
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
    fileInput.value?.click()
    return
  }
  const hasPhoto = files.value.some((f) => !f.isVideo)
  const hasVideo = files.value.some((f) => f.isVideo)
  let kind = lastPickerKind
  if (hasVideo && !hasPhoto) kind = 'video'
  else if (hasPhoto && !hasVideo) kind = 'photo'
  else if (!kind) kind = 'photo'
  if (kind === 'video') mobileVideoInput.value?.click()
  else mobilePhotoInput.value?.click()
}

function triggerInput() {
  if (isMobile.value) {
    mobilePickersRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return
  }
  fileInput.value?.click()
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
    scroll-margin-bottom: 112px;
  }

  .upload-actions .btn {
    width: 100%;
  }
}
</style>
