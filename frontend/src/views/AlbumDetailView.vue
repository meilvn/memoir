<template>
  <div
    ref="pageRef"
    class="album-detail-page"
    @dragenter.prevent="onPageDragEnter"
    @dragover.prevent="onPageDragOver"
    @dragleave.prevent="onPageDragLeave"
    @drop.prevent="onPageDrop"
  >
    <div v-if="album" class="print-masthead print-only" aria-hidden="true">
      <span class="print-masthead-brand">FAMILY KEEPSAKE · 家庭纪念册</span>
      <span v-if="dateRangeText">{{ dateRangeText }}</span>
    </div>

    <!-- 全屏拖拽上传并自动归入当前相册 -->
    <teleport to="body">
      <transition name="lb">
        <div
          v-if="pageDragging && album"
          class="drop-overlay"
          @dragover.prevent
          @dragleave.prevent="onPageDragLeave"
          @drop.prevent="onPageDrop"
        >
          <div class="drop-overlay-card">
            <span class="drop-overlay-icon"><AppIcon name="upload" :size="28" /></span>
            <p class="drop-overlay-title serif">松开即可上传到「{{ album.name }}」</p>
            <p class="drop-overlay-sub">照片与视频上传后将自动归入此相册</p>
          </div>
        </div>
      </transition>
    </teleport>
    <header class="album-header" v-if="album">
      <div class="album-header-main">
        <p class="eyebrow">Album</p>
        <div class="album-title-row">
          <h1 class="album-title serif">{{ album.name }}</h1>
          <span class="album-tag no-print" :class="album.isPublic ? 'is-public' : 'is-private'">
            {{ album.isPublic ? '公开相册' : '私密相册' }}
          </span>
        </div>
        <p v-if="album.description" class="album-desc">{{ album.description }}</p>
        <p class="album-count">
          {{ mediaCountText }}
          <span v-if="dateRangeText" class="print-only-inline"> · {{ dateRangeText }}</span>
        </p>
      </div>
      <div class="album-header-actions no-print">
        <router-link
          v-if="albumMedia.length"
          :to="{ path: '/slideshow', query: { source: 'album', albumId: album.id } }"
          class="btn btn-secondary"
        >
          <AppIcon name="tv" :size="14" />电视放映
        </router-link>
        <button
          v-if="albumMedia.length"
          type="button"
          class="btn btn-secondary"
          :disabled="printing"
          @click="handlePrintAlbum"
        >
          <AppIcon name="printer" :size="14" />{{ printing ? '准备排印…' : '打印纪念册' }}
        </button>
        <button
          v-if="albumMedia.length"
          class="btn btn-secondary"
          :disabled="exporting"
          @click="exportAlbumZip"
        >
          <AppIcon name="download" :size="14" />{{ exporting ? '打包中…' : '导出 ZIP' }}
        </button>
        <button class="btn btn-secondary" @click="editAlbum()">
          <AppIcon name="edit" :size="14" />编辑
        </button>
        <button class="btn btn-primary" :disabled="adding" @click="openAdd">
          <AppIcon name="plus" :size="14" />添加照片/视频
        </button>
      </div>
    </header>

    <!-- 添加照片弹窗 -->
    <transition name="lb">
      <div v-if="showAdd" class="modal-overlay">
        <div class="modal-card card">
          <h3 class="modal-title">添加到「{{ album?.name }}」</h3>
          <div v-if="adding" class="loading-grid">
            <div v-for="n in 6" :key="n" class="skeleton skeleton-media" />
          </div>
          <div v-else-if="candidates.length" class="add-grid">
            <div
              v-for="m in candidates"
              :key="m.id"
              class="add-item"
              :class="{ selected: selected.has(m.id) }"
              @click="toggleSelect(m.id)"
            >
              <img :src="candidateThumb(m)" :alt="m.filename" loading="lazy" />
              <span v-if="m.mediaType === 'VIDEO'" class="add-video-badge">
                <AppIcon name="play" :size="11" />
              </span>
              <div v-if="selected.has(m.id)" class="add-check">
                <AppIcon name="check" :size="16" />
              </div>
            </div>
          </div>
          <div v-else class="empty-state">
            <p>所有照片和视频都已添加到此相册</p>
          </div>
          <div class="modal-actions">
            <button class="btn btn-secondary" :disabled="savingAdd" @click="closeAdd">关闭</button>
            <button class="btn btn-primary" :disabled="!selected.size || savingAdd" @click="addSelected">
              {{ savingAdd ? '添加中…' : `添加 ${selected.size} 项` }}
            </button>
          </div>
        </div>
      </div>
    </transition>

    <!-- 相册媒体 -->
    <div v-if="loading" class="masonry-gallery">
      <div v-for="n in 8" :key="n" class="skeleton skeleton-media" />
    </div>

    <div v-else-if="albumMedia.length" class="masonry-gallery">
      <div v-for="(media, i) in albumMedia" :key="media.id" class="media-card" v-focusable @click="openLightbox(i)">
        <div class="media-frame">
          <img
            :src="albumThumb(media)"
            :alt="media.filename"
            :loading="printReady ? 'eager' : 'lazy'"
          />
        </div>
        <div class="card-overlay no-print">
          <span class="type-badge">
            <AppIcon :name="media.mediaType === 'VIDEO' ? 'film' : 'image'" :size="13" />
            {{ media.mediaType === 'VIDEO' ? '视频' : '照片' }}
          </span>
          <button class="btn btn-ghost" title="移除" @click.stop="removeMedia(media)">
            <AppIcon name="close" :size="13" />
          </button>
        </div>
        <div class="print-caption print-only-flex">
          <span class="print-caption-meta">
            <span>{{ formatMediaDate(media.takenAt || media.createdAt) || '家庭留影' }}</span>
            <span v-if="media.location?.city">· {{ media.location.city }}</span>
          </span>
          <span class="print-caption-tags">
            <span v-if="media.mediaType === 'VIDEO'" class="print-pill">视频</span>
            <span v-if="media.isFavorite" class="print-pill print-pill-fav">珍藏</span>
          </span>
        </div>
      </div>
    </div>

    <div v-else class="empty-state">
      <div class="empty-icon"><AppIcon name="image" :size="28" /></div>
      <p>相册还是空的，添加一些回忆吧！</p>
    </div>

    <footer v-if="album && albumMedia.length" class="print-colophon print-only serif">
      <span>《{{ album.name }}》 · 家庭回忆录 · 印制于 {{ printedAt }}</span>
    </footer>

    <Lightbox
      v-model="lightboxOpen"
      v-model:index="lightboxIndex"
      :items="albumMedia"
      @close="lightboxOpen = false"
    />

    <!-- 编辑相册弹窗（含名称、描述、是否公开） -->
    <AlbumFormModal v-model="showEdit" :album="album" :saving="savingEdit" @save="handleSaveEdit" />

    <ConfirmDialog
      v-model="removeOpen"
      title="移除照片"
      message="确定从相册中移除此照片吗？"
      confirm-text="移除"
      @confirm="executeRemove"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useMediaStore, PLACEHOLDER, VIDEO_PLACEHOLDER } from '@/stores/media'
import { albumsApi, mediaApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import AlbumFormModal from '@/components/AlbumFormModal.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import Lightbox from '@/components/Lightbox.vue'
import { useBreadcrumb } from '@/composables/useBreadcrumb'
import { celebrateMascot } from '@/composables/useMascot'
import { usePrintBook, pickPrintThumb, formatPrintDate } from '@/composables/usePrintBook'

const route = useRoute()
const router = useRouter()
const mediaStore = useMediaStore()
const toast = useToast()
const { setCrumbTitle } = useBreadcrumb()
const { printing, printReady, printPage } = usePrintBook()

const pageRef = ref(null)
const printedAt = computed(() => formatPrintDate())
const album = ref(null)
const albumMedia = ref([])
const loading = ref(false)
const lightboxOpen = ref(false)
const lightboxIndex = ref(0)
const pageDragging = ref(false)
const exporting = ref(false)
let dragDepth = 0
const showAdd = ref(false)
const adding = ref(false)
const savingAdd = ref(false)
const candidates = ref([])
// 照片 / 视频分开统计，避免相册里明明有视频却写着“N 张照片”
const photoCount = computed(() => albumMedia.value.filter((m) => m.mediaType !== 'VIDEO').length)
const videoCount = computed(() => albumMedia.value.filter((m) => m.mediaType === 'VIDEO').length)
const mediaCountText = computed(() => {
  const total = albumMedia.value.length
  if (!total) return '还没有照片或视频'
  if (!videoCount.value) return `共 ${total} 张照片`
  if (!photoCount.value) return `共 ${total} 段视频`
  return `共 ${total} 项（${photoCount.value} 张照片 · ${videoCount.value} 段视频）`
})

// 统一取图：只认缩略图，视频绝不回退到原始 mp4（否则 <img> 会拿视频地址报错）
function thumbOf(m, size) {
  const isVideo = m?.mediaType === 'VIDEO'
  const sized = m?.thumbnails?.[size]
  if (sized) {
    const url = mediaStore.getMediaUrl(sized)
    if (url) return url
  }
  if (m?.thumbnailPath) {
    const url = mediaStore.getMediaUrl(m.thumbnailPath)
    if (url) return url
  }
  return isVideo ? VIDEO_PLACEHOLDER : PLACEHOLDER
}

function candidateThumb(m) {
  return thumbOf(m, 's400')
}

function albumThumb(media) {
  if (printReady.value) {
    const printUrl = mediaStore.getMediaUrl(pickPrintThumb(media))
    if (printUrl) return printUrl
  }
  return thumbOf(media, 's800')
}
const selected = ref(new Set())
const showEdit = ref(false)
const savingEdit = ref(false)
const removeOpen = ref(false)
const removeTarget = ref(null)
const removing = ref(false)

onMounted(async () => {
  loading.value = true
  try {
    album.value = await albumsApi.findOne(route.params.id)
    setCrumbTitle(album.value?.name || '')
    await loadAlbumMedia()
  } catch {
    toast.error('加载相册失败')
  } finally {
    loading.value = false
  }
})

async function loadAlbumMedia() {
  try {
    const data = await mediaApi.findAll({ albumId: route.params.id, limit: 500 })
    albumMedia.value = data.items || []
    mediaStore.items = albumMedia.value
    await mediaStore.prefetchUrls(albumMedia.value, ['thumbnailPath', 'originalPath'])
  } catch {
    toast.error('加载照片失败')
  }
}

function editAlbum() {
  showEdit.value = true
}

async function handleSaveEdit(payload) {
  savingEdit.value = true
  try {
    const updated = await albumsApi.update(album.value.id, payload)
    Object.assign(album.value, updated)
    setCrumbTitle(album.value?.name || '')
    showEdit.value = false
    toast.success('已更新')
  } catch {
    toast.error('更新失败')
  } finally {
    savingEdit.value = false
  }
}

function removeMedia(m) {
  removeTarget.value = m
  removeOpen.value = true
}

async function executeRemove() {
  const target = removeTarget.value
  if (!target) return
  removing.value = true
  try {
    await albumsApi.removeMedia(album.value.id, target.id)
    albumMedia.value = albumMedia.value.filter((x) => x.id !== target.id)
    toast.success('已移除')
  } catch {
    toast.error('移除失败')
  } finally {
    removeTarget.value = null
    removing.value = false
  }
}

function formatMediaDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}.${m}.${day}`
}

const dateRangeText = computed(() => {
  const times = albumMedia.value
    .map((m) => new Date(m.takenAt || m.createdAt))
    .filter((d) => !Number.isNaN(d.getTime()))
    .sort((a, b) => a - b)
  if (!times.length) return ''
  const first = times[0]
  const last = times[times.length - 1]
  const fmt = (d) => `${d.getFullYear()}年${d.getMonth() + 1}月`
  const a = fmt(first)
  const b = fmt(last)
  return a === b ? a : `${a} — ${b}`
})

async function handlePrintAlbum() {
  if (!album.value || !albumMedia.value.length) return
  const paths = albumMedia.value.map((m) => pickPrintThumb(m)).filter(Boolean)
  try {
    await printPage({
      title: `${album.value.name} - 家庭纪念册`,
      paths,
      rootEl: pageRef.value,
    })
  } catch {
    toast.error('准备打印纪念册失败，请稍后重试')
  }
}

async function exportAlbumZip() {
  if (!album.value || exporting.value) return
  exporting.value = true
  toast.info(`正在打包相册「${album.value.name}」为 ZIP…`)
  try {
    const safe = (album.value.name || 'album').replace(/[<>:"/\\|?*]/g, '_')
    await mediaApi.exportZip({ albumId: album.value.id }, `${safe}.zip`)
    toast.success('相册 ZIP 已开始下载')
  } catch {
    toast.error('导出失败，请稍后重试')
  } finally {
    exporting.value = false
  }
}

function openLightbox(i) {
  mediaStore.items = albumMedia.value
  lightboxIndex.value = i
  lightboxOpen.value = true
}

const MEDIA_FILE_EXT = /\.(jpe?g|png|gif|webp|bmp|mp4|mov|mkv|webm|avi|m4v)$/i
function isMediaFile(file) {
  const t = file?.type || ''
  if (t.startsWith('image/') || t.startsWith('video/')) return true
  return MEDIA_FILE_EXT.test(file?.name || '')
}
function hasFileTransfer(e) {
  return Array.from(e.dataTransfer?.types || []).includes('Files')
}
function onPageDragEnter(e) {
  if (!album.value || !hasFileTransfer(e)) return
  dragDepth++
  pageDragging.value = true
}
function onPageDragOver(e) {
  if (!album.value || !hasFileTransfer(e)) return
  pageDragging.value = true
}
function onPageDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) pageDragging.value = false
}
async function onPageDrop(e) {
  dragDepth = 0
  pageDragging.value = false
  if (!album.value) return
  const files = Array.from(e.dataTransfer?.files || []).filter(isMediaFile)
  if (!files.length) return
  let ok = 0
  let dup = 0
  let fail = 0
  let cursor = 0
  toast.info(`正在上传 ${files.length} 个文件到「${album.value.name}」…`)
  async function worker() {
    while (cursor < files.length) {
      const file = files[cursor++]
      try {
        const uploaded = await mediaStore.uploadMedia(file)
        if (uploaded?.id) await albumsApi.addMedia(album.value.id, uploaded.id)
        ok++
      } catch (err) {
        const existingId = err?.response?.data?.existingId
        if (err?.response?.status === 409 && existingId) {
          // 若照片已在库中，直接帮用户归入当前相册
          await albumsApi.addMedia(album.value.id, existingId).catch(() => {})
          dup++
        } else {
          fail++
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, files.length) }, () => worker()))
  if (ok) {
    toast.success(`已上传 ${ok} 个回忆并加入「${album.value.name}」`)
    celebrateMascot('upload')
  }
  if (dup) toast.info(`${dup} 个已存在的照片已直接关联到本相册`)
  if (ok || dup) await loadAlbumMedia()
  if (fail) toast.error(`${fail} 个文件上传失败`)
}

function closeAdd() {
  showAdd.value = false
  selected.value = new Set()
}

async function openAdd() {
  if (!album.value) return
  showAdd.value = true
  adding.value = true
  selected.value = new Set()
  try {
    // 多对多归属：只需排除已在本相册中的照片，同一张照片可同时加入多个相册
    const data = await mediaApi.findAll({ page: 1, limit: 500 })
    const taken = new Set(albumMedia.value.map((m) => m.id))
    candidates.value = (data.items || []).filter((m) => !taken.has(m.id))
  } catch {
    toast.error('加载候选照片失败')
  } finally {
    adding.value = false
  }
}

function toggleSelect(id) {
  const set = selected.value
  if (set.has(id)) set.delete(id)
  else set.add(id)
  // Set 的增删不会触发 Vue 响应式更新，需重新赋值
  selected.value = new Set(set)
}

async function addSelected() {
  if (!selected.value.size || savingAdd.value) return
  savingAdd.value = true
  try {
    const ids = Array.from(selected.value)
    // 后端 addMedia 返回的是 album 对象，不能直接塞进媒体列表
    const results = await Promise.allSettled(
      ids.map((id) => albumsApi.addMedia(album.value.id, id)),
    )
    const failed = results.filter((r) => r.status === 'rejected').length
    const ok = ids.length - failed

    // 重新拉取相册媒体，保证列表、数量、封面都是最新状态
    await loadAlbumMedia()

    if (failed === 0) {
      toast.success(`已添加 ${ok} 项`)
    } else {
      toast.warning(`成功 ${ok} 项，失败 ${failed} 项`)
    }
    closeAdd()
  } catch {
    toast.error('添加失败')
  } finally {
    savingAdd.value = false
  }
}
</script>

<style scoped lang="scss">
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

.album-detail-page {
  max-width: 1100px;
  margin: 0 auto;
  padding: 0 0 $space-8;
}

.album-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: $space-5;
  margin-bottom: $space-6;
  padding: $space-1 0 $space-5;
  border-bottom: 1px solid var(--border);
}

.album-header-main {
  min-width: 0;
  flex: 1;
}

.album-title-row {
  display: flex;
  align-items: center;
  gap: $space-3;
  margin-top: $space-1;
  flex-wrap: wrap;
}

.album-title {
  font-size: $text-3xl;
  font-weight: 600;
  line-height: 1.2;
}

.album-tag {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: $radius-full;
  font-size: $text-xs;
  font-weight: 500;
  letter-spacing: 0.02em;
  white-space: nowrap;

  &.is-public {
    background: rgba(var(--primary-rgb), 0.1);
    color: var(--primary);
    border: 1px solid rgba(var(--primary-rgb), 0.2);
  }

  &.is-private {
    background: var(--bg-light);
    color: var(--text-muted);
    border: 1px solid var(--border);
  }
}

.album-desc {
  color: var(--text-secondary);
  margin-top: $space-2;
  font-size: $text-sm;
  line-height: 1.5;
}

.album-count {
  margin-top: $space-3;
  font-size: $text-sm;
  color: var(--text-muted);
}

.album-header-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: $space-2;
  flex-shrink: 0;

  .btn {
    min-height: 38px;
    padding: 8px 14px;
    line-height: 1.2;
    white-space: nowrap;
  }
}

@media (max-width: 640px) {
  .album-header {
    flex-direction: column;
    align-items: stretch;
    gap: $space-4;
  }

  .album-header-actions {
    justify-content: flex-end;
  }
}

.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(22, 20, 18, 0.6);
  backdrop-filter: blur(4px);
  padding: $space-5;
}

.modal-card {
  max-width: 600px;
  width: 100%;
  max-height: 80vh;
  overflow-y: auto;
  padding: $space-6;
}

.modal-title {
  font-size: $text-lg;
  font-weight: 600;
  margin-bottom: $space-4;
}

.add-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: $space-2;
  max-height: 50vh;
  overflow-y: auto;
  padding: 4px;
}

/* 候选格右上角的视频角标：不放大图也能看出这是视频 */
.add-video-badge {
  position: absolute;
  right: 4px;
  top: 4px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  pointer-events: none;
}
.add-item {
  position: relative;
  aspect-ratio: 1;
  border-radius: $radius-sm;
  overflow: hidden;
  cursor: pointer;
  border: 2px solid transparent;
  transition: $transition;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  &.selected {
    border-color: var(--primary);
  }

  &:hover {
    border-color: var(--border-strong);
  }
}

.add-check {
  position: absolute;
  inset: 0;
  background: rgba(var(--primary-rgb), 0.6);
  display: grid;
  place-items: center;
  color: #fff;
}

.modal-actions {
  display: flex;
  gap: $space-3;
  justify-content: flex-end;
  margin-top: $space-5;
}

.masonry-gallery {
  columns: 3;
  column-gap: $space-4;

  @media (max-width: 768px) {
    columns: 2;
  }
}

.media-card {
  break-inside: avoid;
  margin-bottom: $space-4;
  border-radius: $radius-md;
  overflow: hidden;
  cursor: pointer;
  position: relative;
  background: var(--bg-light);
  border: 1px solid var(--border);
  transition: $transition;

  &:hover {
    transform: translateY(-3px);
    box-shadow: $shadow-lg;

    img {
      transform: scale(1.03);
    }

    .card-overlay {
      opacity: 1;
    }
  }

  img {
    width: 100%;
    display: block;
    transition: transform 0.6s $ease-out;
  }
}

.card-overlay {
  position: absolute;
  inset: auto 0 0 0;
  padding: $space-5 $space-3 $space-2;
  background: linear-gradient(transparent, rgba(28, 25, 22, 0.62));
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: #fff;
  opacity: 0;
  transition: opacity 0.3s ease;
}

.type-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(4px);
  border-radius: $radius-full;
  font-size: $text-xs;
}

@media print {
  .album-detail-page {
    max-width: none;
    padding: 0;
  }

  .album-header {
    display: block;
    margin-bottom: 18px;
    padding: 0 0 12px;
    border-bottom: 1px solid #DDD5CA;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .album-title {
    font-size: 26px;
    color: #1C1916;
  }

  .album-desc {
    margin-top: 6px;
    font-size: 12.5px;
    line-height: 1.65;
    color: #4A453F;
  }

  .album-count {
    margin-top: 6px;
    font-size: 11.5px;
    color: #6A635B;
  }

  .masonry-gallery {
    display: grid !important;
    columns: auto !important;
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    gap: 14px !important;
  }

  .media-card {
    margin-bottom: 0 !important;
    break-inside: avoid !important;
    page-break-inside: avoid !important;
    border: 1px solid #DDD5CA !important;
    border-radius: 6px !important;
    padding: 8px 8px 9px !important;
    background: #FFFFFF !important;
    cursor: default;

    &:hover {
      transform: none;
      box-shadow: none;

      img {
        transform: none;
      }
    }
  }

  .media-frame {
    aspect-ratio: 4 / 3;
    background: #FAF8F4;
    border-radius: 4px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;

    img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
  }

  .print-caption {
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-top: 8px;
    padding: 0 2px;
    font-size: 11px;
    color: #4A453F;
    line-height: 1.4;
  }

  .print-caption-meta {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .print-caption-tags {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .print-pill {
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10px;
    border: 1px solid #DDD5CA;
    background: #FAF8F4;
    color: #6A635B;
  }

  .print-pill-fav {
    border-color: rgba(184, 90, 54, 0.35);
    background: rgba(184, 90, 54, 0.08);
    color: #964526;
  }
}
</style>
