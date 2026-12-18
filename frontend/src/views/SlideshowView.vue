<template>
  <div
    class="slideshow-stage"
    :class="{ 'hud-hidden': !hudVisible && !castOpen }"
    @mousemove="wakeHud"
    @click="wakeHud"
    @touchstart.passive="wakeHud"
  >
    <!-- 加载中 -->
    <div v-if="loading" class="stage-state">
      <div class="stage-spinner" />
      <p class="serif">正在准备客厅放映室…</p>
    </div>

    <!-- 空状态 -->
    <div v-else-if="!items.length" class="stage-state">
      <AppIcon name="tv" :size="40" />
      <h2 class="serif">当前片单里还没有可放映的照片</h2>
      <p class="stage-sub">可以切换其他片单，或先去上传几张家庭照片吧</p>
      <div class="stage-empty-actions">
        <button v-if="source !== 'all'" type="button" class="hud-btn primary" @click="switchSource('all')">
          放映全部照片
        </button>
        <button type="button" class="hud-btn" @click="exitSlideshow">返回</button>
      </div>
    </div>

    <!-- 影院放映主画面 -->
    <template v-else>
      <!-- 环境光模糊背板：消除竖屏照片在 16:9 电视上的生硬黑边 -->
      <div class="ambient-layer" aria-hidden="true">
        <img
          v-if="currentPhotoUrl"
          :key="`bg-${currentItem.id}`"
          :src="currentPhotoUrl"
          alt=""
          class="ambient-img"
        />
      </div>

      <!-- 主画面（柔和淡入淡出 + 轻缓 Ken Burns 推镜） -->
      <div class="photo-layer" @dblclick="toggleFullscreen">
        <transition name="cinema-fade" mode="out-in">
          <img
            v-if="currentItem"
            :key="currentItem.id"
            :src="currentPhotoUrl"
            :alt="currentItem.filename"
            class="cinema-img"
            :class="{ 'ken-burns': playing && settingsStore.prefs.animations }"
            :style="{ '--slide-dur': `${intervalSec}s` }"
          />
        </transition>
      </div>

      <!-- 底部电影字幕渐层：3 米外电视端清晰可读 -->
      <div class="caption-scrim" aria-live="polite">
        <div class="caption-inner">
          <div class="caption-meta">
            <span class="caption-date serif">{{ formatDate(currentItem?.takenAt) }}</span>
            <span v-if="currentPlace" class="caption-place">
              <AppIcon name="pin" :size="14" />{{ currentPlace }}
            </span>
            <span v-if="currentMood" class="caption-mood">{{ currentMood }}</span>
          </div>
          <p v-if="currentCaption" class="caption-text">{{ currentCaption }}</p>
        </div>
      </div>

      <!-- 顶部自动隐藏控栏 -->
      <header class="hud-top" @click.stop>
        <div class="hud-left">
          <button type="button" class="hud-btn" @click="exitSlideshow">
            <AppIcon name="arrowLeft" :size="16" />
            <span>退出</span>
          </button>
          <span class="source-badge serif">{{ sourceTitle }}</span>
        </div>

        <div class="hud-controls">
          <select
            v-model="source"
            class="hud-select"
            aria-label="切换放映片单"
            @change="onSourceSelect"
          >
            <option value="favorites">珍藏精选</option>
            <option value="all">全部照片</option>
            <option value="otd">历史上的今天</option>
            <option v-if="albumId" value="album">当前相册</option>
            <option v-if="yearParam" value="year">{{ yearParam }} 年回忆</option>
            <option v-if="personId" value="person">当前家人</option>
            <option v-if="milestoneId" value="milestone">当前纪念日</option>
          </select>

          <select
            v-model.number="intervalSec"
            class="hud-select"
            aria-label="切换播放节奏"
            @change="restartTimer"
          >
            <option :value="5">5 秒 / 张</option>
            <option :value="8">8 秒 / 张</option>
            <option :value="12">12 秒 / 张</option>
            <option :value="20">20 秒 / 张</option>
          </select>

          <button
            type="button"
            class="hud-btn"
            :class="{ active: shuffled }"
            :title="shuffled ? '已开启随机漫步' : '切换随机播放'"
            @click="toggleShuffle"
          >
            <AppIcon name="shuffle" :size="15" />
            <span class="hide-sm">{{ shuffled ? '随机中' : '顺序' }}</span>
          </button>

          <button type="button" class="hud-btn" title="电视投屏指南" @click="castOpen = true">
            <AppIcon name="cast" :size="15" />
            <span class="hide-sm">投屏指南</span>
          </button>

          <button
            type="button"
            class="hud-btn"
            :title="isFullscreen ? '退出全屏 (F)' : '进入全屏 (F)'"
            @click="toggleFullscreen"
          >
            <AppIcon :name="isFullscreen ? 'minimize' : 'maximize'" :size="15" />
            <span class="hide-sm">{{ isFullscreen ? '退出全屏' : '全屏' }}</span>
          </button>
        </div>
      </header>

      <!-- 底部自动隐藏播放控栏 -->
      <footer class="hud-bottom" @click.stop>
        <div class="play-controls">
          <button type="button" class="hud-icon-btn" aria-label="上一张" @click="prevSlide">
            <AppIcon name="chevronLeft" :size="20" />
          </button>
          <button
            type="button"
            class="hud-icon-btn primary"
            :aria-label="playing ? '暂停放映' : '继续放映'"
            @click="togglePlay"
          >
            <AppIcon :name="playing ? 'pause' : 'play'" :size="20" />
          </button>
          <button type="button" class="hud-icon-btn" aria-label="下一张" @click="nextSlide">
            <AppIcon name="chevronRight" :size="20" />
          </button>
        </div>

        <span class="hud-counter">{{ currentIndex + 1 }} / {{ items.length }}</span>
        <span class="hud-keys hide-sm">遥控器/方向键切图 · 空格暂停 · F 全屏</span>
      </footer>

      <!-- 底边极细进度条 -->
      <div class="progress-rail" aria-hidden="true">
        <div
          v-if="playing"
          :key="`prog-${currentItem.id}-${timerEpoch}`"
          class="progress-bar"
          :style="{ animationDuration: `${intervalSec}s` }"
        />
      </div>
    </template>

    <!-- 电视投屏指南弹窗 -->
    <transition name="cinema-fade">
      <div v-if="castOpen" class="cast-backdrop" role="dialog" aria-modal="true" @mousedown.self="castOpen = false">
        <div class="cast-modal">
          <div class="cast-head">
            <h3 class="serif"><AppIcon name="tv" :size="18" /> 如何投影到客厅电视</h3>
            <button type="button" class="cast-close" aria-label="关闭" @click="castOpen = false">
              <AppIcon name="close" :size="16" />
            </button>
          </div>

          <div class="cast-url-box">
            <p class="cast-url-label">当前放映室地址（局域网同一 Wi-Fi 下可用）</p>
            <div class="cast-url-row">
              <code class="cast-url">{{ currentUrl }}</code>
              <button type="button" class="hud-btn primary" @click="copyCastUrl">
                <AppIcon name="copy" :size="14" />复制
              </button>
            </div>
          </div>

          <ol class="cast-methods">
            <li>
              <strong>方式一：电视浏览器直连（推荐，画质最清）</strong>
              <p>确保电视与电脑/服务器在同一 Wi-Fi，打开智能电视或电视盒子自带浏览器，访问上方局域网地址即可。支持电视遥控器方向键切图、确认键暂停。</p>
            </li>
            <li>
              <strong>方式二：手机无线投屏（最顺手）</strong>
              <p>手机浏览器打开上方链接并横屏点击「全屏」，再用 iPhone「控制中心 → 屏幕镜像（AirPlay）」或安卓「无线投屏 / 乐播投屏」投到电视即可。</p>
            </li>
            <li>
              <strong>方式三：电脑 HDMI / Chrome 投射（零延迟）</strong>
              <p>笔记本用 HDMI 线直连电视，或在 Chrome 浏览器右上角选「投射（Cast）→ 投射标签页」，按 <code>F</code> 键进入无损全屏放映。</p>
            </li>
          </ol>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { mediaApi, notesApi, albumsApi, peopleApi, milestonesApi } from '@/api'
import { useMediaStore } from '@/stores/media'
import { useSettingsStore } from '@/stores/settings'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'
import AppIcon from '@/components/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const mediaStore = useMediaStore()
const settingsStore = useSettingsStore()

const loading = ref(true)
const rawItems = ref([])
const items = ref([])
const currentIndex = ref(0)
const playing = ref(true)
const shuffled = ref(route.query.shuffle === '1')
const intervalSec = ref(Number(route.query.interval) || 8)
const source = ref(String(route.query.source || 'favorites'))
const albumId = ref(String(route.query.albumId || ''))
const albumName = ref('')
const personId = ref(String(route.query.personId || ''))
const personName = ref('')
const milestoneId = ref(String(route.query.milestoneId || ''))
const milestoneTitle = ref('')
const yearParam = ref(route.query.year ? Number(route.query.year) : null)

const hudVisible = ref(true)
const castOpen = ref(false)
const isFullscreen = ref(false)
const timerEpoch = ref(0)
const noteCache = ref(new Map())

let slideTimer = null
let hudTimer = null
let wakeLock = null

const currentUrl = computed(() => (typeof window !== 'undefined' ? window.location.href : ''))

const currentItem = computed(() => items.value[currentIndex.value] || null)

const currentPhotoUrl = computed(() => {
  const m = currentItem.value
  if (!m) return ''
  // 大屏优先 1600px 高清缩略图或原图
  return mediaStore.getMediaUrl(m.thumbnails?.s1600 || m.originalPath || m.thumbnailPath)
})

const currentPlace = computed(() => {
  const loc = currentItem.value?.location
  if (!loc) return ''
  return [loc.city, loc.country].filter(Boolean).join(' · ')
})

const currentNote = computed(() => {
  const id = currentItem.value?.id
  return id ? noteCache.value.get(id) : null
})

const currentMood = computed(() => currentNote.value?.mood || '')

const currentCaption = computed(() => {
  const noteText = currentNote.value?.content?.trim()
  if (noteText) return noteText.length > 140 ? `${noteText.slice(0, 140)}…` : noteText
  return currentItem.value?.sceneSummary || ''
})

const sourceTitle = computed(() => {
  if (source.value === 'album') return albumName.value ? `相册 · ${albumName.value}` : '相册放映'
  if (source.value === 'person') return personName.value ? `家人 · ${personName.value}` : '家人照片放映'
  if (source.value === 'milestone') return milestoneTitle.value ? `纪念日 · ${milestoneTitle.value}` : '纪念日放映'
  if (source.value === 'year' && yearParam.value) return `${yearParam.value} 年度回忆`
  if (source.value === 'otd') return '历史上的今天'
  if (source.value === 'all') return '全部家庭回忆'
  return '珍藏精选'
})

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

function shuffleList(arr) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function applyOrder() {
  items.value = shuffled.value ? shuffleList(rawItems.value) : [...rawItems.value]
  currentIndex.value = 0
}

async function fetchNoteFor(mediaId) {
  if (!mediaId || noteCache.value.has(mediaId)) return
  try {
    const n = await notesApi.findByMedia(mediaId)
    noteCache.value.set(mediaId, n || null)
    // 触发浅响应式刷新
    noteCache.value = new Map(noteCache.value)
  } catch {
    noteCache.value.set(mediaId, null)
  }
}

async function preloadAround(idx) {
  if (!items.value.length) return
  const targets = [
    items.value[idx],
    items.value[(idx + 1) % items.value.length],
    items.value[(idx + 2) % items.value.length],
  ].filter(Boolean)

  const paths = []
  for (const m of targets) {
    if (m.thumbnails?.s1600) paths.push(m.thumbnails.s1600)
    if (m.originalPath) paths.push(m.originalPath)
    if (m.thumbnailPath) paths.push(m.thumbnailPath)
  }
  if (paths.length) await prefetchSignedUrls([...new Set(paths)])
  if (items.value[idx]?.id) fetchNoteFor(items.value[idx].id)
}

async function loadSlides() {
  loading.value = true
  clearSlideTimer()
  try {
    let list = []
    if (source.value === 'album' && albumId.value) {
      const [al, res] = await Promise.all([
        albumsApi.findOne(albumId.value).catch(() => null),
        mediaApi.findAll({ albumId: albumId.value, mediaType: 'PHOTO', limit: 200 }),
      ])
      albumName.value = al?.name || ''
      list = res?.items || []
    } else if (source.value === 'person' && personId.value) {
      const res = await peopleApi.getOne(personId.value)
      personName.value = res?.person?.name || '家人'
      list = (res?.items || []).filter((m) => m.mediaType === 'PHOTO')
    } else if (source.value === 'milestone' && milestoneId.value) {
      const res = await milestonesApi.findMedia(milestoneId.value)
      milestoneTitle.value = res?.milestone?.title || '纪念日'
      list = (res?.items || []).filter((m) => m.mediaType === 'PHOTO')
    } else if (source.value === 'year' && yearParam.value) {
      const res = await mediaApi.findAll({ year: yearParam.value, mediaType: 'PHOTO', limit: 200 })
      list = res?.items || []
    } else if (source.value === 'otd') {
      const res = await mediaApi.getOnThisDay()
      const arr = Array.isArray(res) ? res : (res?.items || [])
      list = arr.filter((m) => m.mediaType === 'PHOTO')
    } else if (source.value === 'favorites') {
      const res = await mediaApi.findAll({ favorite: true, mediaType: 'PHOTO', limit: 200 })
      list = res?.items || []
      // 若还没有收藏，自动兜底到全部照片，保证客厅放映不冷场
      if (!list.length) {
        source.value = 'all'
        const fallback = await mediaApi.findAll({ mediaType: 'PHOTO', limit: 200 })
        list = fallback?.items || []
      }
    } else {
      const res = await mediaApi.findAll({ mediaType: 'PHOTO', limit: 200 })
      list = res?.items || []
    }

    rawItems.value = list
    applyOrder()
    if (items.value.length) {
      await preloadAround(0)
      restartTimer()
      acquireWakeLock()
    }
  } catch {
    toast.error('加载放映片单失败')
    rawItems.value = []
    items.value = []
  } finally {
    loading.value = false
  }
}

function clearSlideTimer() {
  if (slideTimer) {
    clearTimeout(slideTimer)
    slideTimer = null
  }
}

function restartTimer() {
  clearSlideTimer()
  timerEpoch.value++
  if (!playing.value || items.value.length <= 1) return
  slideTimer = setTimeout(() => {
    nextSlide()
  }, intervalSec.value * 1000)
}

function nextSlide() {
  if (!items.value.length) return
  currentIndex.value = (currentIndex.value + 1) % items.value.length
  preloadAround(currentIndex.value)
  restartTimer()
}

function prevSlide() {
  if (!items.value.length) return
  currentIndex.value = (currentIndex.value - 1 + items.value.length) % items.value.length
  preloadAround(currentIndex.value)
  restartTimer()
}

function togglePlay() {
  playing.value = !playing.value
  if (playing.value) {
    restartTimer()
    acquireWakeLock()
  } else {
    clearSlideTimer()
    releaseWakeLock()
  }
}

function toggleShuffle() {
  shuffled.value = !shuffled.value
  applyOrder()
  preloadAround(0)
  restartTimer()
}

function switchSource(next) {
  source.value = next
  loadSlides()
}

function onSourceSelect() {
  loadSlides()
}

function wakeHud() {
  hudVisible.value = true
  if (hudTimer) clearTimeout(hudTimer)
  hudTimer = setTimeout(() => {
    if (playing.value && !castOpen.value) hudVisible.value = false
  }, 3500)
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen()
    } else {
      await document.exitFullscreen()
    }
  } catch {
    // 浏览器不支持或被拦截时静默降级
  }
}

function onFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement)
}

async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen')
      wakeLock.addEventListener('release', () => { wakeLock = null })
    }
  } catch {
    // 非 HTTPS 或不支持时静默忽略
  }
}

async function releaseWakeLock() {
  try {
    if (wakeLock) {
      await wakeLock.release()
      wakeLock = null
    }
  } catch {
    wakeLock = null
  }
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible' && playing.value) {
    acquireWakeLock()
  }
}

function exitSlideshow() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {})
  }
  if (window.history.length > 1) router.back()
  else router.push('/')
}

function copyCastUrl() {
  navigator.clipboard.writeText(currentUrl.value)
    .then(() => toast.success('放映室地址已复制'))
    .catch(() => toast.error('复制失败，请手动复制地址'))
}

function onKeydown(e) {
  wakeHud()
  if (e.key === 'Escape') {
    if (castOpen.value) {
      castOpen.value = false
      return
    }
    exitSlideshow()
    return
  }
  if (castOpen.value) return
  if (e.key === 'ArrowRight') {
    e.preventDefault()
    nextSlide()
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    prevSlide()
  } else if (e.key === ' ' || e.key === 'Enter') {
    if (document.activeElement?.tagName === 'BUTTON' || document.activeElement?.tagName === 'SELECT') return
    e.preventDefault()
    togglePlay()
  } else if (e.key.toLowerCase() === 'f') {
    e.preventDefault()
    toggleFullscreen()
  }
}

watch(castOpen, (open) => {
  if (open) {
    hudVisible.value = true
  } else {
    wakeHud()
  }
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  document.addEventListener('visibilitychange', onVisibilityChange)
  wakeHud()
  loadSlides()
})

onBeforeUnmount(() => {
  clearSlideTimer()
  if (hudTimer) clearTimeout(hudTimer)
  releaseWakeLock()
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<style scoped lang="scss">
.slideshow-stage {
  position: fixed;
  inset: 0;
  z-index: 900;
  background: #120f0d;
  color: #f7f2eb;
  overflow: hidden;
  user-select: none;

  &.hud-hidden {
    cursor: none;

    .hud-top,
    .hud-bottom {
      opacity: 0;
      pointer-events: none;
    }
  }
}

.stage-state {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $space-4;
  text-align: center;
  padding: $space-6;
  color: #e8e0d6;
}

.stage-sub {
  font-size: $text-sm;
  color: rgba(247, 242, 235, 0.65);
}

.stage-empty-actions {
  display: flex;
  gap: $space-3;
}

.stage-spinner {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.16);
  border-top-color: #d9825e;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.ambient-layer {
  position: absolute;
  inset: -40px;
  z-index: 1;
  overflow: hidden;
}

.ambient-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(44px) saturate(1.15) brightness(0.42);
  transform: scale(1.12);
  transition: opacity 0.9s ease;
}

.photo-layer {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 32px;
}

.cinema-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
  will-change: transform, opacity;

  &.ken-burns {
    animation: ken-burns-drift var(--slide-dur, 8s) linear forwards;
  }
}

@keyframes ken-burns-drift {
  from { transform: scale(1); }
  to { transform: scale(1.045); }
}

@media (prefers-reduced-motion: reduce) {
  .cinema-img.ken-burns {
    animation: none;
  }
}

.cinema-fade-enter-active,
.cinema-fade-leave-active {
  transition: opacity 0.65s ease;
}
.cinema-fade-enter-from,
.cinema-fade-leave-to {
  opacity: 0;
}

.caption-scrim {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  padding: 64px 48px 94px;
  background: linear-gradient(to top, rgba(16, 12, 10, 0.88) 0%, rgba(16, 12, 10, 0.44) 55%, transparent 100%);
  pointer-events: none;
}

.caption-inner {
  max-width: 760px;
}

.caption-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 8px;
}

.caption-date {
  font-size: clamp(1.35rem, 2.6vw, 2.2rem);
  font-weight: 600;
  letter-spacing: 0.02em;
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.65);
}

.caption-place {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 12px;
  border-radius: $radius-full;
  background: rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(8px);
  font-size: clamp(0.8rem, 1.1vw, 1rem);
  color: #f7f2eb;
}

.caption-mood {
  font-size: 1.3rem;
}

.caption-text {
  font-size: clamp(0.95rem, 1.45vw, 1.25rem);
  line-height: 1.65;
  color: rgba(247, 242, 235, 0.92);
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.65);
}

.hud-top,
.hud-bottom {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  padding: 18px 28px;
  transition: opacity 0.35s ease;
}

.hud-top {
  top: 0;
  background: linear-gradient(to bottom, rgba(16, 12, 10, 0.72), transparent);
}

.hud-bottom {
  bottom: 6px;
}

.hud-left,
.hud-controls,
.play-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.source-badge {
  font-size: $text-base;
  font-weight: 500;
  color: rgba(247, 242, 235, 0.92);
  margin-left: 6px;
}

.hud-btn,
.hud-select {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 12px;
  border-radius: $radius-full;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(24, 19, 16, 0.62);
  backdrop-filter: blur(10px);
  color: #f7f2eb;
  font-size: $text-xs;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.16);
    border-color: rgba(255, 255, 255, 0.32);
  }

  &.active,
  &.primary {
    background: #c96f4a;
    border-color: #c96f4a;
    color: #fff;
  }
}

.hud-select option {
  background: #1f1b18;
  color: #f7f2eb;
}

.hud-icon-btn {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(24, 19, 16, 0.65);
  backdrop-filter: blur(10px);
  color: #f7f2eb;
  display: grid;
  place-items: center;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.2);
  }

  &.primary {
    width: 48px;
    height: 48px;
    background: #c96f4a;
    border-color: #c96f4a;
  }
}

.hud-counter {
  font-size: $text-sm;
  font-variant-numeric: tabular-nums;
  color: rgba(247, 242, 235, 0.85);
}

.hud-keys {
  font-size: $text-xs;
  color: rgba(247, 242, 235, 0.56);
}

.progress-rail {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  z-index: 6;
  background: rgba(255, 255, 255, 0.1);
}

.progress-bar {
  height: 100%;
  width: 100%;
  background: #d9825e;
  transform-origin: left center;
  animation: slide-progress linear forwards;
}

@keyframes slide-progress {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

/* ===== 投屏指引弹窗 ===== */
.cast-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(12, 9, 8, 0.72);
  backdrop-filter: blur(8px);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  padding: $space-4;
}

.cast-modal {
  width: 100%;
  min-width: 0;
  max-width: min(560px, 100%);
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  box-sizing: border-box;
  background: #231e1a;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: $radius-lg;
  padding: $space-5;
  color: #f7f2eb;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
}

.cast-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: $space-4;

  h3 {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    font-size: $text-lg;
    font-weight: 600;
  }
}

.cast-close {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  color: #f7f2eb;
  display: grid;
  place-items: center;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.18);
  }
}

.cast-url-box {
  min-width: 0;
  padding: $space-3;
  border-radius: $radius-md;
  background: rgba(0, 0, 0, 0.28);
  border: 1px solid rgba(255, 255, 255, 0.1);
  margin-bottom: $space-4;
}

.cast-url-label {
  font-size: $text-xs;
  color: rgba(247, 242, 235, 0.65);
  margin-bottom: 8px;
}

.cast-url-row {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;

  .hud-btn {
    flex-shrink: 0;
  }
}

.cast-url {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: $text-xs;
  color: #e9b197;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
}

.cast-methods {
  min-width: 0;
  padding-left: 18px;
  overflow-wrap: anywhere;
  display: flex;
  flex-direction: column;
  gap: $space-3;

  li {
    strong {
      display: block;
      font-size: $text-sm;
      color: #f7f2eb;
      margin-bottom: 3px;
    }

    p {
      font-size: $text-xs;
      line-height: 1.65;
      color: rgba(247, 242, 235, 0.74);
    }

    code {
      padding: 1px 5px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.12);
    }
  }
}

@media (max-width: $bp-mobile) {
  .photo-layer {
    padding: 12px;
  }

  .caption-scrim {
    padding: 40px 20px 96px;
  }

  .hud-top,
  .hud-bottom {
    padding: 12px 14px;
  }

  .hide-sm {
    display: none;
  }
}
</style>
