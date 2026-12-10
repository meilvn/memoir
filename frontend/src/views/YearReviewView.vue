<template>
  <div ref="pageRef" class="year-review-page">
    <div v-if="review.summary.total > 0" class="print-masthead print-only" aria-hidden="true">
      <span class="print-masthead-brand">FAMILY MEMOIR · 家庭年鉴</span>
      <span>{{ review.year }} ANNUAL EDITION</span>
    </div>

    <header class="review-head">
      <div class="head-copy">
        <p class="eyebrow">Year in Review · 年度画报</p>
        <h1 class="page-title serif">{{ activeYear }} 年度回忆报告</h1>
        <p class="page-sub">翻阅这一年里被镜头留住的光影、故事与足迹</p>
      </div>

      <div class="head-right no-print">
        <div v-if="review.availableYears.length" class="year-pills" role="tablist" aria-label="选择年份">
          <button
            v-for="y in review.availableYears"
            :key="y"
            type="button"
            class="year-pill"
            :class="{ active: y === activeYear }"
            role="tab"
            :aria-selected="y === activeYear"
            @click="selectYear(y)"
          >
            {{ y }}
          </button>
        </div>
        <div v-if="review.summary.total > 0" class="head-actions">
          <button
            type="button"
            class="btn btn-secondary head-action-btn"
            :disabled="printing"
            @click="handlePrint"
          >
            <AppIcon name="printer" :size="15" />
            <span>{{ printing ? '准备排印…' : '打印 / PDF' }}</span>
          </button>
          <router-link
            :to="{ path: '/slideshow', query: { source: 'year', year: String(activeYear) } }"
            class="btn btn-secondary head-action-btn"
          >
            <AppIcon name="tv" :size="15" />
            <span>放映这一年</span>
          </router-link>
        </div>
      </div>
    </header>

    <div v-if="loading" class="review-loading">
      <SkeletonCard variant="default" show-text show-subtitle height="180px" />
      <div class="loading-grid">
        <SkeletonCard v-for="n in 3" :key="n" variant="default" height="140px" />
      </div>
    </div>

    <template v-else-if="review.summary.total > 0">
      <!-- 封面摘要 -->
      <section class="hero-card card">
        <div class="hero-year serif">{{ review.year }}</div>
        <div class="hero-body">
          <p class="hero-lead">
            这一年，我们一共定格了 <strong>{{ review.summary.total }}</strong> 个珍贵瞬间，
            在 <strong>{{ review.summary.activeDays }}</strong> 个平凡又闪光的日子里留下了印记。
            <template v-if="review.busiestMonth">
              其中 <strong>{{ review.busiestMonth.month }} 月</strong>最热闹，记录了 {{ review.busiestMonth.count }} 条回忆。
            </template>
          </p>

          <dl class="kpi-strip">
            <div class="kpi">
              <dt class="serif">{{ review.summary.photos }}</dt>
              <dd>张照片</dd>
            </div>
            <div class="kpi">
              <dt class="serif">{{ review.summary.videos }}</dt>
              <dd>段视频</dd>
            </div>
            <div class="kpi">
              <dt class="serif">{{ review.summary.favorites }}</dt>
              <dd>条珍藏</dd>
            </div>
            <div class="kpi">
              <dt class="serif">{{ review.summary.storyCount }}</dt>
              <dd>篇故事</dd>
            </div>
          </dl>
        </div>
      </section>

      <!-- 十二个月的时光节奏 -->
      <section class="panel card print-avoid-break">
        <div class="panel-head">
          <h2 class="serif">四季与月度节奏</h2>
          <span class="panel-hint no-print">点击有记录的月份前往画廊</span>
        </div>
        <div class="month-bars">
          <button
            v-for="m in review.monthlyCounts"
            :key="m.month"
            type="button"
            class="month-col"
            :class="{ empty: m.count === 0, peak: review.busiestMonth?.month === m.month }"
            :disabled="m.count === 0"
            :title="`${review.year} 年 ${m.month} 月 · ${m.count} 条`"
            @click="goMonth(m.month)"
          >
            <span class="m-count">{{ m.count || '' }}</span>
            <span class="m-track">
              <span
                class="m-fill"
                :style="{ height: monthMax ? `${m.count ? Math.max(10, (m.count / monthMax) * 100) : 0}%` : '0%' }"
              />
            </span>
            <span class="m-label">{{ m.month }}月</span>
          </button>
        </div>
      </section>

      <!-- 年度关键词与足迹 -->
      <section v-if="hasKeywords" class="keyword-grid">
        <div v-if="review.topAiTags.length" class="panel card">
          <div class="panel-head">
            <h2 class="serif">年度关键词</h2>
            <span class="panel-hint">AI 镜头下的高频主题</span>
          </div>
          <div class="chip-list">
            <button
              v-for="t in review.topAiTags"
              :key="t.tag"
              type="button"
              class="chip chip-primary"
              @click="goGallery({ aiTag: t.tag, year: review.year })"
            >
              # {{ t.tag }}
              <span class="chip-count">{{ t.count }}</span>
            </button>
          </div>
        </div>

        <div v-if="review.topPlaces.length || review.topScenes.length" class="panel card">
          <div class="panel-head">
            <h2 class="serif">足迹与场景</h2>
            <span class="panel-hint">这一年去过的地方与氛围</span>
          </div>
          <div class="chip-list">
            <button
              v-for="p in review.topPlaces"
              :key="`p-${p.place}`"
              type="button"
              class="chip"
              @click="goGallery({ place: p.place, year: review.year })"
            >
              <AppIcon name="pin" :size="13" />
              {{ p.place }}
              <span class="chip-count">{{ p.count }}</span>
            </button>
            <button
              v-for="s in review.topScenes"
              :key="`s-${s.scene}`"
              type="button"
              class="chip"
              @click="goGallery({ sceneCategory: s.scene, year: review.year })"
            >
              {{ sceneLabel(s.scene) }}
              <span class="chip-count">{{ s.count }}</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 年度精选九宫格 -->
      <section v-if="review.highlights.length" class="panel card print-section-highlights">
        <div class="panel-head">
          <h2 class="serif">年度九宫格高光</h2>
          <button
            type="button"
            class="link-btn no-print"
            @click="goGallery({ year: review.year })"
          >
            查看全年 {{ review.summary.total }} 条<AppIcon name="chevronRight" :size="13" />
          </button>
        </div>
        <div class="highlights-grid">
          <button
            v-for="(item, idx) in review.highlights"
            :key="item.id"
            type="button"
            class="highlight-tile"
            @click="openHighlight(idx)"
          >
            <img
              :src="mediaStore.getMediaUrl(printReady ? pickPrintThumb(item) : (item.thumbnails?.s400 || item.thumbnailPath))"
              :alt="item.filename"
              :loading="printReady ? 'eager' : 'lazy'"
            />
            <span v-if="item.isFavorite" class="tile-fav" aria-label="珍藏">
              <AppIcon name="heart" :size="12" />
            </span>
            <span class="tile-date">{{ formatShortDate(item.takenAt) }}</span>
          </button>
        </div>
      </section>

      <!-- 年度精选故事 -->
      <section v-if="review.stories.length" class="panel card print-section-stories">
        <div class="panel-head">
          <h2 class="serif">写下的故事</h2>
          <router-link to="/stories" class="link-btn no-print">
            全部故事<AppIcon name="chevronRight" :size="13" />
          </router-link>
        </div>
        <div class="stories-grid">
          <router-link
            v-for="s in review.stories"
            :key="s.id"
            :to="`/media/${s.mediaId}`"
            class="story-card"
          >
            <div class="story-thumb">
              <img
                :src="mediaStore.getMediaUrl(printReady ? pickPrintThumb(s.media) : (s.media?.thumbnails?.s400 || s.media?.thumbnailPath))"
                :alt="s.media?.filename || '故事配图'"
                :loading="printReady ? 'eager' : 'lazy'"
              />
            </div>
            <div class="story-body">
              <div class="story-meta">
                <span>{{ formatShortDate(s.media?.takenAt || s.createdAt) }}</span>
                <span v-if="s.mood" class="story-mood">{{ s.mood }}</span>
              </div>
              <p class="story-text">{{ s.content }}</p>
            </div>
          </router-link>
        </div>
      </section>

      <footer class="print-colophon print-only serif">
        <span>{{ review.year }} 年度回忆报告 · 家庭回忆录 · 印制于 {{ printedAt }}</span>
      </footer>
    </template>

    <section v-else class="empty-wrap card">
      <EmptyMascot pose="book" color="peach"><AppIcon name="sparkle" :size="18" /></EmptyMascot>
      <p class="empty-title serif">{{ activeYear }} 年还没有留下回忆</p>
      <p class="empty-desc">上传这一年的照片或切换上方年份，即可自动生成专属年度画报。</p>
      <router-link to="/upload" class="btn btn-primary">去上传回忆</router-link>
    </section>

    <Lightbox
      v-model="lightboxOpen"
      v-model:index="lightboxIndex"
      :items="review.highlights"
      @close="lightboxOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { mediaApi } from '@/api'
import { useMediaStore } from '@/stores/media'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'
import { usePrintBook, pickPrintThumb, formatPrintDate } from '@/composables/usePrintBook'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'
import Lightbox from '@/components/Lightbox.vue'

const route = useRoute()
const router = useRouter()
const mediaStore = useMediaStore()
const toast = useToast()
const { printing, printReady, printPage } = usePrintBook()

const pageRef = ref(null)
const printedAt = computed(() => formatPrintDate())
const loading = ref(true)
const activeYear = ref(Number(route.query.year) || new Date().getFullYear())
const lightboxOpen = ref(false)
const lightboxIndex = ref(0)

const emptyReview = () => ({
  year: activeYear.value,
  availableYears: [],
  summary: { total: 0, photos: 0, videos: 0, favorites: 0, activeDays: 0, storyCount: 0, totalBytes: 0 },
  busiestMonth: null,
  monthlyCounts: [],
  topAiTags: [],
  topScenes: [],
  topPlaces: [],
  stories: [],
  highlights: [],
})

const review = ref(emptyReview())

const monthMax = computed(() =>
  Math.max(0, ...review.value.monthlyCounts.map((m) => m.count)),
)
const hasKeywords = computed(
  () => review.value.topAiTags.length || review.value.topPlaces.length || review.value.topScenes.length,
)

const SCENE_LABELS = {
  indoor_home: '居家室内',
  indoor_work: '居家工作',
  outdoor_leisure: '户外休闲',
  outdoor_travel: '户外旅行',
  transport: '在路上',
  other: '日常瞬间',
}

function sceneLabel(val) {
  return SCENE_LABELS[val] || val
}

function formatShortDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

async function fetchReview(year) {
  loading.value = true
  try {
    const data = await mediaApi.getYearReview(year)
    review.value = data || emptyReview()
    activeYear.value = review.value.year

    // 预签所有缩略图与高光原图
    const paths = []
    for (const m of review.value.highlights || []) {
      if (m.thumbnails?.s400) paths.push(m.thumbnails.s400)
      if (m.thumbnailPath) paths.push(m.thumbnailPath)
      if (m.originalPath) paths.push(m.originalPath)
    }
    for (const s of review.value.stories || []) {
      if (s.media?.thumbnails?.s400) paths.push(s.media.thumbnails.s400)
      if (s.media?.thumbnailPath) paths.push(s.media.thumbnailPath)
    }
    if (paths.length) await prefetchSignedUrls([...new Set(paths)])
  } catch {
    toast.error('加载年度回忆报告失败')
    review.value = emptyReview()
  } finally {
    loading.value = false
  }
}

function selectYear(y) {
  if (y === activeYear.value) return
  router.replace({ query: { ...route.query, year: String(y) } })
  fetchReview(y)
}

function openHighlight(idx) {
  lightboxIndex.value = idx
  lightboxOpen.value = true
}

async function handlePrint() {
  const paths = []
  for (const m of review.value.highlights || []) {
    const p = pickPrintThumb(m)
    if (p) paths.push(p)
  }
  for (const s of review.value.stories || []) {
    const p = pickPrintThumb(s.media)
    if (p) paths.push(p)
  }
  try {
    await printPage({
      title: `${review.value.year} 年度回忆报告 - 家庭回忆录`,
      paths,
      rootEl: pageRef.value,
    })
  } catch {
    toast.error('准备打印排印失败，请稍后重试')
  }
}

function goMonth(month) {
  router.push({ path: '/gallery', query: { year: String(review.value.year), month: String(month) } })
}

function goGallery(query) {
  const clean = {}
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null && v !== '') clean[k] = String(v)
  }
  router.push({ path: '/gallery', query: clean })
}

watch(
  () => route.query.year,
  (val) => {
    const parsed = Number(val)
    if (parsed && parsed !== activeYear.value) {
      fetchReview(parsed)
    }
  },
)

onMounted(() => {
  const qYear = Number(route.query.year)
  fetchReview(Number.isFinite(qYear) && qYear > 1900 ? qYear : undefined)
})
</script>

<style scoped lang="scss">
.year-review-page {
  max-width: 960px;
  margin: 0 auto;
  padding-bottom: $space-8;
}

.review-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: $space-4;
  flex-wrap: wrap;
  margin-bottom: $space-6;
}

.eyebrow {
  font-size: $text-xs;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: 6px;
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
}

.head-right {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: $space-3;
  width: 100%;
}

.head-actions {
  display: inline-flex;
  align-items: center;
  gap: $space-2;
  flex-shrink: 0;
  margin-left: auto;
}

.head-action-btn {
  min-height: 38px;
  padding: 8px 14px;
  line-height: 1.2;
  white-space: nowrap;
}

.year-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.year-pill {
  padding: 6px 14px;
  border-radius: $radius-full;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: $text-sm;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s $ease-out;

  &:hover {
    border-color: var(--primary);
    color: var(--primary);
  }

  &.active {
    background: var(--primary);
    border-color: var(--primary);
    color: #fff;
  }
}

.review-loading {
  display: flex;
  flex-direction: column;
  gap: $space-4;
}

.loading-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: $space-4;
}

.hero-card {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: $space-6;
  padding: $space-6;
  margin-bottom: $space-5;
  background: linear-gradient(135deg, color-mix(in srgb, var(--primary) 9%, var(--bg-card)), var(--bg-card));
}

.hero-year {
  font-size: clamp(3rem, 7vw, 4.75rem);
  font-weight: 600;
  line-height: 1;
  color: var(--primary);
  letter-spacing: -0.03em;
}

.hero-lead {
  font-size: $text-base;
  line-height: 1.8;
  color: var(--text-secondary);
  margin-bottom: $space-4;

  strong {
    color: var(--text-primary);
    font-weight: 600;
  }
}

.kpi-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: $space-3;
  padding-top: $space-4;
  border-top: 1px solid var(--border);
}

.kpi {
  dt {
    font-size: $text-2xl;
    font-weight: 600;
    color: var(--text-primary);
    line-height: 1.2;
  }
  dd {
    margin-top: 2px;
    font-size: $text-xs;
    color: var(--text-muted);
  }
}

.panel {
  padding: $space-5;
  margin-bottom: $space-5;
}

.panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: $space-3;
  margin-bottom: $space-4;

  h2 {
    font-size: $text-lg;
    font-weight: 600;
  }
}

.panel-hint {
  font-size: $text-xs;
  color: var(--text-muted);
}

.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border: none;
  background: transparent;
  color: var(--primary);
  font-size: $text-xs;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.month-bars {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 8px;
  align-items: end;
  height: 168px;
}

.month-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  height: 100%;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0;

  &.empty {
    cursor: default;
    opacity: 0.45;
  }

  .m-count {
    font-size: 11px;
    color: var(--text-muted);
    min-height: 16px;
  }

  .m-track {
    flex: 1;
    width: 100%;
    max-width: 30px;
    border-radius: 6px;
    background: var(--bg-light);
    display: flex;
    align-items: flex-end;
    overflow: hidden;
  }

  .m-fill {
    width: 100%;
    border-radius: 6px;
    background: color-mix(in srgb, var(--primary) 65%, var(--bg-card));
    transition: height 0.35s $ease-out, background-color 0.15s $ease-out;
  }

  &.peak .m-fill {
    background: var(--primary);
  }

  &:not(.empty):hover .m-fill {
    background: var(--primary);
  }

  .m-label {
    font-size: 11px;
    color: var(--text-secondary);
  }
}

.keyword-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: $space-4;

  .panel {
    margin-bottom: $space-5;
  }
}

.chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: $radius-full;
  border: 1px solid var(--border);
  background: var(--bg-light);
  color: var(--text-primary);
  font-size: $text-xs;
  cursor: pointer;
  transition: border-color 0.15s $ease-out, transform 0.15s $ease-out;

  &:hover {
    border-color: var(--primary);
    transform: translateY(-1px);
  }

  &.chip-primary {
    background: $primary-soft;
    border-color: transparent;
    color: var(--primary-text);
  }
}

.chip-count {
  font-size: 11px;
  opacity: 0.72;
}

.highlights-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $space-3;
}

.highlight-tile {
  position: relative;
  aspect-ratio: 4 / 3;
  border-radius: $radius-md;
  overflow: hidden;
  border: none;
  padding: 0;
  background: var(--bg-light);
  cursor: pointer;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.3s $ease-out;
  }

  &:hover img {
    transform: scale(1.04);
  }
}

.tile-fav {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgba(24, 18, 15, 0.56);
  color: #f48c72;
  display: grid;
  place-items: center;
}

.tile-date {
  position: absolute;
  left: 8px;
  bottom: 8px;
  padding: 2px 8px;
  border-radius: $radius-full;
  background: rgba(24, 18, 15, 0.56);
  color: #fff;
  font-size: 11px;
}

.stories-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: $space-4;
}

.story-card {
  display: flex;
  flex-direction: column;
  border-radius: $radius-md;
  border: 1px solid var(--border);
  overflow: hidden;
  background: var(--bg-light);
  color: inherit;
  transition: transform 0.18s $ease-out, border-color 0.18s $ease-out;

  &:hover {
    transform: translateY(-2px);
    border-color: var(--primary);
  }
}

.story-thumb {
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--bg-card);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.story-body {
  padding: $space-3 $space-4;
}

.story-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: $text-xs;
  color: var(--text-muted);
  margin-bottom: 6px;
}

.story-text {
  font-size: $text-sm;
  line-height: 1.65;
  color: var(--text-primary);
  display: -webkit-box;
  -webkit-line-clamp: 3;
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
  font-size: $text-sm;
  color: var(--text-muted);
  max-width: 380px;
}

@media (max-width: $bp-mobile) {
  .hero-card {
    grid-template-columns: 1fr;
    gap: $space-3;
    padding: $space-4;
  }

  .kpi-strip {
    grid-template-columns: repeat(2, 1fr);
  }

  .highlights-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .month-bars {
    gap: 4px;
  }
}

@media print {
  .year-review-page {
    max-width: none;
    padding-bottom: 0;
  }

  .review-head {
    margin-bottom: 14px;
  }

  .page-title {
    font-size: 24px;
  }

  .page-sub {
    margin-top: 4px;
    font-size: 12px;
  }

  .hero-card {
    grid-template-columns: auto 1fr;
    gap: 20px;
    padding: 18px 20px;
    margin-bottom: 14px;
    background: #FAF8F4 !important;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .hero-year {
    font-size: 46px;
    color: #B85A36;
  }

  .hero-lead {
    font-size: 13px;
    line-height: 1.75;
    margin-bottom: 12px;
  }

  .kpi-strip {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    padding-top: 12px;
  }

  .kpi dt {
    font-size: 20px;
  }

  .panel {
    padding: 14px 18px;
    margin-bottom: 14px;
  }

  .print-avoid-break {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .month-bars {
    height: 132px;
    gap: 6px;
  }

  .month-col {
    cursor: default;

    .m-track {
      background: #F2ECE3;
    }

    .m-fill {
      background: #D48464;
    }

    &.peak .m-fill {
      background: #B85A36;
    }
  }

  .keyword-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    break-inside: avoid;
    page-break-inside: avoid;

    .panel {
      margin-bottom: 0;
    }
  }

  .chip {
    padding: 4px 10px;
    background: #FAF8F4;
    border-color: #DDD5CA;
    color: #1C1916;
    cursor: default;

    &.chip-primary {
      background: rgba(184, 90, 54, 0.1);
      border-color: rgba(184, 90, 54, 0.28);
      color: #964526;
    }
  }

  .print-section-highlights,
  .print-section-stories {
    break-before: page;
    page-break-before: always;
    padding: 0;
    border: none !important;

    .panel-head {
      padding-bottom: 8px;
      margin-bottom: 14px;
      border-bottom: 1px solid #DDD5CA;
    }
  }

  .highlights-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }

  .highlight-tile {
    border: 1px solid #DDD5CA;
    border-radius: 6px;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .stories-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }

  .story-card {
    background: #FFFFFF;
    border: 1px solid #DDD5CA;
    border-radius: 6px;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .story-thumb {
    aspect-ratio: 16 / 10;
    background: #FAF8F4;
  }

  .story-body {
    padding: 10px 12px;
  }

  .story-text {
    display: block;
    -webkit-line-clamp: unset;
    -webkit-box-orient: initial;
    overflow: visible;
    font-size: 12px;
    line-height: 1.7;
    color: #2B2723;
    white-space: pre-wrap;
  }
}
</style>
