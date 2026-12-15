<template>
  <div class="timeline-page">
    <header class="page-head">
      <p class="eyebrow">Timeline</p>
      <h1 class="page-title serif">时光之旅</h1>
    </header>
    <div v-if="loading" class="timeline-loading">
      <div v-for="n in 3" :key="n" class="loading-year">
        <div class="skeleton skeleton-year" />
        <div class="loading-months">
          <div v-for="m in 2" :key="m" class="skeleton skeleton-month" />
        </div>
      </div>
    </div>

    <div v-else-if="timeline.length" class="timeline-container">
      <div v-for="group in timelineGroups" :key="group.year" class="timeline-year">
        <div class="year-header" v-focusable @click="toggleYear(group.year)">
          <span class="year-dot" :class="{ collapsed: !isYearExpanded(group.year) }"></span>
          <h2 class="year-title serif">{{ group.year }} 年</h2>
          <span class="year-count">{{ group.count }} 项</span>
          <span class="year-arrow" :class="{ open: isYearExpanded(group.year) }">
            <AppIcon name="chevronRight" :size="14" />
          </span>
        </div>
        <!-- 年份下的月份分组（年份收起时隐藏；按需懒加载该年媒体） -->
        <template v-if="isYearExpanded(group.year)">
          <div v-if="yearLoading[group.year]" class="loading-months year-inline-loading">
            <div v-for="m in 4" :key="m" class="skeleton skeleton-month" />
          </div>
          <div v-for="mg in group.months" v-else :key="mg.month" class="timeline-month">
            <div class="month-header">
              <span class="month-dot"></span>
              <h3 class="month-title">{{ mg.month }} 月</h3>
              <span class="month-count">{{ mg.items.length }} 项</span>
            </div>
            <div class="year-media">
              <div
                v-for="(media, i) in visibleItems(mg)"
                :key="media.id"
                class="timeline-media-item"
                :style="{ animationDelay: `${i * 30}ms` }"
                @click="openLightbox(media.id)"
              >
                <img :src="mediaStore.getMediaUrl(media.thumbnailPath)" :alt="media.filename" loading="lazy" />
                <span class="timeline-date">{{ formatShortDate(media.takenAt) }}</span>
                <span v-if="media.mediaType === 'VIDEO' && media.duration" class="tl-video-dur">
                  {{ formatDuration(media.duration) }}
                </span>
              </div>
            </div>
            <!-- 当月照片较多时折叠，点击展开全部 -->
            <div v-if="mg.items.length > COLLAPSED_COUNT" class="month-more">
              <button class="more-btn" @click="toggleMonth(mg.year, mg.month)">
                {{ isMonthExpanded(mg.year, mg.month) ? '收起' : `查看全部 ${mg.items.length} 项` }}
                <AppIcon :name="isMonthExpanded(mg.year, mg.month) ? 'chevronUp' : 'chevronDown'" :size="13" />
              </button>
            </div>
          </div>
        </template>
      </div>
    </div>
    <div v-else class="empty-state">
      <div class="empty-icon"><AppIcon name="clock" :size="26" /></div>
      <p>还没有回忆，快去上传吧！</p>
    </div>

    <Lightbox
      v-model="lightboxOpen"
      v-model:index="lightboxIndex"
      :items="loadedMedia"
      @close="lightboxOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useMediaStore } from '@/stores/media'
import { mediaApi } from '@/api'
import AppIcon from '@/components/AppIcon.vue'
import Lightbox from '@/components/Lightbox.vue'

const mediaStore = useMediaStore()
const route = useRoute()

const timeline = ref([])
// 按年份懒加载缓存：year -> Media[]
const yearMediaMap = ref({})
const yearLoading = ref({})
const expandedMonths = ref([])
const expandedYears = ref([])
const lightboxOpen = ref(false)
const lightboxIndex = ref(0)
const loading = ref(true)

// 每个月默认显示的张数，超出部分折叠，点击"查看全部"展开
const COLLAPSED_COUNT = 12

onMounted(async () => {
  loading.value = true
  try {
    timeline.value = await mediaStore.fetchTimeline()
    const want = Number(route.query.year)
    const initialYear = (want && timeline.value.some((t) => t.year === want))
      ? want
      : timeline.value[0]?.year
    if (initialYear) {
      expandedYears.value = [initialYear]
      await loadYearMedia(initialYear)
    }
  } finally {
    loading.value = false
  }
})

// 按年份懒加载，并批量预热缩略图/原图签名，避免一次性拉全库触发签名风暴
async function loadYearMedia(year) {
  if (!year || yearMediaMap.value[year] || yearLoading.value[year]) return
  yearLoading.value = { ...yearLoading.value, [year]: true }
  try {
    const list = []
    let page = 1
    while (true) {
      const data = await mediaApi.findAll({ year, page, limit: 100 })
      const chunk = data?.items || []
      list.push(...chunk)
      if (!data?.totalPages || page >= data.totalPages || !chunk.length) break
      page++
    }
    yearMediaMap.value = { ...yearMediaMap.value, [year]: list }
    await mediaStore.prefetchUrls(list, ['thumbnailPath', 'originalPath'])
  } catch {
    yearMediaMap.value = { ...yearMediaMap.value, [year]: [] }
  } finally {
    yearLoading.value = { ...yearLoading.value, [year]: false }
  }
}

// 已加载的全部媒体（按时间线年份顺序平铺，供灯箱连续浏览）
const loadedMedia = computed(() =>
  timeline.value.flatMap((t) => yearMediaMap.value[t.year] || []),
)

// 年份 → 月份 两级分组（月份倒序，最近的在前）
const timelineGroups = computed(() => {
  return timeline.value.map((item) => {
    const items = yearMediaMap.value[item.year] || []
    const months = [...new Set(items.map((m) => m.month))].sort((a, b) => b - a)
    return {
      year: item.year,
      count: item.count,
      months: months.map((mo) => ({
        year: item.year,
        month: mo,
        items: items.filter((m) => m.month === mo),
      })),
    }
  })
})

function monthKey(year, month) {
  return `${year}-${month}`
}

function isYearExpanded(year) {
  return expandedYears.value.includes(year)
}

function toggleYear(year) {
  const idx = expandedYears.value.indexOf(year)
  if (idx > -1) {
    expandedYears.value.splice(idx, 1)
  } else {
    expandedYears.value.push(year)
    loadYearMedia(year)
  }
}

function isMonthExpanded(year, month) {
  return expandedMonths.value.includes(monthKey(year, month))
}

function toggleMonth(year, month) {
  const key = monthKey(year, month)
  const idx = expandedMonths.value.indexOf(key)
  if (idx > -1) expandedMonths.value.splice(idx, 1)
  else expandedMonths.value.push(key)
}

// 当前该显示的图片：折叠时取前 COLLAPSED_COUNT 张
function visibleItems(mg) {
  return isMonthExpanded(mg.year, mg.month) ? mg.items : mg.items.slice(0, COLLAPSED_COUNT)
}

// 点击照片：打开灯箱（在已加载媒体列表里定位当前项，并同步 store 供详情页翻页）
function openLightbox(id) {
  const i = loadedMedia.value.findIndex((m) => m.id === id)
  if (i > -1) {
    mediaStore.items = loadedMedia.value
    lightboxIndex.value = i
    lightboxOpen.value = true
  }
}

function formatShortDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return ''
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
</script>

<style scoped lang="scss">
@keyframes shimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}

@keyframes fade-up {
  from {
    opacity: 0;
    transform: translateY(16px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.timeline-page {
  max-width: 900px;
  margin: 0 auto;
  padding: 0 0 $space-8;
}

.page-head {
  margin-bottom: $space-6;
  padding: $space-1 0 $space-5;
  border-bottom: 1px solid var(--border);
}

.eyebrow {
  font-size: $text-xs;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: $space-1;
}

.page-title {
  font-size: $text-3xl;
  font-weight: 600;
}

.timeline-container {
  // 统一的左侧轨道宽度与轴线中心，年/月节点都相对这两个变量定位，避免偏移量不一致
  --rail: 32px;
  --axis-x: 8px;

  position: relative;
  padding-left: var(--rail);

  &::before {
    content: '';
    position: absolute;
    left: var(--axis-x);
    top: 24px;
    bottom: 24px;
    width: 2px;
    transform: translateX(-50%);
    border-radius: 2px;
    background: linear-gradient(
      180deg,
      #d9ccbe 0%,
      #e7dfd5 78%,
      rgba(231, 223, 213, 0) 100%
    );
  }
}

.timeline-year {
  margin-bottom: $space-6;
  position: relative;
}

.year-header {
  display: flex;
  align-items: center;
  gap: $space-3;
  margin-bottom: $space-4;
  cursor: pointer;
  user-select: none;
  position: sticky;
  top: 64px;
  z-index: 10;
  background: var(--bg-warm);
  padding: $space-2 0;
  border-radius: $radius-sm;

  &:hover .year-title {
    color: var(--primary);
  }
}

.year-arrow {
  margin-left: auto;
  display: inline-flex;
  color: var(--text-muted);
  transition: transform 0.25s $ease-out;

  &.open {
    transform: rotate(90deg);
  }
}

.year-dot {
  position: absolute;
  left: calc(var(--axis-x) - var(--rail));
  top: 50%;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--primary);
  box-shadow: 0 0 0 5px rgba(var(--primary-rgb), 0.13);
  transform: translate(-50%, -50%);
  z-index: 1;
  transition: background 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;

  &.collapsed {
    width: 12px;
    height: 12px;
    background: var(--bg-warm);
    border: 2.5px solid var(--primary-light);
    box-shadow: none;
  }
}

.year-title {
  font-size: $text-2xl;
  font-weight: 600;
  transition: $transition-fast;
}

.year-count {
  font-size: $text-xs;
  color: var(--text-secondary);
  background: var(--bg-light);
  padding: 2px 12px;
  border-radius: $radius-full;
  letter-spacing: 0.04em;
}

/* ===== 月份分组 ===== */
.timeline-month {
  position: relative;
  margin-bottom: $space-5;

  &:last-child {
    margin-bottom: 0;
  }
}

.month-header {
  position: relative;
  display: flex;
  align-items: center;
  gap: $space-2;
  margin-bottom: $space-3;
}

.month-dot {
  position: absolute;
  left: calc(var(--axis-x) - var(--rail));
  top: 50%;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--bg-warm);
  border: 2.5px solid var(--primary);
  transform: translate(-50%, -50%);
  z-index: 1;
}

.month-title {
  font-size: $text-base;
  font-weight: 600;
  color: var(--text-secondary);
}

.month-count {
  font-size: $text-xs;
  color: var(--text-muted);
  background: var(--bg-light);
  padding: 1px 10px;
  border-radius: $radius-full;
}

/* 月份照片较多时的展开/收起 */
.month-more {
  margin-top: $space-3;
}

.more-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: $text-sm;
  font-family: inherit;
  padding: 6px $space-4;
  border-radius: $radius-full;
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    border-color: var(--primary);
    color: var(--primary);
    background: $primary-soft;
  }
}

.year-media {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: $space-3;
}

.timeline-media-item {
  border-radius: $radius-sm;
  overflow: hidden;
  cursor: pointer;
  position: relative;
  aspect-ratio: 1;
  border: 1px solid var(--border);
  background: var(--bg-light);
  animation: fade-up 0.5s $ease-out both;
  transition: box-shadow 0.3s ease, border-color 0.3s ease;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.5s $ease-out;
  }

  &:hover {
    border-color: var(--border-strong);
    box-shadow: $shadow-md;

    img {
      transform: scale(1.06);
    }
  }
}

.tl-video-dur {
  position: absolute;
  bottom: $space-1;
  right: $space-1;
  padding: 2px 7px;
  background: rgba(0, 0, 0, 0.65);
  color: #fff;
  font-size: 0.7rem;
  border-radius: 4px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}

.timeline-date {
  position: absolute;
  bottom: $space-1;
  left: $space-1;
  background: rgba(28, 25, 22, 0.62);
  color: #fff;
  font-size: 0.65rem;
  padding: 2px 7px;
  border-radius: $radius-sm;
  letter-spacing: 0.04em;
}

.empty-state {
  text-align: center;
  padding: $space-8 $space-5;
  color: var(--text-secondary);

  p {
    margin-top: $space-4;
  }
}

.empty-icon {
  color: var(--text-muted);
}

/* ===== 加载骨架 ===== */
.timeline-loading {
  display: flex;
  flex-direction: column;
  gap: $space-5;
  padding-left: 32px;
}

.loading-year {
  display: flex;
  flex-direction: column;
  gap: $space-3;
}

.loading-months {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: $space-3;
}

.year-inline-loading {
  margin-bottom: $space-4;
}

.skeleton-year,
.skeleton-month {
  background: linear-gradient(90deg, var(--bg-light) 25%, color-mix(in srgb, var(--bg-light) 84%, var(--text-muted)) 50%, var(--bg-light) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
  border-radius: $radius-sm;
}

.skeleton-year {
  height: 36px;
  width: 160px;
}

.skeleton-month {
  height: 140px;
}

/* 平板 641–1024：媒体墙 4 列 */
@media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-tablet) {
  .year-media,
  .loading-months {
    grid-template-columns: repeat(4, 1fr);
  }
}

/* 手机 ≤640：媒体墙 3 列 */
@media (max-width: $bp-mobile) {
  .timeline-page {
    padding: $space-5 $space-4 $space-6;
  }

  .timeline-container {
    --rail: 26px;
    --axis-x: 7px;
  }

  .timeline-loading {
    padding-left: 26px;
  }

  .year-media,
  .loading-months {
    grid-template-columns: repeat(3, 1fr);
  }
}
</style>
