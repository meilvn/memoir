<template>
  <div
    class="gallery-page"
    @dragenter.prevent="onPageDragEnter"
    @dragover.prevent="onPageDragOver"
    @dragleave.prevent="onPageDragLeave"
    @drop.prevent="onPageDrop"
  >
    <!-- 全屏拖拽上传蒙层 -->
    <GalleryDropOverlay
      :visible="pageDragging"
      @dragleave="onPageDragLeave"
      @drop="onPageDrop"
    />
    <GalleryToolbar
      v-model:keyword="keyword"
      v-model:filter-type="filterType"
      v-model:sort-by="sortBy"
      v-model:filter-fav="filterFav"
      v-model:view-mode="viewMode"
      v-model:batch-mode="batchMode"
      v-model:show-date-filter="showDateFilter"
      v-model:date-range="dateRange"
      @search-input="onKeywordInput"
      @clear-keyword="clearKeyword"
      @toggle-batch="toggleBatchMode"
      @upload="handleUpload"
      @date-change="onFilterChange"
      @clear-date="clearDateFilter"
    />

    <!-- 标签云 -->
    <TagCloud
      v-model:expanded="tagsExpanded"
      :tags="tags"
      :active-tag="activeTag"
      @toggle-tag="toggleTag"
    />

    <!-- 批量操作栏 -->
    <GalleryBatchBar
      :count="selectedIds.size"
      :total="sortedItems.length"
      :all-selected="allSelected"
      @toggle-select-all="toggleSelectAll"
      @favorite="batchFavorite"
      @add-to-album="openAlbumPicker"
      @edit-metadata="openBatchMetadata"
      @download="batchDownload"
      @delete="batchDelete"
      @cancel="clearSelection"
    />

    <!-- 常驻状态栏：文字随筛选变化、高度恒定，列表不会被顶动 -->
    <div class="result-bar" :class="{ 'is-filtered': hasActiveFilters }">
      <span class="result-text">
        <template v-if="hasActiveFilters">
          找到 <strong>{{ total }}</strong> 条 · {{ filterSummary }}
        </template>
        <template v-else>共 <strong>{{ total }}</strong> 条回忆</template>
      </span>
      <button v-if="hasActiveFilters" class="result-clear" @click="resetFilters">清除筛选</button>
    </div>

    <div v-if="loading" class="loading-grid">
      <SkeletonCard v-for="n in 12" :key="n" variant="media" showText />
    </div>

    <!-- 网格 / 瀑布流视图 -->
    <GalleryGrid
      v-else
      :items="sortedItems"
      :view-mode="viewMode"
      :batch-mode="batchMode"
      :selected-ids="selectedIds"
      @open="openLightbox"
      @toggle-select="toggleSelect"
      @delete="confirmDelete"
      @long-press="enterBatchSelection"
    />

    <!-- 无限滚动哨兵 -->
    <div v-if="hasMore && !loading" ref="scrollSentinel" class="scroll-sentinel">
      <span class="sentinel-text">{{ loadingMore ? '加载中…' : '加载更多…' }}</span>
    </div>
    <div v-else-if="!hasMore && sortedItems.length" class="scroll-sentinel">
      <span class="sentinel-text">— 已显示全部 —</span>
    </div>

    <div v-else class="empty-state">
      <div class="empty-icon">
        <AppIcon :name="keyword ? 'search' : filterFav ? 'heart' : 'image'" :size="26" />
      </div>
      <p v-if="keyword">没有找到与「{{ keyword }}」相关的回忆，换个词试试</p>
      <p v-else-if="filterFav">还没有收藏任何回忆，点心形标记珍藏喜欢的瞬间</p>
      <p v-else-if="hasActiveFilters">当前筛选条件下没有找到回忆</p>
      <p v-else>画廊还没有照片呢</p>
      <button v-if="hasActiveFilters" class="btn btn-secondary" @click="resetFilters">查看全部回忆</button>
      <label v-else class="btn btn-primary">
        <AppIcon name="upload" :size="15" />
        上传第一张照片
        <input type="file" accept="image/*,video/*" multiple @change="handleUpload" hidden />
      </label>
    </div>

    <Lightbox
      v-model="lightboxOpen"
      v-model:index="lightboxIndex"
      :items="sortedItems"
      @close="lightboxOpen = false"
      @favorite-change="onLightboxFavChange"
    />

    <!-- 批量加入相册选择 -->
    <GalleryAlbumPicker
      v-model:open="albumPickerOpen"
      :albums="albums"
      :selected-count="selectedIds.size"
      :saving="savingAlbum"
      @add="addToAlbum"
    />

    <ConfirmDialog
      v-model="deleteDialogOpen"
      :title="deleteMode === 'batch' ? '移入回收站' : '移入回收站'"
      :message="deleteMode === 'batch'
        ? `确定将选中的 ${selectedIds.size} 项移入回收站吗？30 天内可随时恢复。`
        : '确定将这条回忆移入回收站吗？30 天内可随时恢复。'"
      confirm-text="移入回收站"
      @confirm="executeDelete"
    />

    <MediaMetadataModal
      v-model="batchMetaOpen"
      :count="selectedIds.size"
      :saving="savingBatchMeta"
      @save="handleBatchMetadataSave"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onActivated, onDeactivated, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useMediaStore } from '@/stores/media'
import { useAuthStore } from '@/stores/auth'
import { mediaApi, notesApi, albumsApi } from '@/api'

defineOptions({ name: 'GalleryView' })
import { useToast } from 'vue-toastification'
import { useGalleryPaging } from '@/composables/useGalleryPaging'
import { useGalleryDropUpload } from '@/composables/useGalleryDropUpload'
import AppIcon from '@/components/AppIcon.vue'
import Lightbox from '@/components/Lightbox.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import MediaMetadataModal from '@/components/MediaMetadataModal.vue'
import GalleryToolbar from './gallery/GalleryToolbar.vue'
import TagCloud from './gallery/TagCloud.vue'
import GalleryBatchBar from './gallery/GalleryBatchBar.vue'
import GalleryGrid from './gallery/GalleryGrid.vue'
import GalleryDropOverlay from './gallery/GalleryDropOverlay.vue'
import GalleryAlbumPicker from './gallery/GalleryAlbumPicker.vue'

const mediaStore = useMediaStore()
const authStore = useAuthStore()
const toast = useToast()
const route = useRoute()
const router = useRouter()

const filterType = ref('')
const filterFav = ref(false)
const keyword = ref('')
const activeTag = ref('')
const filterYear = ref('')
const filterMonth = ref('')
const filterPlace = ref('')
const filterPersonId = ref('')
const filterPersonName = ref('')
const aiTag = ref('')
const sceneCategory = ref('')
const emotionalTone = ref('')
const tags = ref([])
const tagsExpanded = ref(false)
const showDateFilter = ref(false)
const dateRange = ref({ start: '', end: '' })
const lightboxOpen = ref(false)
const lightboxIndex = ref(0)
const viewMode = ref('masonry')
const sortBy = ref('newest')
const deleteDialogOpen = ref(false)
const deleteTarget = ref(null)
const deleteMode = ref('single') // single | batch
const albumPickerOpen = ref(false)
const albums = ref([])
const savingAlbum = ref(false)
const batchMode = ref(false)
const selectedIds = ref(new Set())
const batchDownloading = ref(false)
let lastSelectedIndex = -1
const scrollSentinel = ref(null)
let observer = null
let debounceTimer = null

const aiFilterActive = computed(() => aiTag.value || sceneCategory.value || emotionalTone.value)

const aiFilterLabel = computed(() => {
  const parts = []
  if (aiTag.value) parts.push(`AI 标签「${aiTag.value}」`)
  if (sceneCategory.value) parts.push(`场景「${sceneCategory.value}」`)
  if (emotionalTone.value) parts.push(`情绪「${toneText(emotionalTone.value)}」`)
  return parts.join(' · ')
})

const hasActiveFilters = computed(() => {
  return !!(
    keyword.value
    || filterType.value
    || filterFav.value
    || activeTag.value
    || filterYear.value
    || filterMonth.value
    || filterPlace.value
    || filterPersonId.value
    || dateRange.value.start
    || dateRange.value.end
    || aiFilterActive.value
  )
})

// 当前生效的筛选条件，合成一句话放在常驻状态栏里
const filterSummary = computed(() => {
  const parts = []
  const kw = keyword.value.trim()
  if (kw) parts.push(`「${kw}」`)
  if (filterType.value) parts.push(filterType.value === 'PHOTO' ? '照片' : '视频')
  if (filterFav.value) parts.push('只看收藏')
  if (activeTag.value) parts.push(`标签「${activeTag.value}」`)
  if (filterPersonId.value) parts.push(`出镜家人「${filterPersonName.value || '指定家人'}」`)
  if (filterPlace.value) parts.push(`地点「${filterPlace.value}」`)
  if (filterYear.value || filterMonth.value) {
    parts.push(
      [filterYear.value ? `${filterYear.value} 年` : '', filterMonth.value ? `${filterMonth.value} 月` : '']
        .filter(Boolean)
        .join(' '),
    )
  }
  if (dateRange.value.start || dateRange.value.end) {
    parts.push(`${dateRange.value.start || '最早'} ~ ${dateRange.value.end || '今天'}`)
  }
  if (aiFilterActive.value) parts.push(aiFilterLabel.value)
  return parts.join(' · ')
})

// 换筛选条件后回到列表顶部，避免停在原来的滚动位置看不到结果
function scrollToTop() {
  window.scrollTo(0, 0)
}

function onFilterChange() {
  scrollToTop()
  loadMedia(true)
}
try {
  const saved = JSON.parse(localStorage.getItem('gallery-prefs') || '{}')
  if (saved.viewMode) viewMode.value = saved.viewMode
  if (saved.sortBy) sortBy.value = saved.sortBy
} catch {
  // ignore
}

// 监听偏好变化并持久化
watch([viewMode, sortBy], () => {
  localStorage.setItem('gallery-prefs', JSON.stringify({
    viewMode: viewMode.value,
    sortBy: sortBy.value,
  }))
})

// 排序由后端完成（sortBy 透传），前端直接按返回顺序渲染
const sortedItems = computed(() => items.value)

function buildFilterParams() {
  const params = {
    mediaType: filterType.value || undefined,
    favorite: filterFav.value || undefined,
    keyword: keyword.value.trim() || undefined,
    tag: activeTag.value || undefined,
    year: filterYear.value || undefined,
    month: filterMonth.value || undefined,
    place: filterPlace.value || undefined,
    personId: filterPersonId.value || undefined,
    aiTag: aiTag.value || undefined,
    sceneCategory: sceneCategory.value || undefined,
    emotionalTone: emotionalTone.value || undefined,
    sortBy: sortBy.value,
  }
  if (dateRange.value.start) params.startDate = dateRange.value.start
  if (dateRange.value.end) params.endDate = dateRange.value.end
  return params
}

const {
  items,
  loading,
  total,
  hasMore,
  loadingMore,
  loadMedia,
  buildQueryParams,
} = useGalleryPaging({ buildFilterParams })

const {
  pageDragging,
  onPageDragEnter,
  onPageDragOver,
  onPageDragLeave,
  onPageDrop,
  handleUpload,
} = useGalleryDropUpload({ onUploaded: () => loadMedia(true) })

let syncingQuery = false
let skipNextQueryWatch = false
let lastAppliedQuery = ''
let savedScrollY = 0
let lastUserId = authStore.user?.id || ''

function serializeQuery(q = {}) {
  const keys = Object.keys(q).sort()
  return JSON.stringify(keys.map((k) => [k, q[k]]))
}

function readQueryStr(val) {
  return typeof val === 'string' ? val.trim() : ''
}

// 统一消费来自小陶助手与洞察页的 URL 筛选参数
async function applyRouteQuery(q = {}) {
  syncingQuery = true
  try {
    const qKeyword = readQueryStr(q.keyword)
    const qType = readQueryStr(q.mediaType).toUpperCase()
    const qFav = readQueryStr(q.favorite)
    const qTag = readQueryStr(q.tag)
    const qStart = readQueryStr(q.startDate)
    const qEnd = readQueryStr(q.endDate)
    const qYear = Number(q.year)
    const qMonth = Number(q.month)
    const qPlace = readQueryStr(q.place)
    const qPersonId = readQueryStr(q.personId)
    const qPersonName = readQueryStr(q.personName)
    const qAiTag = readQueryStr(q.aiTag)
    const qScene = readQueryStr(q.sceneCategory)
    const qTone = readQueryStr(q.emotionalTone)

    keyword.value = qKeyword
    filterType.value = qType === 'PHOTO' || qType === 'VIDEO' ? qType : ''
    filterFav.value = qFav === 'true' || qFav === '1'
    activeTag.value = qTag
    dateRange.value = { start: qStart, end: qEnd }
    filterYear.value = qYear > 1900 && qYear < 3000 ? qYear : ''
    filterMonth.value = qMonth >= 1 && qMonth <= 12 ? qMonth : ''
    filterPlace.value = qPlace
    filterPersonId.value = qPersonId
    filterPersonName.value = qPersonName
    aiTag.value = qAiTag
    sceneCategory.value = qScene
    emotionalTone.value = qTone
    lastAppliedQuery = serializeQuery(q)
    await nextTick()
  } finally {
    syncingQuery = false
  }
}

onMounted(async () => {
  await applyRouteQuery(route.query)
  await loadMedia(true)
  loadTags()
  await nextTick()
  setupInfiniteScroll()
})

// KeepAlive 切回画廊时保留滚动位置与已加载列表；
// 若换号、带了新筛选参数、本端刚上传/删除、或另一端（如手机）有新增照片，则自动刷新
onActivated(async () => {
  const uid = authStore.user?.id || ''
  const nextQuery = serializeQuery(route.query)
  if (uid !== lastUserId) {
    lastUserId = uid
    savedScrollY = 0
    mediaStore.clearGalleryDirty()
    await applyRouteQuery(route.query)
    await loadMedia(true)
    loadTags()
    return
  }
  if (nextQuery !== lastAppliedQuery) {
    savedScrollY = 0
    mediaStore.clearGalleryDirty()
    await applyRouteQuery(route.query)
    await loadMedia(true)
    return
  }
  if (mediaStore.galleryDirty) {
    savedScrollY = 0
    mediaStore.clearGalleryDirty()
    await loadMedia(true)
    loadTags()
    return
  }
  // 轻量探针（仅查 1 条）：检测手机/其他端是否有新上传或删除，无变化时零闪烁保留滚动位置
  try {
    const probe = await mediaApi.findAll(buildQueryParams(1, 1))
    const latestId = probe?.items?.[0]?.id || ''
    const currentFirstId = items.value[0]?.id || ''
    if (probe.total !== total.value || latestId !== currentFirstId) {
      await loadMedia(true)
      loadTags()
      return
    }
  } catch {
    // 探测失败时保留缓存列表，不打断浏览
  }
  mediaStore.items = items.value
  await nextTick()
  requestAnimationFrame(() => {
    window.scrollTo({ top: savedScrollY, behavior: 'instant' })
  })
})

onDeactivated(() => {
  savedScrollY = window.scrollY || 0
})

// 已停留在画廊页时，再次通过小陶跳转带参画廊链接也能立即生效
watch(
  () => route.query,
  async (q) => {
    if (route.name !== 'Gallery') return
    if (skipNextQueryWatch) {
      skipNextQueryWatch = false
      lastAppliedQuery = serializeQuery(q)
      return
    }
    const nextQuery = serializeQuery(q)
    if (nextQuery === lastAppliedQuery) return
    await applyRouteQuery(q)
    scrollToTop()
    await loadMedia(true)
  },
)

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
  if (observer) observer.disconnect()
})

watch([filterType, filterFav, activeTag, sortBy], async () => {
  if (syncingQuery) return
  onFilterChange()
})

// 无限滚动：底部哨兵进入视口时加载更多
// 哨兵带 v-if，加载时会销毁重建；因此必须在节点变化后重新 observe，
// 否则观察器仍盯着已移除的旧节点，第二次之后永远不会再触发。
function setupInfiniteScroll() {
  const el = scrollSentinel.value
  if (!el) return
  if (!observer) {
    observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore.value && !loading.value && !loadingMore.value) {
          loadMedia(false)
        }
      },
      { rootMargin: '200px' },
    )
  }
  observer.observe(el)
}

// 哨兵节点重建时（loading 切换、hasMore 变化）重绑到新节点
watch(scrollSentinel, (el, prev) => {
  if (prev && observer) observer.unobserve(prev)
  if (el) setupInfiniteScroll()
})

async function loadTags() {
  try {
    tags.value = await notesApi.getTags()
  } catch {
    tags.value = []
  }
}

// 点击标签：再点一次取消；与关键词互斥（避免两个"搜索"概念混淆）
function toggleTag(tag) {
  activeTag.value = activeTag.value === tag ? '' : tag
  if (activeTag.value) keyword.value = ''
}

// 搜索输入防抖：停止输入 300ms 后再请求，避免每敲一个字都打接口
function onKeywordInput() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    scrollToTop()
    loadMedia()
  }, 300)
}

function clearKeyword() {
  keyword.value = ''
  scrollToTop()
  loadMedia()
}

function clearDateFilter() {
  dateRange.value = { start: '', end: '' }
  scrollToTop()
  loadMedia()
}

function clearYearMonth() {
  filterYear.value = ''
  filterMonth.value = ''
  scrollToTop()
  loadMedia()
}

function clearPlace() {
  filterPlace.value = ''
  scrollToTop()
  loadMedia()
}

function clearPerson() {
  filterPersonId.value = ''
  filterPersonName.value = ''
  scrollToTop()
  loadMedia()
}

const TONE_LABEL = { positive: '积极', neutral: '平静', negative: '低落', mixed: '复杂' }
function toneText(name) {
  return TONE_LABEL[name] || name
}

function clearAiFilter() {
  aiTag.value = ''
  sceneCategory.value = ''
  emotionalTone.value = ''
  scrollToTop()
  loadMedia()
}

async function resetFilters() {
  syncingQuery = true
  keyword.value = ''
  filterType.value = ''
  filterFav.value = false
  activeTag.value = ''
  filterYear.value = ''
  filterMonth.value = ''
  filterPlace.value = ''
  filterPersonId.value = ''
  filterPersonName.value = ''
  aiTag.value = ''
  sceneCategory.value = ''
  emotionalTone.value = ''
  dateRange.value = { start: '', end: '' }
  showDateFilter.value = false
  await nextTick()
  syncingQuery = false
  if (Object.keys(route.query).length) {
    skipNextQueryWatch = true
    router.replace({ path: '/gallery' })
  }
  scrollToTop()
  await loadMedia(true)
}

function openLightbox(i) {
  lightboxIndex.value = i
  lightboxOpen.value = true
}

// 灯箱里改了收藏状态：若正处于"只看收藏"，取消收藏的项要消失——
// 先关灯箱（否则列表刷新后当前项失效），再重新拉取
async function onLightboxFavChange({ isFavorite }) {
  if (filterFav.value && !isFavorite) lightboxOpen.value = false
  if (filterFav.value) await loadMedia()
}

function toggleBatchMode() {
  batchMode.value = !batchMode.value
  if (!batchMode.value) clearSelection()
}

function enterBatchSelection(media) {
  if (!media?.id) return
  batchMode.value = true
  selectedIds.value = new Set([...selectedIds.value, media.id])
}

const allSelected = computed(
  () => sortedItems.value.length > 0 && selectedIds.value.size === sortedItems.value.length,
)

function toggleSelect(media, e) {
  e.stopPropagation()
  const idx = sortedItems.value.findIndex((m) => m.id === media.id)
  const set = new Set(selectedIds.value)

  // Shift 连选：以上一次选中项为起点到当前项的区间整体勾选
  if (e.shiftKey && lastSelectedIndex >= 0 && idx >= 0) {
    const [from, to] = lastSelectedIndex < idx ? [lastSelectedIndex, idx] : [idx, lastSelectedIndex]
    for (let i = from; i <= to; i++) set.add(sortedItems.value[i].id)
  } else if (set.has(media.id)) {
    set.delete(media.id)
  } else {
    set.add(media.id)
  }
  if (idx >= 0) lastSelectedIndex = idx
  selectedIds.value = set
}

function toggleSelectAll() {
  const set = new Set(selectedIds.value)
  if (allSelected.value) {
    sortedItems.value.forEach((m) => set.delete(m.id))
  } else {
    sortedItems.value.forEach((m) => set.add(m.id))
  }
  selectedIds.value = set
}

function clearSelection() {
  selectedIds.value = new Set()
  lastSelectedIndex = -1
}

async function batchFavorite() {
  const ids = Array.from(selectedIds.value)
  try {
    // 显式设为珍藏（true），走幂等接口，重试不会反转状态
    await Promise.all(ids.map((id) => mediaApi.setFavorite(id, true)))
    toast.success(`已加入珍藏 ${ids.length} 项`)
    await loadMedia()
    clearSelection()
  } catch {
    toast.error('批量操作失败')
  }
}

async function batchDownload() {
  if (batchDownloading.value) return
  const ids = Array.from(selectedIds.value)
  if (!ids.length) return
  batchDownloading.value = true
  toast.info(`正在打包 ${ids.length} 条回忆为 ZIP（含故事）…`)
  try {
    const tag = new Date().toISOString().slice(0, 10)
    await mediaApi.exportZip({ mediaIds: ids }, `memoir-selected-${tag}.zip`)
    toast.success(`已导出 ${ids.length} 条回忆 ZIP 包`)
  } catch {
    toast.error('打包导出失败，请稍后重试')
  } finally {
    batchDownloading.value = false
  }
}

async function openAlbumPicker() {
  if (!selectedIds.value.size) return
  albumPickerOpen.value = true
  if (!albums.value.length) {
    try {
      albums.value = await albumsApi.findAll()
    } catch {
      albums.value = []
    }
  }
}

async function addToAlbum(albumId) {
  if (!albumId || savingAlbum.value) return
  savingAlbum.value = true
  try {
    const ids = Array.from(selectedIds.value)
    const results = await Promise.allSettled(ids.map((id) => albumsApi.addMedia(albumId, id)))
    const failed = results.filter((r) => r.status === 'rejected').length
    const ok = ids.length - failed
    if (failed === 0) toast.success(`已添加 ${ok} 张到相册`)
    else toast.warning(`成功 ${ok} 张，失败 ${failed} 张`)
    albumPickerOpen.value = false
    clearSelection()
  } catch {
    toast.error('加入相册失败')
  } finally {
    savingAlbum.value = false
  }
}

const batchMetaOpen = ref(false)
const savingBatchMeta = ref(false)

function openBatchMetadata() {
  if (!selectedIds.value.size) return
  batchMetaOpen.value = true
}

async function handleBatchMetadataSave(payload) {
  if (!selectedIds.value.size || savingBatchMeta.value) return
  savingBatchMeta.value = true
  try {
    const mediaIds = Array.from(selectedIds.value)
    const res = await mediaApi.batchUpdateMetadata({ mediaIds, ...payload })
    batchMetaOpen.value = false
    clearSelection()
    await loadMedia()
    toast.success(`已更新 ${res?.updatedCount ?? mediaIds.length} 条回忆的时间与地点`)
  } catch (err) {
    toast.error(err?.message || '批量更新失败')
  } finally {
    savingBatchMeta.value = false
  }
}

function batchDelete() {
  if (!selectedIds.value.size) return
  deleteMode.value = 'batch'
  deleteDialogOpen.value = true
}

function confirmDelete(media) {
  deleteTarget.value = media
  deleteDialogOpen.value = true
}

async function executeDelete() {
  if (deleteMode.value === 'batch') {
    const ids = Array.from(selectedIds.value)
    try {
      await Promise.allSettled(ids.map((id) => mediaStore.removeMedia(id)))
      toast.success(`已将 ${ids.length} 项移入回收站（30 天内可恢复）`)
      clearSelection()
      await loadMedia()
    } catch {
      toast.error('批量删除失败')
    }
    return
  }
  if (!deleteTarget.value) return
  try {
    await mediaStore.removeMedia(deleteTarget.value.id)
    toast.success('已移入回收站（30 天内可恢复）')
    await loadMedia()
  } catch {
    toast.error('删除失败')
  } finally {
    deleteTarget.value = null
  }
}
</script>

<style scoped lang="scss">
.gallery-page {
  max-width: 1280px;
  margin: 0 auto;
  padding: 0 0 $space-8;
}

/* ===== 常驻状态栏（高度恒定，不因筛选出现/消失而跳动）===== */
.result-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  height: 34px;
  padding: 0 12px;
  margin-bottom: $space-4;
  border: 1px solid var(--border);
  border-radius: $radius-sm;
  background: var(--bg-light);
  font-size: $text-xs;
  color: var(--text-secondary);

  &.is-filtered {
    border-color: rgba(var(--primary-rgb), 0.28);
    background: $primary-soft;
    color: var(--primary-text);
  }

  strong {
    color: var(--primary-text);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

.result-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-clear {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 0 2px;
  border: none;
  background: none;
  color: var(--primary-text);
  font-size: $text-xs;
  font-family: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;

  &:hover {
    color: var(--primary);
  }
}

/* 无限滚动哨兵 */
.scroll-sentinel {
  text-align: center;
  padding: $space-6 $space-5;
  color: var(--text-muted);
  font-size: $text-sm;
}

.sentinel-text {
  display: inline-flex;
  align-items: center;
  gap: $space-2;

  &::before,
  &::after {
    content: '';
    width: 24px;
    height: 1px;
    background: var(--border);
  }
}

.loading-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: $space-4;

  @media (max-width: $bp-tablet) {
    grid-template-columns: repeat(3, 1fr);
  }
  @media (max-width: $bp-mobile) {
    grid-template-columns: repeat(2, 1fr);
  }
}

.empty-state {
  text-align: center;
  padding: $space-8 $space-5;
  color: var(--text-secondary);

  p {
    margin: $space-4 0 $space-5;
    font-size: $text-base;
  }
}

.empty-icon {
  color: var(--text-muted);
}

/* ===== 全屏拖拽上传蒙层（已迁移至 GalleryDropOverlay） ===== */

/* ===== 性能优化：减少动画偏好 ===== */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
</style>
