<template>
  <div
    class="album-detail-page"
    @dragenter.prevent="onPageDragEnter"
    @dragover.prevent="onPageDragOver"
    @dragleave.prevent="onPageDragLeave"
    @drop.prevent="onPageDrop"
  >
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
          <span class="album-tag" :class="album.isPublic ? 'is-public' : 'is-private'">
            {{ album.isPublic ? '公开相册' : '私密相册' }}
          </span>
        </div>
        <p v-if="album.description" class="album-desc">{{ album.description }}</p>
        <p class="album-count">共 {{ albumMedia.length }} 张照片</p>
      </div>
      <div class="album-header-actions">
        <router-link
          v-if="albumMedia.length"
          :to="{ path: '/slideshow', query: { source: 'album', albumId: album.id } }"
          class="btn btn-secondary"
        >
          <AppIcon name="tv" :size="14" />电视放映
        </router-link>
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
          <AppIcon name="plus" :size="14" />添加照片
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
              <img :src="mediaStore.getMediaUrl(m.thumbnailPath)" :alt="m.filename" loading="lazy" />
              <div v-if="selected.has(m.id)" class="add-check">
                <AppIcon name="check" :size="16" />
              </div>
            </div>
          </div>
          <div v-else class="empty-state">
            <p>所有照片都已添加到此相册</p>
          </div>
          <div class="modal-actions">
            <button class="btn btn-secondary" :disabled="savingAdd" @click="closeAdd">关闭</button>
            <button class="btn btn-primary" :disabled="!selected.size || savingAdd" @click="addSelected">
              {{ savingAdd ? '添加中…' : `添加 ${selected.size} 张` }}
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
        <img :src="mediaStore.getMediaUrl(media.thumbnailPath)" :alt="media.filename" loading="lazy" />
        <div class="card-overlay">
          <span class="type-badge">
            <AppIcon :name="media.mediaType === 'VIDEO' ? 'film' : 'image'" :size="13" />
            {{ media.mediaType === 'VIDEO' ? '视频' : '照片' }}
          </span>
          <button class="btn btn-ghost" title="移除" @click.stop="removeMedia(media)">
            <AppIcon name="close" :size="13" />
          </button>
        </div>
      </div>
    </div>

    <div v-else class="empty-state">
      <div class="empty-icon"><AppIcon name="image" :size="28" /></div>
      <p>相册还是空的，添加一些回忆吧！</p>
    </div>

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
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useMediaStore } from '@/stores/media'
import { albumsApi, mediaApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import AlbumFormModal from '@/components/AlbumFormModal.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import Lightbox from '@/components/Lightbox.vue'
import { useBreadcrumb } from '@/composables/useBreadcrumb'
import { celebrateMascot } from '@/composables/useMascot'

const route = useRoute()
const router = useRouter()
const mediaStore = useMediaStore()
const toast = useToast()
const { setCrumbTitle } = useBreadcrumb()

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
      toast.success(`已添加 ${ok} 张`)
    } else {
      toast.warning(`成功 ${ok} 张，失败 ${failed} 张`)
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
  gap: $space-3;
  flex-shrink: 0;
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
</style>
