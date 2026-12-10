<template>
  <div class="gallery-page">
    <GalleryToolbar
      v-model:keyword="keyword"
      v-model:filter-type="filterType"
      v-model:sort-by="sortBy"
      v-model:filter-fav="filterFav"
      v-model:view-mode="viewMode"
      v-model:batch-mode="batchMode"
      v-model:show-date-filter="showDateFilter"
      v-model:date-range="dateRange"
      :active-tag="activeTag"
      :has-active-filters="hasActiveFilters"
      @search-input="onKeywordInput"
      @clear-keyword="clearKeyword"
      @toggle-batch="toggleBatchMode"
      @upload="handleUpload"
      @date-change="loadMedia"
      @clear-date="clearDateFilter"
      @reset="resetFilters"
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
      @download="batchDownload"
      @add-to-album="openAlbumPicker"
      @delete="batchDelete"
      @cancel="clearSelection"
    />

    <!-- 生效的标签筛选提示 -->
    <div v-if="activeTag && !loading" class="result-bar">
      标签「<strong>{{ activeTag }}</strong>」下的回忆
      <button class="result-clear" @click="activeTag = ''">清除</button>
    </div>

    <!-- 月份筛选提示 -->
    <div v-else-if="filterMonth && !loading" class="result-bar">
      <strong>{{ filterMonth }} 月</strong> 的回忆
      <button class="result-clear" @click="clearMonth">清除</button>
    </div>

    <!-- 搜索结果提示条 -->
    <div v-else-if="keyword && !loading" class="result-bar">
      找到 <strong>{{ total }}</strong> 条与「{{ keyword }}」相关的回忆
    </div>

    <!-- AI 主题筛选提示条 -->
    <div v-else-if="aiFilterActive && !loading" class="result-bar">
      {{ aiFilterLabel }}
      <button class="result-clear" @click="clearAiFilter">清除</button>
    </div>

    <div v-if="loading" class="loading-grid">
      <SkeletonCard v-for="n in 12" :key="n" variant="media" showText />
    </div>

    <!-- 网格视图：直接平铺 -->
    <div v-else-if="viewMode === 'grid'" class="masonry-gallery grid">
      <MediaCard
        v-for="(media, i) in sortedItems"
        :key="media.id"
        :media="media"
        :index="i"
        :batch-mode="batchMode"
        :selected="selectedIds.has(media.id)"
        :view-mode="viewMode"
        @open="openLightbox"
        @toggle-select="toggleSelect"
        @delete="confirmDelete"
      />
    </div>

    <!-- 瀑布流：JS 分栏，避免 CSS columns 整墙重排跳动 -->
    <div v-else class="masonry-gallery masonry">
      <div v-for="(col, ci) in columns" :key="ci" class="masonry-col">
        <MediaCard
          v-for="cell in col"
          :key="cell.media.id"
          :media="cell.media"
          :index="cell.index"
          :batch-mode="batchMode"
          :selected="selectedIds.has(cell.media.id)"
          :view-mode="viewMode"
          @open="openLightbox"
          @toggle-select="toggleSelect"
          @delete="confirmDelete"
        />
      </div>
    </div>

    <!-- 无限滚动哨兵 -->
    <div v-if="hasMore && !loading" ref="scrollSentinel" class="scroll-sentinel">
      <span class="sentinel-text">加载更多…</span>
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
    <teleport to="body">
      <div v-if="albumPickerOpen" class="album-picker-overlay" @click.self="albumPickerOpen = false">
        <div class="album-picker-card">
          <h3 class="picker-title">加入相册</h3>
          <p class="picker-sub">已选 {{ selectedIds.size }} 张，选择要加入的相册</p>
          <div class="picker-list">
            <button
              v-for="al in albums"
              :key="al.id"
              class="picker-item"
              :disabled="savingAlbum"
              @click="addToAlbum(al.id)"
            >
              <AppIcon name="folder" :size="16" />
              <span>{{ al.name }}</span>
            </button>
            <p v-if="!albums.length" class="picker-empty">还没有相册</p>
          </div>
          <button class="btn btn-secondary" @click="albumPickerOpen = false">取消</button>
        </div>
      </div>
    </teleport>

    <ConfirmDialog
      v-model="deleteDialogOpen"
      :title="deleteMode === 'batch' ? '批量删除' : '确认删除'"
      :message="deleteMode === 'batch'
        ? `确定删除选中的 ${selectedIds.size} 项吗？此操作不可撤销。`
        : '确定要删除这条回忆吗？此操作不可撤销。'"
      @confirm="executeDelete"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useMediaStore } from '@/stores/media'
import { mediaApi, notesApi, albumsApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import Lightbox from '@/components/Lightbox.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import GalleryToolbar from './gallery/GalleryToolbar.vue'
import TagCloud from './gallery/TagCloud.vue'
import GalleryBatchBar from './gallery/GalleryBatchBar.vue'
import MediaCard from './gallery/MediaCard.vue'

const mediaStore = useMediaStore()
const toast = useToast()
const route = useRoute()
const router = useRouter()

const items = ref([])
const loading = ref(false)
const total = ref(0)
const filterType = ref('')
const filterFav = ref(false)
const keyword = ref('')
const activeTag = ref('')
const filterMonth = ref('')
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
const hasMore = ref(true)
const currentPage = ref(1)
const columnCount = ref(4)
let lastSelectedIndex = -1
const scrollSentinel = ref(null)
let observer = null
let debounceTimer = null
let rafId = null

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
    || filterMonth.value
    || dateRange.value.start
    || dateRange.value.end
    || aiFilterActive.value
  )
})

// ===== 卡片 3D 倾斜（全局事件委托，作用于 .media-card）=====
let lastHoveredCard = null
let isTrackingInitialized = false

const tiltConfig = {
  angle: 1.5,
  lift: -4,
  perspective: 800,
}

function updateTiltConfig() {
  try {
    const style = getComputedStyle(document.documentElement)
    tiltConfig.angle = parseFloat(style.getPropertyValue('--tilt-angle')) || 1.5
    tiltConfig.lift = parseFloat(style.getPropertyValue('--tilt-lift')) || -4
    tiltConfig.perspective = parseFloat(style.getPropertyValue('--perspective')) || 800
  } catch {
    // 使用默认值
  }
}

function applyTiltEffect(card, e) {
  const rect = card.getBoundingClientRect()

  // 边界检查：防止除以零
  if (rect.width === 0 || rect.height === 0) return

  // 限制坐标在元素范围内
  const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width))
  const y = Math.max(0, Math.min(e.clientY - rect.top, rect.height))

  const centerX = rect.width / 2
  const centerY = rect.height / 2

  // 限制最大旋转角度，防止过度倾斜
  const maxAngle = tiltConfig.angle * 1.5
  const rotateX = Math.max(-maxAngle, Math.min(((y - centerY) / centerY) * -tiltConfig.angle, maxAngle))
  const rotateY = Math.max(-maxAngle, Math.min(((x - centerX) / centerX) * tiltConfig.angle, maxAngle))

  // 使用 transform3d 强制 GPU 加速
  card.style.transform = `perspective(${tiltConfig.perspective}px) translate3d(0, ${tiltConfig.lift}px, 0) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`
}

function handleGlobalMouseMove(e) {
  if (batchMode.value) return

  const gallery = document.querySelector('.masonry-gallery')
  if (!gallery || !gallery.contains(e.target)) return

  const card = e.target.closest('.media-card')
  if (card) {
    if (rafId) return
    rafId = requestAnimationFrame(() => {
      applyTiltEffect(card, e)
      lastHoveredCard = card
      rafId = null
    })
  }
}

function handleGlobalMouseLeave() {
  if (lastHoveredCard) {
    lastHoveredCard.classList.add('media-card--resetting')
    lastHoveredCard.style.transform = ''

    setTimeout(() => {
      lastHoveredCard?.classList.remove('media-card--resetting')
    }, 300)

    lastHoveredCard = null
  }
  if (rafId) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
}

let mouseTracker = null
let initRetries = 0
const MAX_INIT_RETRIES = 5

function setupGlobalMouseTracking() {
  if (isTrackingInitialized) return

  const gallery = document.querySelector('.masonry-gallery')
  if (!gallery) {
    // 重试机制：DOM 可能还未完全渲染
    if (initRetries < MAX_INIT_RETRIES) {
      initRetries++
      setTimeout(() => {
        setupGlobalMouseTracking()
      }, 200)
    }
    return
  }

  initRetries = 0
  mouseTracker = (e) => handleGlobalMouseMove(e)
  updateTiltConfig()
  gallery.addEventListener('mousemove', mouseTracker)
  gallery.addEventListener('mouseleave', handleGlobalMouseLeave)
  isTrackingInitialized = true
}

function cleanupGlobalMouseTracking() {
  if (mouseTracker) {
    const gallery = document.querySelector('.masonry-gallery')
    if (gallery) {
      gallery.removeEventListener('mousemove', mouseTracker)
      gallery.removeEventListener('mouseleave', handleGlobalMouseLeave)
    }
    mouseTracker = null
    isTrackingInitialized = false
    initRetries = 0
  }
}

// 视图偏好持久化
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

// 响应式列数：手机 2 / 平板 3 / 桌面 4
function resolveColumnCount() {
  const w = window.innerWidth
  if (w <= 640) return 2
  if (w <= 1024) return 3
  return 4
}

// 贪心分栏：按宽高比估算高度，依次放入当前最矮的列，避免 CSS columns 整墙重排
const columns = computed(() => {
  const n = columnCount.value
  const cols = Array.from({ length: n }, () => ({ items: [], height: 0 }))
  sortedItems.value.forEach((media, index) => {
    const ratio = media.width && media.height ? media.height / media.width : 0.75
    let shortest = 0
    for (let i = 1; i < n; i++) {
      if (cols[i].height < cols[shortest].height) shortest = i
    }
    cols[shortest].items.push({ media, index })
    cols[shortest].height += ratio
  })
  return cols.map((c) => c.items)
})

let resizeTimer = null
function onResize() {
  if (resizeTimer) clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    columnCount.value = resolveColumnCount()
  }, 120)
}

// 画廊从无到有时重新初始化鼠标跟踪
watch(sortedItems, (newItems, oldItems) => {
  if (newItems.length > 0 && (!oldItems || oldItems.length === 0)) {
    setTimeout(() => {
      setupGlobalMouseTracking()
    }, 100)
  }
})

let syncingQuery = false
let skipNextQueryWatch = false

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
    const qMonth = Number(q.month)
    const qAiTag = readQueryStr(q.aiTag)
    const qScene = readQueryStr(q.sceneCategory)
    const qTone = readQueryStr(q.emotionalTone)

    keyword.value = qKeyword
    filterType.value = qType === 'PHOTO' || qType === 'VIDEO' ? qType : ''
    filterFav.value = qFav === 'true' || qFav === '1'
    activeTag.value = qTag
    dateRange.value = { start: qStart, end: qEnd }
    if (qStart || qEnd) showDateFilter.value = true
    filterMonth.value = qMonth >= 1 && qMonth <= 12 ? qMonth : ''
    aiTag.value = qAiTag
    sceneCategory.value = qScene
    emotionalTone.value = qTone
    await nextTick()
  } finally {
    syncingQuery = false
  }
}

onMounted(async () => {
  await applyRouteQuery(route.query)
  await loadMedia(true)
  loadTags()
  columnCount.value = resolveColumnCount()
  window.addEventListener('resize', onResize)
  await nextTick()
  setupInfiniteScroll()
  setTimeout(() => {
    setupGlobalMouseTracking()
  }, 100)
})

// 已停留在画廊页时，再次通过小陶跳转带参画廊链接也能立即生效
watch(
  () => route.query,
  async (q) => {
    if (skipNextQueryWatch) {
      skipNextQueryWatch = false
      return
    }
    await applyRouteQuery(q)
    await loadMedia(true)
  },
)

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
  if (observer) observer.disconnect()
  if (rafId) cancelAnimationFrame(rafId)
  if (resizeTimer) clearTimeout(resizeTimer)
  window.removeEventListener('resize', onResize)
  cleanupGlobalMouseTracking()
})

watch([filterType, filterFav, activeTag, sortBy], async () => {
  if (syncingQuery) return
  await loadMedia(true)
})

// 无限滚动：底部哨兵进入视口时加载更多
function setupInfiniteScroll() {
  if (!scrollSentinel.value) return
  observer = new IntersectionObserver(
    (entries) => {
      if (entries[0].isIntersecting && hasMore.value && !loading.value) {
        loadMedia(false)
      }
    },
    { rootMargin: '200px' },
  )
  observer.observe(scrollSentinel.value)
}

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
  debounceTimer = setTimeout(() => loadMedia(), 300)
}

function clearKeyword() {
  keyword.value = ''
  loadMedia()
}

function clearDateFilter() {
  dateRange.value = { start: '', end: '' }
  loadMedia()
}

function clearMonth() {
  filterMonth.value = ''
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
  loadMedia()
}

async function resetFilters() {
  syncingQuery = true
  keyword.value = ''
  filterType.value = ''
  filterFav.value = false
  activeTag.value = ''
  filterMonth.value = ''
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
  await loadMedia(true)
}

async function loadMedia(reset = true) {
  loading.value = true
  try {
    currentPage.value = reset ? 1 : currentPage.value + 1
    const params = {
      mediaType: filterType.value || undefined,
      favorite: filterFav.value || undefined,
      keyword: keyword.value.trim() || undefined,
      tag: activeTag.value || undefined,
      month: filterMonth.value || undefined,
      aiTag: aiTag.value || undefined,
      sceneCategory: sceneCategory.value || undefined,
      emotionalTone: emotionalTone.value || undefined,
      sortBy: sortBy.value,
      page: currentPage.value,
      limit: 100,
    }
    if (dateRange.value.start) params.startDate = dateRange.value.start
    if (dateRange.value.end) params.endDate = dateRange.value.end
    const data = await mediaApi.findAll(params)
    if (reset) {
      items.value = data.items
    } else {
      const exist = new Set(items.value.map((m) => m.id))
      items.value = [...items.value, ...data.items.filter((m) => !exist.has(m.id))]
    }
    // 同步当前画廊列表到 store，供媒体详情页左右切换与键盘翻页复用
    mediaStore.items = items.value
    total.value = data.total
    hasMore.value = items.value.length < total.value
    // 签名 URL 改为 5 分钟短票，批量预热后再渲染，避免逐张请求
    await mediaStore.prefetchUrls(data.items, ['thumbnailPath', 'originalPath'])
  } catch {
    toast.error('加载失败')
  } finally {
    loading.value = false
  }
}

async function handleUpload(e) {
  const files = e.target.files
  if (!files?.length) return

  for (const file of files) {
    try {
      toast.info('上传中...')
      await mediaStore.uploadMedia(file)
      toast.success('上传成功！')
    } catch (err) {
      toast.error(err?.response?.data?.message || '上传失败')
    }
  }
  await loadMedia()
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

function batchDownload() {
  const ids = Array.from(selectedIds.value)
  const mediaItems = items.value.filter((m) => ids.includes(m.id))
  mediaItems.forEach((m) => {
    const url = mediaStore.getMediaUrl(m.originalPath)
    const a = document.createElement('a')
    a.href = url
    a.download = m.filename
    a.target = '_blank'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  })
  toast.success(`开始下载 ${mediaItems.length} 个文件`)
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
      toast.success(`已删除 ${ids.length} 项`)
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
    toast.success('已删除')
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

/* ===== 搜索结果提示 ===== */
.result-bar {
  margin-bottom: $space-4;
  padding: $space-2 $space-4;
  border-left: 2px solid var(--primary);
  background: $primary-soft;
  border-radius: 0 $radius-sm $radius-sm 0;
  font-size: $text-sm;
  color: var(--text-secondary);

  strong {
    color: var(--primary);
    font-weight: 600;
  }
}

.result-clear {
  margin-left: $space-3;
  border: none;
  background: none;
  color: var(--primary);
  font-size: $text-xs;
  font-family: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;

  &:hover {
    color: var(--primary-dark);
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

.masonry-gallery {
  display: flex;
  align-items: flex-start;
  gap: $space-4;

  &.masonry {
    .masonry-col {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: $space-4;
    }
  }

  &.grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: $space-4;

    @media (max-width: $bp-tablet) {
      grid-template-columns: repeat(3, 1fr);
    }
    @media (max-width: $bp-mobile) {
      grid-template-columns: repeat(2, 1fr);
    }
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

/* ===== 批量加入相册弹层 ===== */
.album-picker-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(22, 20, 18, 0.55);
  backdrop-filter: blur(6px);
  padding: $space-5;
}

.album-picker-card {
  width: 100%;
  max-width: 384px;
  padding: $space-6;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: $radius-lg;
  box-shadow: $shadow-lg;
  text-align: center;
}

.picker-title {
  font-family: $font-serif;
  font-size: $text-lg;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: $space-2;
}

.picker-sub {
  font-size: $text-sm;
  color: var(--text-secondary);
  margin-bottom: $space-4;
}

.picker-list {
  display: flex;
  flex-direction: column;
  gap: $space-2;
  margin-bottom: $space-5;
  max-height: 280px;
  overflow-y: auto;
}

.picker-item {
  display: flex;
  align-items: center;
  gap: $space-3;
  padding: $space-3 $space-4;
  border: 1px solid var(--border);
  border-radius: $radius-md;
  background: var(--bg-warm);
  color: var(--text-primary);
  font-size: $text-sm;
  font-family: inherit;
  cursor: pointer;
  transition: $transition-fast;

  &:hover:not(:disabled) {
    border-color: var(--primary);
    background: $primary-soft;
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
}

.picker-empty {
  font-size: $text-sm;
  color: var(--text-muted);
  padding: $space-4 0;
}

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
