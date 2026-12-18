<template>
  <teleport to="body">
    <transition name="lb">
      <div v-if="visible" class="lightbox" :class="{ 'info-open': showInfo }">
        <!-- 顶栏 -->
        <header class="lb-top">
          <div class="lb-counter">
            <span class="lb-index serif">{{ index + 1 }}</span>
            <span class="lb-total">/ {{ items.length }}</span>
          </div>
          <div class="lb-actions">
            <FavoriteButton
              v-if="current"
              v-model="current.isFavorite"
              :media-id="current.id"
              variant="bar"
              class="lb-fav"
              @change="onFavChange"
            />
            <button class="lb-btn" title="复制链接" @click="copyCurrentLink">
              <AppIcon name="copy" :size="16" />
            </button>
            <button class="lb-btn" title="下载原图" @click="downloadCurrent">
              <AppIcon name="download" :size="16" />
            </button>
            <button class="lb-btn" :class="{ active: slideshow }" title="幻灯片播放" @click="toggleSlideshow">
              <AppIcon :name="slideshow ? 'pause' : 'play'" :size="17" />
            </button>
            <button
              class="lb-btn lb-info-toggle"
              :class="{ active: showInfo }"
              :title="showInfo ? '收起信息 (I)' : '看地点、人物和家人的话 (I)'"
              :aria-pressed="showInfo"
              @click="toggleInfo"
            >
              <AppIcon name="info" :size="17" />
            </button>
            <button class="lb-btn" title="查看详情" @click="goDetail">
              <AppIcon name="eye" :size="17" />
            </button>
            <button class="lb-btn" title="关闭 (Esc)" @click="close">
              <AppIcon name="close" :size="18" />
            </button>
          </div>
        </header>

        <div class="lb-main">
        <!-- 主视觉区 -->
        <div
          class="lb-stage"
          @touchstart="onTouchStart"
          @touchmove="onTouchMove"
          @touchend="onTouchEnd"
        >
          <button class="lb-nav lb-prev" :disabled="index === 0" title="上一张 (←)" @click="prev">
            <AppIcon name="chevronLeft" :size="26" />
          </button>

          <figure class="lb-frame" :key="current?.id">
            <img
              v-if="current && current.mediaType === 'PHOTO'"
              ref="imgRef"
              :src="imageSrc || undefined"
              :alt="current.filename"
              class="lb-image"
              :class="{ zoomed: zoomLevel > 1, hd: hdReady }"
              :style="{ transform: `scale(${zoomLevel}) translate(${panX / zoomLevel}px, ${panY / zoomLevel}px)` }"
              draggable="false"
              @load="onImageLoad"
              @click="onImageClick"
              @wheel="onWheel"
              @pointerdown="onPointerDown"
              @pointermove="onPointerMove"
              @pointerup="onPointerUp"
              @pointerleave="onPointerUp"
            />
            <video
              v-else-if="current"
              ref="videoRef"
              :src="mediaStore.getMediaUrl(current.originalPath)"
              class="lb-image"
              controls
              autoplay
              :key="current.id"
              @ended="onVideoEnded"
              @error="onVideoError"
            />
            <div v-if="slideshow && settingsStore.prefs.showProgress" class="lb-progress" :style="{ '--lb-dur': progressMs + 'ms' }" :key="`p-${index}-${slideshow}-${progressMs}`" />
          </figure>

          <!-- 缩放指示器 -->
          <transition name="fade">
            <div v-if="zoomLevel > 1" class="zoom-badge" @click="resetZoom">
              {{ Math.round(zoomLevel * 100) }}% · 点击重置
            </div>
          </transition>

          <button class="lb-nav lb-next" :disabled="index >= items.length - 1" title="下一张 (→)" @click="next">
            <AppIcon name="chevronRight" :size="26" />
          </button>
        </div>

        <!-- 信息抽屉：默认收起，点右上「信息」才展开 -->
        <LightboxInfoPanel
          v-if="showInfo"
          :current="current"
          :loading="infoLoading"
          :note="infoNote"
          :people="infoPeople"
          :comments="infoComments"
          :comment-draft="commentDraft"
          :comment-sending="commentSending"
          :can-delete="canDelete"
          @go-person="goPerson"
          @go-detail="goDetail"
          @write-story="writeStory"
          @copy-link="copyCurrentLink"
          @submit-comment="submitComment"
          @delete-comment="deleteComment"
          @draft-change="commentDraft = $event"
        />
        </div>

        <!-- 信息条 -->
        <footer class="lb-bottom">
          <div class="lb-info">
            <span class="lb-date serif">{{ formatDate(current?.takenAt) }}</span>
            <span v-if="current?.mediaType === 'VIDEO'" class="lb-badge"><AppIcon name="film" :size="12" />视频</span>
            <span v-else class="lb-badge"><AppIcon name="image" :size="12" />照片</span>
            <span v-if="current?.width" class="lb-meta">{{ current.width }} × {{ current.height }}</span>
          </div>
          <div class="lb-strip">
            <button
              v-for="(m, i) in stripItems"
              :key="m.id"
              class="lb-thumb"
              :class="{ active: m.id === current?.id }"
              :title="formatDate(m.takenAt)"
              @click="jumpTo(m.id)"
            >
              <img :src="mediaStore.thumbUrl(m, 's200') || undefined" :alt="m.filename" loading="lazy" />
              <span v-if="m.mediaType === 'VIDEO' && m.duration" class="strip-dur">
                {{ formatDuration(m.duration) }}
              </span>
            </button>
          </div>
        </footer>
      </div>
    </transition>
  </teleport>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useMediaStore } from '@/stores/media'
import { useSettingsStore } from '@/stores/settings'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import FavoriteButton from '@/components/FavoriteButton.vue'
import LightboxInfoPanel from '@/components/LightboxInfoPanel.vue'
import { useLightboxInfo } from '@/composables/useLightboxInfo'
import { saveRemoteFile } from '@/composables/useFileDownload'

const props = defineProps({
  items: { type: Array, default: () => [] },
  index: { type: Number, default: 0 },
  modelValue: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'update:index', 'close', 'favorite-change'])

const router = useRouter()
const mediaStore = useMediaStore()
const settingsStore = useSettingsStore()
const toast = useToast()

const visible = ref(props.modelValue)
// 信息抽屉：默认收起，图片先占满；点右上「信息」或按 I 才展开
const showInfo = ref(false)
const slideshow = ref(false)
const SLIDESHOW_MS = 4000
const videoRef = ref(null)
const imgRef = ref(null)
const zoomLevel = ref(1)
const panX = ref(0)
const panY = ref(0)
// 渐进式高清：先出中等档缩略图秒开，再把原图换上来（放大时才不糊）
const hdUrl = ref('')
const hdReady = ref(false)
// 适配后的显示宽度（不受 transform 影响），用于把放大倍数压在原图真实像素之内
const baseWidth = ref(0)
let hdToken = 0
let timer = null
let isPanning = false
let didPan = false
let panStart = { x: 0, y: 0 }
let panOrigin = { x: 0, y: 0 }
const touchStart = ref({ x: 0, y: 0 })
const touchDelta = ref(0)
const isSwiping = ref(false)

const current = computed(() => props.items[props.index])

const {
  infoLoading,
  infoNote,
  infoPeople,
  infoComments,
  commentDraft,
  commentSending,
  loadInfo,
  canDelete,
  submitComment,
  deleteComment,
} = useLightboxInfo(current)

// 首屏用 s1600（体积约为 2400 档的一半）保证秒开；老数据没有 1600 再往下降
const quickUrl = computed(() => {
  const m = current.value
  if (!m) return ''
  return mediaStore.bestThumbUrl(m, ['s1600', 's2400', 's800', 's400'])
})

// 原图到位后就用原图，否则继续用缩略图
const imageSrc = computed(() => hdUrl.value || quickUrl.value)

// 最大放大倍数不超过原图真实像素，避免"用 2400px 的画 6000px 的框"
const maxZoom = computed(() => {
  const w = current.value?.width || 0
  const base = baseWidth.value
  if (!w || !base) return 4
  return Math.max(1, Math.min(4, w / base))
})

// 底部缩略图条：以当前项为中心取 24 条，避免一次渲染上千张
const stripItems = computed(() => {
  const list = props.items
  if (list.length <= 24) return list
  const half = 12
  let start = props.index - half
  start = Math.max(0, Math.min(start, list.length - 24))
  return list.slice(start, start + 24)
})

watch(() => props.modelValue, (v) => {
  visible.value = v
  if (v) {
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    // 每次打开都从"照片占满"开始，信息面板由用户主动展开
    showInfo.value = false
    if (settingsStore.prefs.autoplay && props.items.length > 1) {
      slideshow.value = true
      startSlideshow()
    }
  } else {
    showInfo.value = false
    teardown()
  }
})

// 面板展开时切换照片，跟着换掉地点/人物/备注/留言
watch(() => current.value?.id, () => {
  if (showInfo.value) loadInfo()
})

onMounted(() => {
  if (visible.value) {
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    if (settingsStore.prefs.autoplay && props.items.length > 1) {
      slideshow.value = true
      startSlideshow()
    }
  }
})

onBeforeUnmount(() => {
  teardown()
  window.removeEventListener('keydown', onKey)
})

function teardown() {
  slideshow.value = false
  stopSlideshow()
  document.body.style.overflow = ''
  window.removeEventListener('keydown', onKey)
}

function onKey(e) {
  if (!visible.value) return
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  if (e.key === 'Escape') {
    close()
    return
  }
  // 焦点在视频控件上时保留原生播放/快进快捷键
  if (tag === 'VIDEO' && (e.key === ' ' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return
  if (e.key === 'ArrowLeft') prev()
  else if (e.key === 'ArrowRight') next()
  else if (e.key === ' ') { e.preventDefault(); toggleSlideshow() }
  else if (e.key === '+' || e.key === '=') zoomBy(0.3)
  else if (e.key === '-') zoomBy(-0.3)
  else if (e.key === '0') resetZoom()
  else if (e.key === 'i' || e.key === 'I') toggleInfo()
}

function prev() {
  if (props.index > 0) emit('update:index', props.index - 1)
}

function next() {
  if (props.index < props.items.length - 1) emit('update:index', props.index + 1)
}

function jumpTo(id) {
  const i = props.items.findIndex((m) => m.id === id)
  if (i >= 0) emit('update:index', i)
}

function close() {
  visible.value = false
  emit('update:modelValue', false)
  emit('close')
}

// 记录适配后的显示宽度：clientWidth 不含 transform，缩放前后都稳定
function onImageLoad(e) {
  const el = e?.target
  if (el && el.clientWidth) baseWidth.value = el.clientWidth
}

// 切换照片 / 关闭时重置高清与原图签名状态
watch(
  () => [props.index, props.modelValue, current.value?.id],
  () => {
    hdUrl.value = ''
    hdReady.value = false
    baseWidth.value = 0
    zoomLevel.value = 1
    panX.value = 0
    panY.value = 0
    if (props.modelValue && current.value?.mediaType === 'PHOTO') void loadHd()
  },
  { immediate: true },
)

// 后台把原图签好名、预加载完再替换 src；失败就安静地留在缩略图上
async function loadHd() {
  const media = current.value
  if (!media) return
  const token = ++hdToken
  try {
    await mediaStore.prefetchUrls([media], ['originalPath'])
    if (token !== hdToken) return
    const url = mediaStore.getMediaUrl(media.originalPath)
    if (!url) return
    // 已经是最清晰的一档就没必要再换
    if (url === quickUrl.value) {
      hdUrl.value = url
      hdReady.value = true
      return
    }
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (token !== hdToken) return
      hdUrl.value = url
      hdReady.value = true
    }
    img.src = url
  } catch {
    /* 原图不可用：保留缩略图 */
  }
}

function goDetail() {
  if (!current.value) return
  const id = current.value.id
  close()
  router.push(`/media/${id}`)
}

// 下载原图：先确保签名就绪，再取 blob 走同源 blob URL 触发保存，跨源也能真正落盘
async function downloadCurrent() {
  const media = current.value
  if (!media) return
  let url = mediaStore.getMediaUrl(media.originalPath)
  if (!url) {
    await mediaStore.prefetchUrls([media], ['originalPath'])
    url = mediaStore.getMediaUrl(media.originalPath)
  }
  if (!url) {
    toast.error('原图地址还没准备好，请稍后重试')
    return
  }
  await saveRemoteFile(url, media.filename)
}

function copyCurrentLink() {
  if (!current.value) return
  const url = `${window.location.origin}/media/${current.value.id}`
  navigator.clipboard.writeText(url).then(() => {
    toast.success('已复制详情链接')
  }).catch(() => {
    toast.error('复制失败，请手动复制地址栏')
  })
}

function toggleSlideshow() {
  slideshow.value = !slideshow.value
  if (slideshow.value) startSlideshow()
  else stopSlideshow()
}

function toggleInfo() {
  showInfo.value = !showInfo.value
  if (showInfo.value) loadInfo()
  else resetZoom()
}

function writeStory() {
  if (!current.value) return
  const id = current.value.id
  close()
  // 用 history.state 传参而不是 ?mediaId=：App.vue 的 router-view key 是 fullPath，
  // 带 query 跳转后一旦清掉 query 就会触发整页重挂，故事编辑框会被一起重置掉。
  router.push({ path: '/stories', state: { mediaId: id } })
}

function goPerson(personId) {
  if (!personId) return
  close()
  router.push(`/people/${personId}`)
}

// 收藏状态变更：向上抛，便于父页面在"只看收藏"等筛选下刷新列表
function onFavChange(val) {
  emit('favorite-change', { id: current.value?.id, isFavorite: val })
}

// 幻灯片：照片按固定时长翻页；视频等播完再翻页
// 视频兜底：自动播放被拦截或解码失败时，按视频时长（未知则 30 秒）超时翻页，避免永久卡住
const VIDEO_FALLBACK_MS = 30000

function clearSlideTimer() {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
}

function stopSlideshow() {
  clearSlideTimer()
}

// 进度条时长：照片固定 4 秒，视频取真实时长
const progressMs = computed(() => {
  if (current.value?.mediaType === 'VIDEO') {
    const sec = Number(current.value?.duration)
    return sec > 0 ? sec * 1000 : VIDEO_FALLBACK_MS
  }
  return SLIDESHOW_MS
})

function advanceSlide() {
  if (!slideshow.value) return
  if (props.index >= props.items.length - 1) {
    slideshow.value = false
    stopSlideshow()
    return
  }
  next()
}

function scheduleNext() {
  clearSlideTimer()
  if (!slideshow.value) return
  const item = current.value
  if (!item) return
  if (item.mediaType === 'VIDEO') {
    const sec = Number(item.duration)
    const wait = sec > 0 ? Math.min(sec * 1000 + 1500, 10 * 60 * 1000) : VIDEO_FALLBACK_MS
    timer = setTimeout(advanceSlide, wait)
    // 尝试自动播放；被浏览器拦截时交给上面的超时兜底
    setTimeout(() => {
      videoRef.value?.play?.().catch(() => {})
    }, 0)
  } else {
    timer = setTimeout(advanceSlide, SLIDESHOW_MS)
  }
}

function startSlideshow() {
  scheduleNext()
}

// 视频自然播放结束：立刻翻到下一张
function onVideoEnded() {
  if (!slideshow.value) return
  clearSlideTimer()
  advanceSlide()
}

// 视频加载/解码失败：不空等，按兜底时长继续
function onVideoError() {
  if (!slideshow.value) return
  clearSlideTimer()
  timer = setTimeout(advanceSlide, VIDEO_FALLBACK_MS)
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return ''
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

// ===== 图片缩放/平移 =====
function onImageClick() {
  if (didPan) {
    didPan = false
    return
  }
  if (zoomLevel.value > 1) {
    resetZoom()
    return
  }
  // 放大倍数不超过"原图像素 / 适配显示宽度"，否则只是把缩略图拉大，越放越糊
  const cap = maxZoom.value
  if (cap <= 1.05) {
    toast.info('这张已经是原始清晰度，不需要再放大')
    return
  }
  zoomLevel.value = Math.min(2.5, cap)
  panX.value = 0
  panY.value = 0
}

function onWheel(e) {
  if (!current.value || current.value.mediaType !== 'PHOTO') return
  e.preventDefault()
  const delta = e.deltaY > 0 ? -0.3 : 0.3
  zoomLevel.value = Math.max(1, Math.min(maxZoom.value, zoomLevel.value + delta))
  if (zoomLevel.value <= 1) resetZoom()
}

function onPointerDown(e) {
  if (zoomLevel.value <= 1) return
  isPanning = true
  didPan = false
  panOrigin = { x: e.clientX, y: e.clientY }
  panStart = { x: e.clientX - panX.value, y: e.clientY - panY.value }
  e.target.setPointerCapture?.(e.pointerId)
}

function onPointerMove(e) {
  if (!isPanning) return
  if (Math.hypot(e.clientX - panOrigin.x, e.clientY - panOrigin.y) > 4) {
    didPan = true
  }
  panX.value = e.clientX - panStart.x
  panY.value = e.clientY - panStart.y
}

function onPointerUp() {
  isPanning = false
}

function resetZoom() {
  zoomLevel.value = 1
  panX.value = 0
  panY.value = 0
}

// ===== 触摸滑动支持 =====
function onTouchStart(e) {
  if (e.touches.length === 1 && zoomLevel.value <= 1) {
    touchStart.value = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    isSwiping.value = true
    touchDelta.value = 0
  }
}

function onTouchMove(e) {
  if (!isSwiping.value || zoomLevel.value > 1) return
  if (e.touches.length === 1) {
    touchDelta.value = e.touches[0].clientX - touchStart.value.x
  }
}

function onTouchEnd() {
  if (!isSwiping.value) return
  const threshold = 50
  if (Math.abs(touchDelta.value) > threshold) {
    if (touchDelta.value > 0) prev()
    else next()
  }
  isSwiping.value = false
  touchDelta.value = 0
}

function zoomBy(delta) {
  if (!current.value || current.value.mediaType !== 'PHOTO') return
  zoomLevel.value = Math.max(1, Math.min(maxZoom.value, zoomLevel.value + delta))
  if (zoomLevel.value <= 1) resetZoom()
}

// 监听图片切换时重置缩放；幻灯片播放中则重新计时（视频会等播完）
watch(() => props.index, () => {
  resetZoom()
  if (slideshow.value) {
    nextTick(() => scheduleNext())
  }
})
</script>

<style scoped lang="scss">
.lightbox {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  background: rgba(20, 18, 16, 0.985);
  backdrop-filter: blur(6px);
  color: #f5f1ea;
}

/* ===== 顶栏 ===== */
.lb-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: $space-4 $space-6;
  flex-shrink: 0;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.3) 0%, transparent 100%);
}

.lb-counter {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.lb-index {
  font-size: $text-2xl;
  font-weight: 600;
}

.lb-total {
  font-size: $text-sm;
  opacity: 0.55;
}

.lb-actions {
  display: flex;
  gap: $space-2;
}

.lb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: $radius-full;
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: $transition;

  &:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.3);
  }

  &.active {
    background: var(--primary);
    border-color: var(--primary);
    color: #fff;
  }
}

/* 灯箱里的收藏按钮：深色底上的描边按钮 */
.lb-fav {
  border-color: rgba(255, 255, 255, 0.16);
  background: transparent;
  color: #f5f1ea;

  &:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.3);
  }

  &.filled {
    background: var(--primary);
    border-color: var(--primary);
    color: #fff;
  }
}

/* ===== 主视觉区 ===== */
.lb-main {
  flex: 1;
  display: flex;
  min-height: 0;
  gap: $space-4;
  padding-right: $space-4;
}

.lb-stage {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: $space-4;
  min-height: 0;
  padding: 0 $space-4;
  position: relative;
}

.lb-frame {
  margin: 0;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  animation: lb-in 0.35s $ease-out;
  transition: transform 0.15s ease-out;
}

.lb-frame.swiping-left {
  transform: translateX(-30px);
}

.lb-frame.swiping-right {
  transform: translateX(30px);
}

@keyframes lb-in {
  from { opacity: 0; transform: scale(0.96); }
  to { opacity: 1; transform: scale(1); }
}

.lb-image {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: $radius-sm;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
  transition: transform 0.15s ease-out;
  cursor: zoom-in;

  &.zoomed {
    cursor: grab;
    /* 不再放开 max-width：放大基于"适配后的显示尺寸"缩放，
       否则会按自然尺寸排版再乘倍数，小图被硬撑成几倍尺寸反而更糊 */
    will-change: transform;
  }

  &:active {
    cursor: grabbing;
  }
}

.lb-nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: $radius-full;
  background: rgba(255, 255, 255, 0.04);
  color: inherit;
  cursor: pointer;
  transition: $transition;

  &:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.12);
  }

  &:disabled {
    opacity: 0.25;
    cursor: default;
  }
}

/* 幻灯片进度条 */
.lb-progress {
  position: absolute;
  left: 0;
  bottom: -14px;
  height: 2px;
  width: 100%;
  background: var(--primary);
  transform-origin: left;
  animation: lb-progress var(--lb-dur, 4s) linear forwards;
}

@keyframes lb-progress {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

/* 缩放指示器 */
.zoom-badge {
  position: absolute;
  top: $space-3;
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 14px;
  background: rgba(28, 25, 22, 0.75);
  backdrop-filter: blur(6px);
  color: #fff;
  font-size: $text-xs;
  border-radius: $radius-full;
  cursor: pointer;
  user-select: none;
  z-index: 5;
  transition: opacity 0.2s;
}

/* ===== 底部信息 + 缩略图条 ===== */
.lb-bottom {
  flex-shrink: 0;
  padding: $space-4 $space-6 $space-5;
}

/* 信息抽屉展开后，日期/尺寸已在抽屉顶部展示，避免同一屏重复 */
.lightbox.info-open .lb-info {
  display: none;
}

.lb-info {
  display: flex;
  align-items: center;
  gap: $space-3;
  margin-bottom: $space-3;
  font-size: $text-sm;
}

.lb-date {
  font-size: $text-base;
}

.lb-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: $radius-full;
  font-size: $text-xs;
  opacity: 0.8;
}

.lb-meta {
  opacity: 0.45;
  font-size: $text-xs;
  letter-spacing: 0.04em;
}

.lb-strip {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 4px;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.2) transparent;

  &::-webkit-scrollbar { height: 4px; }
  &::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.2); border-radius: 2px; }
}

.lb-thumb {
  position: relative;
  width: 64px;
  height: 44px;
  flex-shrink: 0;
  padding: 0;
  border: 2px solid transparent;
  border-radius: $radius-sm;
  overflow: hidden;
  cursor: pointer;
  opacity: 0.42;
  transition: $transition;
  background: none;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.3s ease;
  }

  .strip-dur {
    position: absolute;
    bottom: 3px;
    right: 3px;
    padding: 1px 5px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font-size: 0.65rem;
    border-radius: 3px;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }

  &:hover {
    opacity: 0.8;
  }

  &.active {
    opacity: 1;
    border-color: var(--primary);
    box-shadow: 0 0 12px rgba(var(--primary-rgb), 0.4), inset 0 0 0 1px rgba(var(--primary-rgb), 0.2);

    img {
      transform: scale(1.05);
    }
  }
}

/* ===== 过渡 ===== */
.lb-enter-active,
.lb-leave-active {
  transition: opacity 0.25s $ease-out;
}

.lb-enter-from,
.lb-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .lb-top { padding: $space-3 $space-4; }
  .lb-bottom { padding: $space-3 $space-4 $space-4; }
  .lb-nav { width: 38px; height: 38px; }
  .lb-info { flex-wrap: wrap; gap: $space-2; }

  /* 移动端保留「查看详情」按钮，保证手机端可进入详情写备注、查看 AI 标签 */
  .lb-actions {
    gap: $space-1;

    .lb-btn {
      width: 34px;
      height: 34px;
    }
  }

  /* 手机上信息面板改成底部抽屉，只占下半屏，图片仍然看得到 */
  .lb-main {
    flex-direction: column;
    padding-right: 0;
  }

  /* 手机底部空间紧张：展开信息时整块底部条收起，关闭信息后仍可使用胶片条 */
  .lightbox.info-open .lb-bottom {
    display: none;
  }
}

@media (max-width: 380px) {
  .lb-top {
    padding: $space-2 $space-3;
  }

  .lb-actions .lb-btn {
    width: 32px;
    height: 32px;
  }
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

/* ===== 图片加载优化 ===== */
.lb-image {
  content-visibility: auto;
  contain-intrinsic-size: 800px 600px;
}
</style>
