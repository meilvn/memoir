<template>
  <div class="travel-city-page">
    <header class="city-head">
      <div class="head-copy">
        <router-link to="/travel-map" class="back-map-link">
          <AppIcon name="arrowLeft" :size="14" />
          <span>返回 3D 旅行地图</span>
        </router-link>
        <p class="eyebrow">{{ provinceLabel ? `${provinceLabel} · 旅行回忆` : 'Travel Memories · 城市足迹' }}</p>
        <h1 class="page-title serif">
          {{ cityName }}
          <span v-if="activeYear" class="title-year-pill">{{ activeYear }} 年</span>
        </h1>
        <p class="page-sub">
          <template v-if="items.length">
            共收录 <strong>{{ photoCount }}</strong> 张照片、<strong>{{ videoCount }}</strong> 段视频
            <template v-if="dateSpanText"> · {{ dateSpanText }}</template>
          </template>
          <template v-else-if="!loading">
            暂未找到标记在「{{ cityName }}」<template v-if="activeYear">（{{ activeYear }} 年）</template>的照片或视频
          </template>
        </p>
      </div>

      <div class="head-actions">
        <button
          v-if="activeYear"
          type="button"
          class="btn btn-secondary head-btn"
          @click="clearYearFilter"
        >
          <AppIcon name="calendar" :size="14" />
          <span>查看全部年份</span>
        </button>
        <router-link
          :to="{ path: '/gallery', query: { place: cityName } }"
          class="btn btn-secondary head-btn"
        >
          <AppIcon name="grid" :size="14" />
          <span>在画廊中管理</span>
        </router-link>
      </div>
    </header>

    <!-- 区县 / 具体地点分组筛选 -->
    <div v-if="districtOptions.length" class="district-bar" role="tablist" aria-label="按具体地点筛选">
      <button
        type="button"
        class="district-chip"
        :class="{ active: activeDistrict === '__ALL__' }"
        @click="activeDistrict = '__ALL__'"
      >
        全部地点 <span>{{ items.length }}</span>
      </button>
      <button
        v-for="d in districtOptions"
        :key="d.key"
        type="button"
        class="district-chip"
        :class="{ active: activeDistrict === d.key }"
        @click="activeDistrict = d.key"
      >
        {{ d.label }} <span>{{ d.count }}</span>
      </button>
    </div>

    <!-- 筛选与排序条 -->
    <div v-if="items.length" class="filter-bar">
      <div class="type-tabs" role="tablist" aria-label="按媒体类型筛选">
        <button
          type="button"
          class="type-tab"
          :class="{ active: activeType === 'ALL' }"
          @click="activeType = 'ALL'"
        >
          全部 <span>{{ items.length }}</span>
        </button>
        <button
          type="button"
          class="type-tab"
          :class="{ active: activeType === 'PHOTO' }"
          @click="activeType = 'PHOTO'"
        >
          <AppIcon name="image" :size="13" />照片 <span>{{ photoCount }}</span>
        </button>
        <button
          type="button"
          class="type-tab"
          :class="{ active: activeType === 'VIDEO' }"
          @click="activeType = 'VIDEO'"
        >
          <AppIcon name="film" :size="13" />视频 <span>{{ videoCount }}</span>
        </button>
      </div>

      <select v-model="sortBy" class="sort-select" aria-label="排序方式" @change="loadCityMedia">
        <option value="newest">最新拍摄优先</option>
        <option value="oldest">按旅行时间顺序</option>
      </select>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="city-grid">
      <SkeletonCard v-for="n in 8" :key="n" variant="default" height="220px" />
    </div>

    <!-- 照片与视频网格 -->
    <section v-else-if="filteredItems.length" class="city-grid">
      <article
        v-for="(item, idx) in filteredItems"
        :key="item.id"
        class="memory-card card"
        @click="openLightbox(idx)"
      >
        <div class="memory-media">
          <img
            :src="cardThumbSrc(item) || undefined"
            :alt="item.filename"
            loading="lazy"
            @error="onThumbError(item.id)"
          />
          <div v-if="item.mediaType === 'VIDEO'" class="video-play-overlay" aria-hidden="true">
            <span class="play-circle"><AppIcon name="play" :size="20" /></span>
            <span v-if="item.duration" class="dur-pill">{{ formatDuration(item.duration) }}</span>
          </div>
          <span v-if="item.isFavorite" class="fav-badge" aria-label="珍藏">
            <AppIcon name="heart" :size="12" />
          </span>
          <span class="type-pill">
            <AppIcon :name="item.mediaType === 'VIDEO' ? 'film' : 'image'" :size="11" />
            {{ item.mediaType === 'VIDEO' ? '视频' : '照片' }}
          </span>
          <span v-if="item.location?.district" class="district-pill">
            <AppIcon name="pin" :size="10" />
            {{ item.location.district }}
          </span>
        </div>

        <div class="memory-body">
          <div class="memory-meta">
            <span class="memory-date">{{ formatDate(item.takenAt || item.createdAt) }}</span>
            <router-link
              :to="`/media/${item.id}`"
              class="detail-link"
              @click.stop
            >
              详情 →
            </router-link>
          </div>
          <p v-if="item.sceneSummary" class="memory-summary">{{ item.sceneSummary }}</p>
        </div>
      </article>
    </section>

    <section v-else class="empty-wrap card">
      <EmptyMascot pose="book" color="peach"><AppIcon name="pin" :size="18" /></EmptyMascot>
      <p class="empty-title serif">还没有{{ activeType === 'VIDEO' ? '视频' : activeType === 'PHOTO' ? '照片' : '回忆' }}记录</p>
      <p class="empty-desc">
        <template v-if="items.length">切换上方的「全部」即可查看这座城市的其他回忆。</template>
        <template v-else>可以在画廊选中该趟旅行的照片或视频，批量补录地点为「{{ cityName }}」。</template>
      </p>
      <router-link to="/travel-map" class="btn btn-primary">返回 3D 旅行地图</router-link>
    </section>

    <Lightbox
      v-model="lightboxOpen"
      v-model:index="lightboxIndex"
      :items="filteredItems"
      @close="lightboxOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { mediaApi } from '@/api'
import { useMediaStore, PLACEHOLDER, VIDEO_PLACEHOLDER } from '@/stores/media'
import { useBreadcrumb } from '@/composables/useBreadcrumb'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'
import Lightbox from '@/components/Lightbox.vue'

const route = useRoute()
const router = useRouter()
const mediaStore = useMediaStore()
const toast = useToast()
const { setCrumbTitle } = useBreadcrumb()

const loading = ref(true)
const items = ref([])
const activeType = ref('ALL')
const activeDistrict = ref('__ALL__')
const sortBy = ref('newest')
const lightboxOpen = ref(false)
const lightboxIndex = ref(0)
const failedThumbs = ref(new Set())

const cityName = computed(() => String(route.params.city || '').trim())
const provinceLabel = computed(() => String(route.query.province || '').trim())
const activeYear = computed(() => {
  const n = Number(route.query.year)
  return Number.isInteger(n) && n >= 1900 ? n : null
})

const districtOptions = computed(() => {
  const map = new Map()
  let unlabeled = 0
  for (const m of items.value) {
    const d = String(m.location?.district || '').trim()
    if (d) {
      map.set(d, (map.get(d) || 0) + 1)
    } else {
      unlabeled += 1
    }
  }
  if (!map.size) return []
  const list = [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ key: name, label: name, count }))
  if (unlabeled > 0) {
    list.push({ key: '__NONE__', label: '未标注具体地点', count: unlabeled })
  }
  return list
})

const districtFiltered = computed(() => {
  if (activeDistrict.value === '__ALL__') return items.value
  if (activeDistrict.value === '__NONE__') {
    return items.value.filter((m) => !String(m.location?.district || '').trim())
  }
  return items.value.filter((m) => String(m.location?.district || '').trim() === activeDistrict.value)
})

const photoCount = computed(() => districtFiltered.value.filter((m) => m.mediaType !== 'VIDEO').length)
const videoCount = computed(() => districtFiltered.value.filter((m) => m.mediaType === 'VIDEO').length)

const filteredItems = computed(() => {
  if (activeType.value === 'ALL') return districtFiltered.value
  if (activeType.value === 'VIDEO') return districtFiltered.value.filter((m) => m.mediaType === 'VIDEO')
  return districtFiltered.value.filter((m) => m.mediaType !== 'VIDEO')
})

function cardThumbSrc(item) {
  if (failedThumbs.value.has(item.id)) {
    return item.mediaType === 'VIDEO' ? VIDEO_PLACEHOLDER : PLACEHOLDER
  }
  if (item.mediaType === 'VIDEO' && !item.thumbnails?.s400 && !item.thumbnailPath) {
    return VIDEO_PLACEHOLDER
  }
  return mediaStore.thumbUrl(item, 's400')
}

function onThumbError(id) {
  const next = new Set(failedThumbs.value)
  next.add(id)
  failedThumbs.value = next
}

function clearYearFilter() {
  const query = { ...route.query }
  delete query.year
  router.replace({ name: 'TravelCity', params: { city: cityName.value }, query })
}

const dateSpanText = computed(() => {
  const times = items.value
    .map((m) => new Date(m.takenAt || m.createdAt))
    .filter((d) => !Number.isNaN(d.getTime()))
    .sort((a, b) => a - b)
  if (!times.length) return ''
  const fmt = (d) => `${d.getFullYear()}年${d.getMonth() + 1}月`
  const a = fmt(times[0])
  const b = fmt(times[times.length - 1])
  return a === b ? a : `${a} — ${b}`
})

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

function formatDuration(sec) {
  const total = Math.max(0, Math.round(Number(sec) || 0))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function openLightbox(idx) {
  mediaStore.items = filteredItems.value
  lightboxIndex.value = idx
  lightboxOpen.value = true
}

async function loadCityMedia() {
  if (!cityName.value) return
  loading.value = true
  failedThumbs.value = new Set()
  try {
    setCrumbTitle(activeYear.value ? `${cityName.value} · ${activeYear.value}年` : cityName.value)
    const params = {
      place: cityName.value,
      sortBy: sortBy.value,
      page: 1,
      limit: 200,
    }
    if (activeYear.value) params.year = activeYear.value
    const data = await mediaApi.findAll(params)
    items.value = data?.items || []
    const presetDistrict = String(route.query.district || '').trim()
    if (presetDistrict && items.value.some((m) => String(m.location?.district || '').trim() === presetDistrict)) {
      activeDistrict.value = presetDistrict
    } else if (activeDistrict.value !== '__ALL__') {
      const validKeys = new Set(districtOptions.value.map((d) => d.key))
      if (!validKeys.has(activeDistrict.value)) activeDistrict.value = '__ALL__'
    }
    await mediaStore.prefetchUrls(items.value, ['thumbnailPath', 'originalPath'])
    const extraThumbs = items.value
      .flatMap((m) => [m.thumbnails?.s400, m.thumbnails?.s200, m.thumbnails?.s800])
      .filter(Boolean)
    if (extraThumbs.length) {
      await mediaStore.prefetchUrls(extraThumbs.map((p) => ({ p })), ['p'])
    }
  } catch {
    toast.error(`加载「${cityName.value}」旅行回忆失败`)
    items.value = []
  } finally {
    loading.value = false
  }
}

watch(
  () => [route.params.city, route.query.year],
  () => {
    activeType.value = 'ALL'
    activeDistrict.value = '__ALL__'
    loadCityMedia()
  },
)

onMounted(() => {
  loadCityMedia()
})
</script>

<style scoped lang="scss">
.travel-city-page {
  max-width: 1120px;
  margin: 0 auto;
  padding-bottom: $space-8;
}

.city-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: $space-4;
  flex-wrap: wrap;
  margin-bottom: $space-5;
  padding-bottom: $space-4;
  border-bottom: 1px solid var(--border);
}

.back-map-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: $text-xs;
  color: var(--primary-text);
  margin-bottom: $space-2;

  &:hover {
    text-decoration: underline;
  }
}

.eyebrow {
  font-size: $text-xs;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.page-title {
  font-size: $text-3xl;
  font-weight: 600;
  line-height: 1.2;
}

.page-sub {
  margin-top: 6px;
  font-size: $text-sm;
  color: var(--text-secondary);

  strong {
    color: var(--primary-text);
    font-weight: 600;
  }
}

.head-actions {
  display: flex;
  gap: $space-2;
}

.head-btn {
  min-height: 38px;
  padding: 8px 14px;
  line-height: 1.2;
  white-space: nowrap;
}

.filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  flex-wrap: wrap;
  margin-bottom: $space-5;
}

.type-tabs {
  display: inline-flex;
  gap: 6px;
  flex-wrap: wrap;
}

.type-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: $radius-full;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: $text-sm;
  font-weight: 500;

  span {
    font-size: $text-xs;
    opacity: 0.78;
  }

  &:hover {
    border-color: var(--primary);
    color: var(--primary-text);
  }

  &.active {
    background: var(--primary);
    border-color: var(--primary);
    color: #fff;
  }
}

.sort-select {
  padding: 7px 12px;
  border-radius: $radius-sm;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: $text-sm;
}

.city-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: $space-4;
}

.memory-card {
  padding: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: transform 0.2s $ease-out, border-color 0.2s $ease-out, box-shadow 0.2s $ease-out;

  &:hover {
    transform: translateY(-3px);
    border-color: var(--primary);
    box-shadow: $shadow-md;

    .memory-media img {
      transform: scale(1.04);
    }
  }
}

.memory-media {
  position: relative;
  aspect-ratio: 4 / 3;
  background: var(--bg-light);
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.35s $ease-out;
  }
}

.video-play-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(20, 15, 12, 0.24);
}

.play-circle {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(20, 15, 12, 0.68);
  border: 1.5px solid rgba(255, 255, 255, 0.85);
  color: #fff;
  display: grid;
  place-items: center;
  padding-left: 3px;
  backdrop-filter: blur(4px);
}

.dur-pill {
  position: absolute;
  right: 10px;
  bottom: 10px;
  padding: 2px 8px;
  border-radius: $radius-full;
  background: rgba(20, 15, 12, 0.72);
  color: #fff;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.fav-badge {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: rgba(24, 18, 15, 0.58);
  color: #f48c72;
  display: grid;
  place-items: center;
}

.type-pill {
  position: absolute;
  left: 10px;
  bottom: 10px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: $radius-full;
  background: rgba(24, 18, 15, 0.6);
  color: #fff;
  font-size: 11px;
}

.memory-body {
  padding: $space-3 $space-4;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.memory-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.memory-date {
  font-size: $text-xs;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.detail-link {
  font-size: $text-xs;
  color: var(--primary-text);
  font-weight: 500;

  &:hover {
    text-decoration: underline;
  }
}

.memory-summary {
  font-size: $text-sm;
  color: var(--text-secondary);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.empty-wrap {
  padding: $space-8 $space-5;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $space-3;
}

.empty-title {
  font-size: $text-xl;
  font-weight: 600;
}

.empty-desc {
  max-width: 400px;
  font-size: $text-sm;
  color: var(--text-muted);
}

.title-year-pill {
  display: inline-block;
  vertical-align: middle;
  margin-left: 8px;
  padding: 2px 10px;
  border-radius: $radius-full;
  background: $primary-soft;
  color: var(--primary-text);
  font-family: $font-sans;
  font-size: $text-xs;
  font-weight: 600;
}

.district-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: $space-4;
}

.district-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: $radius-full;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: $text-xs;
  cursor: pointer;
  transition: $transition-fast;

  span {
    padding: 0 6px;
    border-radius: $radius-full;
    background: var(--bg-light);
    color: var(--text-muted);
    font-size: 11px;
  }

  &:hover {
    border-color: var(--primary);
    color: var(--primary-text);
  }

  &.active {
    background: var(--primary);
    border-color: var(--primary);
    color: #fff;

    span {
      background: rgba(255, 255, 255, 0.22);
      color: #fff;
    }
  }
}

.district-pill {
  position: absolute;
  right: 10px;
  bottom: 10px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  border-radius: $radius-full;
  background: rgba(24, 18, 15, 0.64);
  color: #fce8c9;
  font-size: 11px;
  backdrop-filter: blur(4px);
  max-width: 60%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: $bp-mobile) {
  .travel-city-page {
    padding-bottom: calc(#{$space-6} + env(safe-area-inset-bottom));
  }

  .city-head {
    align-items: stretch;
    gap: $space-3;
    margin-bottom: $space-4;
    padding-bottom: $space-3;
  }

  .page-title {
    font-size: 30px;
  }

  .head-actions {
    display: flex;
    flex-wrap: wrap;
    width: 100%;
  }

  .head-btn {
    flex: 1 1 150px;
    min-height: 40px;
    justify-content: center;
    padding: 8px 10px;
    font-size: 12px;
  }

  .district-bar {
    flex-wrap: nowrap;
    overflow-x: auto;
    margin-bottom: $space-3;
    padding-bottom: 3px;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  .district-chip {
    flex: none;
    min-height: 34px;
    white-space: nowrap;
  }

  .filter-bar {
    flex-wrap: nowrap;
    align-items: center;
    gap: 8px;
    margin-bottom: $space-4;
  }

  .type-tabs {
    flex: 1;
    min-width: 0;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  .type-tab {
    flex: none;
    min-height: 36px;
    padding: 7px 11px;
    white-space: nowrap;
  }

  .sort-select {
    flex: none;
    width: 112px;
    min-height: 36px;
    padding: 7px 8px;
    font-size: 12px;
  }

  .city-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 9px;
  }

  .memory-media {
    aspect-ratio: 1 / 1;
  }

  .memory-body {
    padding: 8px 9px 9px;
    gap: 4px;
  }

  .memory-summary {
    display: none;
  }

  .memory-date,
  .detail-link {
    font-size: 10px;
  }

  .detail-link {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
  }

  .type-pill,
  .district-pill {
    padding: 3px 7px;
    font-size: 9px;
    max-width: 52%;
  }

  .play-circle {
    width: 38px;
    height: 38px;
  }
}

@media (max-width: 380px) {
  .type-tab {
    padding: 7px 9px;

    svg {
      display: none;
    }
  }

  .sort-select {
    width: 104px;
    font-size: 11px;
  }
}
</style>
