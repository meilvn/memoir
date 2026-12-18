<template>
  <GuestHome v-if="notLoggedIn" />
  <div v-else ref="rootEl" class="home">
    <!-- ===== Hero ===== -->
    <header ref="heroEl" class="hero" @mousemove="onHeroMouse">
      <div class="hero-orb orb-a" aria-hidden="true" />
      <div class="hero-orb orb-b" aria-hidden="true" />
      <div class="hero-glow" aria-hidden="true" />

      <div class="hero-grid">
        <div ref="heroCopyEl" class="hero-copy">
          <p class="eyebrow hero-fade-down">Family Memoir · 家庭回忆</p>
          <h1 ref="titleEl" class="hero-title">
            <span class="line">每一张照片，</span>
            <span class="line">都是回家的路</span>
          </h1>
          <p class="hero-sub hero-fade-up">{{ greetingText }}</p>
          <div ref="ruleEl" class="hero-rule" />

          <dl v-if="stats.total" class="hero-digits">
            <div class="digit">
              <dt>{{ startYear }}</dt>
              <dd>起始年份</dd>
            </div>
            <div class="digit">
              <dt ref="photosRef">0</dt>
              <dd>张照片</dd>
            </div>
            <div class="digit">
              <dt ref="storiesRef">0</dt>
              <dd>个故事</dd>
            </div>
          </dl>
        </div>

        <div
          v-if="heroLayers.length"
          ref="heroPhotoEl"
          class="hero-photo-wrap"
          @mouseenter="pauseCarousel"
          @mouseleave="resumeCarousel"
        >
          <figure
            class="hero-photo"
            v-focusable
            @click="openCurrentPhoto"
          >
            <!-- 用数组渲染图层：切换时追加一层，动画结束后只保留最后一层。
                 绝不要在 JS 里手动 insertBefore —— Vue 不知道它插入的节点，
                 patch 时会把位置算错，导致旧图层越积越多。
                 src 走 getMediaUrl() 在渲染期取值：签名就绪后会自动重算，
                 否则首帧拿到空串会触发 error 把图层删掉，导致首屏永远空白。 -->
            <img
              v-for="layer in heroLayers"
              :key="layer.key"
              :ref="(el) => setLayerRef(el, layer.key)"
              class="hero-photo-img"
              :class="{ 'is-current': layer.key === currentLayerKey }"
              :src="mediaStore.getMediaUrl(layer.thumbnailPath) || undefined"
              :alt="layer.alt"
              @error="onLayerError(layer.key)"
            />
            <figcaption>{{ formatDate(captionDate || coverMedia?.takenAt) }}</figcaption>
          </figure>

          <!-- 左右切换：悬停整块区域时显现，垂直居中 -->
          <template v-if="canRotate">
            <button
              class="hero-nav hero-nav-prev"
              type="button"
              aria-label="上一张"
              @click.stop="stepCarousel(-1)"
            >
              <AppIcon name="chevronLeft" :size="16" />
            </button>
            <button
              class="hero-nav hero-nav-next"
              type="button"
              aria-label="下一张"
              @click.stop="stepCarousel(1)"
            >
              <AppIcon name="chevronRight" :size="16" />
            </button>
          </template>
        </div>
      </div>
    </header>

    <!-- ===== 那年今天：首屏之后立刻给一张大照片，让进来就有东西看 ===== -->
    <!-- 右栏没有纪念日/今天宫格/往年列表时，不再硬留空栏，改成图下信息栏 -->
    <TodayBand
      v-if="bandItem"
      :band-item="bandItem"
      :band-is-otd="bandIsOtd"
      :band-compact="bandCompact"
      :band-pill="bandPill"
      :band-title="bandTitle"
      :band-flat-title="bandFlatTitle"
      :band-place="bandPlace"
      :band-count="bandCount"
      :band-month-day="bandMonthDay"
      :otd-year-rows="otdYearRows"
      :today-media="todayMedia"
      :today-count="todayCount"
      :today-label="todayLabel"
      :today-more="todayMore"
      :recent-ago-text="recentAgoText"
      :next-milestone="nextMilestone"
      @open="openBand"
      @open-day="goBandDay"
      @open-year="goBandYear"
      @open-today="openToday"
    />

    <!-- ===== 快捷入口（保持原样） ===== -->
    <QuickEntries :cards="quickCards" @select="handleQuickCard" />

    <!-- ===== 即将到来的家庭纪念日轻提示 ===== -->
    <router-link v-if="nextMilestone" to="/milestones" class="milestone-ribbon">
      <span class="mr-badge"><AppIcon name="calendar" :size="14" /> 家庭纪念日</span>
      <span class="mr-text">
        <template v-if="nextMilestone.isToday">
          今天是 <strong>{{ nextMilestone.title }}</strong> 🎉
          <template v-if="nextMilestone.yearsCount > 0">（{{ nextMilestone.kind === 'birthday' ? `${nextMilestone.yearsCount} 岁生日` : `第 ${nextMilestone.yearsCount} 周年` }}）</template>
        </template>
        <template v-else>
          距离 <strong>{{ nextMilestone.title }}</strong> 还有 <strong>{{ nextMilestone.daysUntilNext }} 天</strong>
          <template v-if="nextMilestone.matchedCount"> · 已为你汇集 {{ nextMilestone.matchedCount }} 张往年同日回忆</template>
        </template>
      </span>
      <span class="mr-go">去看看 <AppIcon name="chevronRight" :size="13" /></span>
    </router-link>

    <!-- ===== 时光之旅：GSAP 滚动叙事 ===== -->
    <JourneySection
      :journey-story="journeyStory"
      :journey-year="journeyYear"
      :journey-kicker-text="journeyKickerText"
      :caption-label="journeyCaptionLabel"
      :timeline-years="timelineYears"
      :story-by-year="storyByYear"
      @select-year="selectJourneyYear"
    />

    <!-- ===== 历史上的今天（保持原样） ===== -->
    <section v-if="otdLoading" class="on-this-day">
      <div class="section-head">
        <h2>那些年的今天</h2>
        <span class="eyebrow">Those Years Today</span>
      </div>
      <div class="otd-grid">
        <SkeletonCard v-for="n in 4" :key="n" variant="media" />
      </div>
    </section>

    <section v-else-if="onThisDay.length" class="on-this-day">
      <div class="section-head">
        <h2>那些年的今天</h2>
        <span class="eyebrow">Those Years Today</span>
      </div>
      <div class="otd-grid">
        <figure
          v-for="(m, i) in onThisDay"
          :key="m.id"
          v-reveal="i * 60"
          class="otd-item"
          @click="openOtd(i)"
        >
          <img :src="mediaStore.getMediaUrl(m.thumbnailPath)" :alt="m.filename" loading="lazy" />
          <figcaption>
            <span class="otd-ago">{{ yearsAgo(m.takenAt) }} 年前</span>
            <span class="otd-date">{{ formatDate(m.takenAt) }}</span>
          </figcaption>
        </figure>
      </div>
    </section>

    <!-- 往年今日无照片时，降级为「今日随机拾忆」保证每次打开首页都有新鲜回忆 -->
    <section v-else-if="dailyPicks.length" class="on-this-day">
      <div class="section-head">
        <h2>今日随机拾忆</h2>
        <span class="eyebrow">Daily Memory</span>
        <button
          type="button"
          class="more-link refresh-picks"
          :disabled="shufflingPicks"
          @click="shuffleDailyPicks"
        >
          <AppIcon name="shuffle" :size="13" />
          {{ shufflingPicks ? '挑选回忆中…' : '换一批' }}
        </button>
      </div>
      <div class="otd-grid">
        <figure
          v-for="(m, i) in dailyPicks"
          :key="m.id"
          v-reveal="i * 60"
          class="otd-item"
          @click="openPick(i)"
        >
          <img :src="mediaStore.getMediaUrl(m.thumbnailPath)" :alt="m.filename" loading="lazy" />
          <figcaption>
            <span class="otd-ago">{{ pickAgoLabel(m.takenAt) }}</span>
            <span class="otd-date">{{ formatDate(m.takenAt) }}</span>
          </figcaption>
        </figure>
      </div>
    </section>

    <!-- ===== 最近回忆（保持原样） ===== -->
    <section class="recent">
      <div class="section-head">
        <h2>最近回忆</h2>
        <router-link v-if="recentMedia.length" to="/gallery" class="more-link">
          查看全部<AppIcon name="arrowRight" :size="14" />
        </router-link>
      </div>

      <div v-if="recentLoading" class="recent-grid">
        <SkeletonCard v-for="n in 8" :key="n" variant="media" />
      </div>

      <div v-else-if="recentMedia.length" class="recent-grid">
        <figure
          v-for="(media, i) in recentMedia"
          :key="media.id"
          v-reveal="i * 45"
          class="recent-item"
          @click="openRecent(i)"
        >
          <img :src="mediaStore.getMediaUrl(media.thumbnailPath)" :alt="media.filename" loading="lazy" />
          <figcaption>
            <span class="recent-date">{{ formatDate(media.takenAt) }}</span>
            <span v-if="media.mediaType === 'VIDEO'" class="recent-badge"><AppIcon name="film" :size="12" />视频</span>
          </figcaption>
        </figure>
      </div>

      <div v-else-if="notLoggedIn" class="empty-state">
        <EmptyMascot pose="heart" color="peach"><AppIcon name="heart" :size="18" /></EmptyMascot>
        <p>登录后即可查看家庭回忆</p>
        <router-link to="/login" class="btn btn-primary">去登录</router-link>
      </div>

      <div v-else class="empty-state">
        <EmptyMascot pose="camera" color="mint"><AppIcon name="image" :size="18" /></EmptyMascot>
        <p>还没有回忆呢，快去上传第一张照片吧</p>
        <router-link to="/gallery" class="btn btn-primary">浏览画廊</router-link>
      </div>
    </section>

    <!-- ===== 故事墙：三列视差 ===== -->
    <StoryWall
      v-if="wallColumns.length"
      :wall-columns="wallColumns"
      :stories-count="stories.length"
      :fav-map="favMap"
      @open="openStory"
      @edit="openEdit"
      @remove="confirmDelete"
      @update-favorite="({ mediaId, value }) => (favMap[mediaId] = value)"
    />

    <!-- 故事编辑弹窗（复用现有组件） -->
    <StoryEditModal
      v-model="editOpen"
      :story="editingStory"
      @save="handleSave"
      @remove-extra="removeExtra"
      @add-extra="addExtra"
    />

    <!-- 删除确认（复用现有组件） -->
    <ConfirmDialog
      v-model="deleteOpen"
      title="删除故事"
      message="确定要删除这个故事吗？删除后故事内容将无法恢复。"
      @confirm="executeDelete"
    />

    <!-- 灯箱：OTD 与最近回忆共用（保持原样） -->
    <Lightbox
      v-model="lightboxOpen"
      v-model:index="lightboxIndex"
      :items="lightboxItems"
      @close="lightboxOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useMediaStore } from '@/stores/media'
import { useAuthStore } from '@/stores/auth'
import { mediaApi, notesApi, milestonesApi } from '@/api'
import AppIcon from '@/components/AppIcon.vue'
import Lightbox from '@/components/Lightbox.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'
import StoryEditModal from '@/components/StoryEditModal.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import GuestHome from '@/components/GuestHome.vue'
import TodayBand from './home/TodayBand.vue'
import QuickEntries from './home/QuickEntries.vue'
import JourneySection from './home/JourneySection.vue'
import StoryWall from './home/StoryWall.vue'
import { useHeroCarousel } from './home/useHeroCarousel'
import { useHomeMotion, isReduced } from './home/useHomeMotion'
import { celebrateMascot } from '@/composables/useMascot'

const router = useRouter()
const toast = useToast()
const mediaStore = useMediaStore()
const authStore = useAuthStore()

const rootEl = ref(null)
const heroEl = ref(null)
const heroCopyEl = ref(null)
const heroPhotoEl = ref(null)
const titleEl = ref(null)
const ruleEl = ref(null)
const photosRef = ref(null)
const storiesRef = ref(null)

const recentMedia = ref([])
const recentLoading = ref(false)
const onThisDay = ref([])
const otdLoading = ref(false)
const dailyPicks = ref([])
const shufflingPicks = ref(false)
const selectedJourneyYear = ref(null)
const notLoggedIn = ref(!authStore.isLoggedIn)
const lightboxOpen = ref(false)
const lightboxIndex = ref(0)
const lightboxSource = ref('recent') // 'otd' | 'picks' | 'recent'

const stats = ref({ total: 0, photos: 0, noteCount: 0, years: [], span: { from: null, to: null } })
const stories = ref([])
const milestones = ref([])
const nextMilestone = computed(() =>
  milestones.value.find((m) => m.daysUntilNext >= 0 && m.daysUntilNext <= 45) || null,
)
const favMap = ref({})

const editOpen = ref(false)
const editingStory = ref(null)
const deleteOpen = ref(false)
const storyToDelete = ref(null)

// 灯箱列表随来源切换：OTD / 今日拾忆 / 最近回忆各自独立浏览
const lightboxItems = computed(() => {
  if (lightboxSource.value === 'otd') return onThisDay.value
  if (lightboxSource.value === 'picks') return dailyPicks.value
  return recentMedia.value
})

// 个性化时段问候语
const greetingText = computed(() => {
  const hour = new Date().getHours()
  const period = hour < 6 ? '夜深了' : hour < 11 ? '上午好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'
  const name = authStore.user?.nickname || authStore.user?.username
  if (stats.value.total) {
    const who = name ? `${period}，${name}` : period
    return `${who} · 已为家人珍藏 ${stats.value.total.toLocaleString('zh-CN')} 个瞬间`
  }
  return name ? `${period}，${name} · 记录温暖瞬间，留住时光故事` : '记录温暖瞬间，留住时光故事'
})

const quickCards = [
  { icon: 'image', title: '回忆画廊', desc: '浏览所有照片与视频', to: '/gallery' },
  { icon: 'clock', title: '时光之旅', desc: '按年月日回溯往事', to: '/timeline' },
  { icon: 'book', title: '回忆故事', desc: '带文字备注的珍藏', to: '/stories' },
  { icon: 'shuffle', title: '随机回忆', desc: '来一段意外的惊喜', action: 'random' },
]

const {
  currentPhotoId,
  heroLayers,
  currentLayerKey,
  canRotate,
  coverMedia,
  captionDate,
  setLayerRef,
  onLayerError,
  loadCarouselPool,
  fallbackCover,
  startAutoRotate,
  stopAutoRotate,
  pauseCarousel,
  resumeCarousel,
  stepCarousel,
  dispose: disposeCarousel,
} = useHeroCarousel({ mediaStore, authStore, heroPhotoEl, recentMedia, stories })

const { initMotion, revert: revertMotion } = useHomeMotion({
  rootEl,
  heroEl,
  heroCopyEl,
  heroPhotoEl,
  titleEl,
  ruleEl,
  photosRef,
  storiesRef,
  stats,
  startAutoRotate,
})

const startYear = computed(() => stats.value.span?.from || '—')

// 按年份索引代表故事（每年取该年最早的一条故事）
const storyByYear = computed(() => {
  const map = {}
  const list = stories.value
    .filter((s) => s.media?.takenAt)
    .slice()
    .sort((a, b) => new Date(a.media.takenAt) - new Date(b.media.takenAt))
  for (const s of list) {
    const y = new Date(s.media.takenAt).getFullYear()
    if (!map[y]) map[y] = s
  }
  return map
})

// 时光之旅：默认最早一条故事；点击时间轴年份后切换到该年代表故事
const journeyStory = computed(() => {
  if (selectedJourneyYear.value && storyByYear.value[selectedJourneyYear.value]) {
    return storyByYear.value[selectedJourneyYear.value]
  }
  const list = stories.value.filter((s) => s.media?.takenAt)
  if (!list.length) return null
  return [...list].sort(
    (a, b) => new Date(a.media.takenAt) - new Date(b.media.takenAt)
  )[0]
})

const journeyCaptionLabel = computed(() =>
  selectedJourneyYear.value ? `${selectedJourneyYear.value} 年精选故事` : '最早的故事',
)

function selectJourneyYear(year) {
  if (storyByYear.value[year]) {
    selectedJourneyYear.value = year
    return
  }
  router.push(`/timeline?year=${year}`)
}

const journeyYear = computed(() =>
  journeyStory.value ? new Date(journeyStory.value.media.takenAt).getFullYear() : null
)

const journeyKickerText = computed(() => {
  if (!journeyStory.value) return ''
  const d = new Date(journeyStory.value.media.takenAt)
  return `${CN_YEAR(d)} · ${d.getMonth() + 1} 月`
})

// 时间轴：年份太多时抽样成 5 个节点，并保证包含时光之旅的年份
const timelineYears = computed(() => {
  const list = (stats.value.years || []).slice().sort((a, b) => a.year - b.year)
  if (!list.length) return []
  if (list.length <= 5) return list

  const picked = []
  for (let i = 0; i < 5; i += 1) {
    picked.push(list[Math.round((i * (list.length - 1)) / 4)])
  }

  const jy = journeyYear.value
  if (jy && !picked.some((p) => p.year === jy)) {
    const hit = list.find((l) => l.year === jy)
    if (hit) picked[2] = hit
    picked.sort((a, b) => a.year - b.year)
  }
  return picked
})

// 故事墙：最多 6 条，按 3 列轮流分配
const wallStories = computed(() => stories.value.filter((s) => s.media).slice(0, 6))
const wallColumns = computed(() => {
  if (!wallStories.value.length) return []
  const cols = [[], [], []]
  wallStories.value.forEach((s, i) => cols[i % 3].push(s))
  return cols.filter((c) => c.length)
})

function CN_YEAR(d) {
  return `${d.getFullYear()} 年`
}

// Hero 鼠标视差：光斑跟随指针
function onHeroMouse(e) {
  const el = e.currentTarget
  const r = el.getBoundingClientRect()
  const x = ((e.clientX - r.left) / r.width - 0.5) * 2
  const y = ((e.clientY - r.top) / r.height - 0.5) * 2
  el.style.setProperty('--hmx', x.toFixed(3))
  el.style.setProperty('--hmy', y.toFixed(3))
}

async function loadAll() {
  if (!authStore.isLoggedIn) return

  otdLoading.value = true
  recentLoading.value = true
  try {
    // 轮播池与其他模块并行加载，失败不影响首页其余部分
    loadCarouselPool()

    const [statsRes, otdRes, mediaRes, storiesRes, msRes] = await Promise.allSettled([
      mediaApi.getStats(),
      mediaApi.getOnThisDay(),
      mediaStore.fetchMedia({ page: 1, limit: 20 }),
      notesApi.findMy(),
      milestonesApi.findAll(),
    ])
    if (statsRes.status === 'fulfilled' && statsRes.value) stats.value = statsRes.value
    if (otdRes.status === 'fulfilled') onThisDay.value = otdRes.value || []
    if (mediaRes.status === 'fulfilled') recentMedia.value = mediaStore.items
    if (msRes.status === 'fulfilled' && Array.isArray(msRes.value)) milestones.value = msRes.value
    if (storiesRes.status === 'fulfilled') {
      stories.value = (storiesRes.value || []).map((s) => ({ ...s }))
      stories.value.forEach((s) => {
        if (s.mediaId) favMap.value[s.mediaId] = !!s.media?.isFavorite
      })
    }
    if (!onThisDay.value.length) {
      await initDailyPicks()
    }
  } finally {
    otdLoading.value = false
    recentLoading.value = false
  }
}

async function initDailyPicks() {
  const source = carouselPool.value.length
    ? carouselPool.value
    : await mediaStore.fetchRandomMedia(8)
  const pool = source.length ? source : recentMedia.value
  dailyPicks.value = pool.slice(0, 4)
}

async function shuffleDailyPicks() {
  if (shufflingPicks.value) return
  shufflingPicks.value = true
  try {
    const fresh = await mediaStore.fetchRandomMedia(8)
    const pool = fresh.length ? fresh : recentMedia.value
    if (pool.length) {
      const shuffled = [...pool].sort(() => Math.random() - 0.5)
      dailyPicks.value = shuffled.slice(0, 4)
    }
  } finally {
    shufflingPicks.value = false
  }
}

function pickAgoLabel(dateStr) {
  const diff = yearsAgo(dateStr)
  if (typeof diff === 'number' && diff > 0) return `${diff} 年前`
  return '温暖拾忆'
}

function openPick(i) {
  lightboxSource.value = 'picks'
  lightboxIndex.value = i
  lightboxOpen.value = true
}

function yearsAgo(dateStr) {
  if (!dateStr) return ''
  return new Date().getFullYear() - new Date(dateStr).getFullYear()
}

/* ===== 那年今天 / 今天（首屏照片版块）===== */
const bandItem = computed(() => onThisDay.value[0] || recentMedia.value[0] || null)

// 优先「那年今天」；库里还没有往年今天的照片时退化为最近一张，
// 此时角标不能再说“0 年的今天”，改成“最近的回忆 · N 天前”。
const bandIsOtd = computed(
  () => !!bandItem.value && onThisDay.value.length > 0 && onThisDay.value[0].id === bandItem.value.id,
)

const bandPill = computed(() => {
  const m = bandItem.value
  if (!m) return ''
  if (bandIsOtd.value) return `那年今天 · ${yearsAgo(m.takenAt)} 年的今天`
  return `最近的回忆 · ${relAgo(m.takenAt)}`
})

// 距今天数：今天 / 昨天 / N 天前 / N 个月前 / N 年前
function relAgo(dateStr) {
  if (!dateStr) return ''
  const then = new Date(dateStr)
  const days = Math.floor((Date.now() - then.getTime()) / 86400000)
  if (days <= 0) return '今天'
  if (days === 1) return '昨天'
  if (days < 30) return `${days} 天前`
  if (days < 365) return `${Math.floor(days / 30)} 个月前`
  return `${Math.max(1, Math.floor(days / 365))} 年前`
}

const bandTitle = computed(() => {
  const m = bandItem.value
  if (!m) return ''
  const city = m.location?.city
  const d = new Date(m.takenAt)
  if (!bandIsOtd.value) {
    const md = `${d.getMonth() + 1} 月 ${d.getDate()} 日`
    return city ? `${city} · ${md}` : md
  }
  if (city) return `${city}的那一天`
  return `${d.getMonth() + 1} 月里的一天`
})

const bandPlace = computed(() => {
  const loc = bandItem.value?.location
  if (!loc) return ''
  return [loc.city, loc.district, loc.place || loc.name].filter(Boolean).join(' · ')
})

// 同一年同一天到底有几张：用已经拿到的往年今天列表算，最少算它自己
const bandCount = computed(() => {
  const m = bandItem.value
  if (!m) return 0
  const y = new Date(m.takenAt).getFullYear()
  const n = onThisDay.value.filter((x) => new Date(x.takenAt).getFullYear() === y).length
  return Math.max(n, 1)
})

const bandMonthDay = computed(() => {
  const d = bandItem.value ? new Date(bandItem.value.takenAt) : new Date()
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
})

// 往年今天按年份分组（右侧年份卡）。大图已经代表其中一个年份，右栏不再重复这一年。
const otdYearRows = computed(() => {
  const heroYear = bandItem.value ? new Date(bandItem.value.takenAt).getFullYear() : null
  const map = new Map()
  for (const m of onThisDay.value) {
    const y = new Date(m.takenAt).getFullYear()
    if (y === heroYear) continue
    if (!map.has(y)) map.set(y, [])
    map.get(y).push(m)
  }
  return [...map.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, items]) => ({ year, items, count: items.length }))
})

// 右栏只剩一张很短的“今天”空卡时，改成图下 footer，避免右侧大片留白。
// 有纪念日、今天有照片宫格、或有多年份列表时，仍使用左右双栏。
const bandCompact = computed(
  () =>
    !nextMilestone.value
    && todayMedia.value.length === 0
    && otdYearRows.value.length === 0,
)

// footer 里的标题统一用“城市 · 月 日”，比“XX 的那一天”更像图注信息
const bandFlatTitle = computed(() => {
  const m = bandItem.value
  if (!m) return ''
  const d = new Date(m.takenAt)
  const md = `${d.getMonth() + 1} 月 ${d.getDate()} 日`
  const city = m.location?.city
  return city ? `${city} · ${md}` : md
})

function isSameDay(dateStr, ref = new Date()) {
  if (!dateStr) return false
  const d = new Date(dateStr)
  return d.getFullYear() === ref.getFullYear()
    && d.getMonth() === ref.getMonth()
    && d.getDate() === ref.getDate()
}

const todayAll = computed(() => recentMedia.value.filter((m) => isSameDay(m.takenAt)))
const todayMedia = computed(() => todayAll.value.slice(0, 3))
const todayCount = computed(() => todayAll.value.length)
const todayLabel = computed(() => {
  const d = new Date()
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
})
const todayMore = computed(() => `还有 ${Math.max(todayCount.value - 3, 1)} 张`)
const recentAgoText = computed(() => {
  const t = recentMedia.value[0]?.takenAt
  if (!t) return ''
  return isSameDay(t) ? '今天' : formatDate(t)
})

function openBand() {
  if (!bandItem.value) return
  router.push(`/media/${bandItem.value.id}`)
}

function goBandDay() {
  if (!bandItem.value) return
  const d = new Date(bandItem.value.takenAt)
  router.push(`/gallery/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`)
}

function goBandYear(year) {
  if (!bandItem.value || !year) return
  const d = new Date(bandItem.value.takenAt)
  router.push(`/gallery/${year}/${d.getMonth() + 1}/${d.getDate()}`)
}

function openToday(i) {
  const m = todayMedia.value[i]
  if (m) router.push(`/media/${m.id}`)
}

function openOtd(i) {
  lightboxSource.value = 'otd'
  lightboxIndex.value = i
  lightboxOpen.value = true
}

function openRecent(i) {
  lightboxSource.value = 'recent'
  lightboxIndex.value = i
  lightboxOpen.value = true
}

function handleQuickCard(card) {
  if (card.action === 'random') {
    openRandomMemory()
  } else if (card.to) {
    router.push(card.to)
  }
}

async function openRandomMemory() {
  try {
    // 利用已加载的最近回忆，若不足则补拉一页
    const pool = recentMedia.value.length
      ? recentMedia.value
      : await mediaStore.fetchMedia({ page: 1, limit: 50 }).then(() => mediaStore.items)
    if (pool.length) {
      const pick = pool[Math.floor(Math.random() * pool.length)]
      router.push(`/media/${pick.id}`)
    } else {
      router.push('/gallery')
    }
  } catch {
    router.push('/gallery')
  }
}

function openCurrentPhoto() {
  const id = currentPhotoId.value || coverMedia.value?.id
  if (id) router.push(`/media/${id}`)
}

function openStory(story) {
  router.push(`/media/${story.mediaId}`)
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

/* ===== 故事墙的增删改：全部复用现有接口与组件 ===== */
async function openEdit(story) {
  // 先补齐附加照片，避免保存时把 extraMediaIds 冲空
  const extraIds = story.extraMediaIds || []
  let extraMedias = []
  if (extraIds.length) {
    const res = await Promise.all(extraIds.map((id) => mediaApi.getOne(id).catch(() => null)))
    extraMedias = res.filter(Boolean)
  }
  editingStory.value = { ...story, extraMedias }
  editOpen.value = true
}

async function handleSave(form) {
  if (!editingStory.value) return
  try {
    await notesApi.upsert({
      mediaId: editingStory.value.mediaId,
      content: form.content,
      mood: form.mood || undefined,
      tags: form.tags,
      extraMediaIds: (editingStory.value.extraMedias || []).map((m) => m.id),
    })
    toast.success('故事已保存')
    celebrateMascot('story')
    editOpen.value = false
    stories.value = await notesApi.findMy()
  } catch {
    toast.error('保存失败，请重试')
  }
}

function removeExtra(index) {
  editingStory.value?.extraMedias?.splice(index, 1)
}

function addExtra(media) {
  editingStory.value?.extraMedias?.push(media)
}

function confirmDelete(story) {
  storyToDelete.value = story
  deleteOpen.value = true
}

async function executeDelete() {
  if (!storyToDelete.value) return
  try {
    await notesApi.remove(storyToDelete.value.id)
    toast.success('故事已删除')
    stories.value = stories.value.filter((s) => s.id !== storyToDelete.value.id)
  } catch {
    toast.error('删除失败')
  } finally {
    deleteOpen.value = false
    storyToDelete.value = null
  }
}

/* ===== 轮播的环境联动 ===== */
// 标签页切到后台时定时器仍在跑，回来会「跳」好几张；这里统一挂起/恢复
function onVisibilityChange() {
  if (document.hidden) {
    pauseCarousel()
  } else {
    resumeCarousel()
  }
}

// 键盘左右切换（仅在首页且未聚焦输入框时生效）
function onKeydown(e) {
  if (!canRotate.value) return
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  if (e.key === 'ArrowLeft') {
    e.preventDefault()
    stepCarousel(-1)
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    stepCarousel(1)
  }
}

onMounted(async () => {
  if (notLoggedIn.value) return
  await loadAll()
  await nextTick()
  // 轮播池拿不到时用最近照片兜底，避免照片区空白
  fallbackCover()
  initMotion()
  // 池子可能有延迟，轮播启动交由 initMotion 里的入场动画结束后触发，
  // 若入场动画因 reduced-motion 被跳过，则这里兜底启动
  if (isReduced()) startAutoRotate()
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  disposeCarousel()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('keydown', onKeydown)
  revertMotion()
})
</script>

<style scoped lang="scss">
.home {
  max-width: 1080px;
  margin: 0 auto;
}

/* ===== Hero ===== */
.hero {
  position: relative;
  z-index: 1;
  min-height: 500px;
  display: flex;
  align-items: center;
  padding: $space-7 0;
  background: $gradient-hero;
  border-radius: $radius-lg;
  margin-bottom: $space-5;
  overflow: hidden;
  --hmx: 0;
  --hmy: 0;
}

.hero-grid {
  position: relative;
  z-index: 1;
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: $space-6;
  align-items: center;
  padding: 0 $space-6;
}

.hero-copy {
  min-width: 0;
}

/* 漂浮暖光斑 */
.hero-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(48px);
  opacity: 0.55;
  pointer-events: none;
  z-index: 0;
}

.orb-a {
  width: 220px;
  height: 220px;
  top: -70px;
  right: 8%;
  background: rgba(var(--primary-rgb), 0.28);
  animation: orb-drift 14s ease-in-out infinite;
  translate: calc(var(--hmx) * 24px) calc(var(--hmy) * 24px);
}

.orb-b {
  width: 160px;
  height: 160px;
  bottom: -60px;
  left: 6%;
  background: rgba(var(--primary-rgb), 0.2);
  animation: orb-drift 18s ease-in-out infinite reverse;
  translate: calc(var(--hmx) * -36px) calc(var(--hmy) * -36px);
}

/* 鼠标跟随的暖色涟漪光晕 */
.hero-glow {
  position: absolute;
  top: 0;
  left: 0;
  width: 360px;
  height: 360px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(var(--primary-rgb), 0.24), transparent 65%);
  filter: blur(20px);
  pointer-events: none;
  mix-blend-mode: soft-light;
  translate: calc(var(--hmx) * 300px - 180px) calc(var(--hmy) * 200px - 180px);
  z-index: 0;
}

@keyframes orb-drift {
  0%, 100% { transform: translate(0, 0) scale(1); }
  33% { transform: translate(14px, -18px) scale(1.08); }
  66% { transform: translate(-10px, 12px) scale(0.96); }
}

@media (prefers-reduced-motion: reduce) {
  .hero-orb {
    animation: none !important;
  }
}

.hero-title {
  font-family: $font-serif;
  font-size: $text-4xl;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.01em;
  margin: $space-3 0 $space-4;
  color: var(--text-primary);

  .line {
    display: block;
  }
}

.hero-sub {
  font-size: $text-lg;
  color: var(--text-secondary);
}

.hero-rule {
  width: 56px;
  height: 2px;
  background: var(--primary);
  margin-top: $space-5;
}

/* 首屏数字 */
.hero-digits {
  display: flex;
  gap: $space-7;
  margin: $space-6 0 0;
}

.digit {
  dt {
    font-family: $font-serif;
    font-size: $text-2xl;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  dd {
    margin: 2px 0 0;
    font-size: $text-xs;
    letter-spacing: 0.12em;
    color: var(--text-muted);
  }
}

/* 首屏实体照片 */
/* 外层：定位 + hover 热区（左右按钮挂在这里） */
.hero-photo-wrap {
  position: relative;
  justify-self: end;
  width: 320px;
}

/* 内层 figure：只负责「尺寸舞台」+ 静态姿态，本身不再是白纸。
 * 白边（拍立得相纸）改由每个图片图层自带，这样切换时白边与照片一起甩入。
 */
.hero-photo {
  position: relative;
  width: 100%;
  margin: 0;
  /* 白纸底色去掉：相纸效果由图层 border 提供 */
  background: transparent;
  padding: 0;
  border-radius: 4px;
  transform: rotate(-2.6deg);
  cursor: pointer;
  transition: transform 0.4s $ease-out;
  /* 图层自带阴影，figure 不再裁剪，白边才能跟着图片飞出 */
  overflow: visible;

  /* 尺寸占位：figure 内所有 img 都是绝对定位，
   * 需要一个文档流内的元素把舞台撑到「照片 3:4 + 四周白边」。
   * --photo-border / --photo-border-bottom 同时被图片层复用，保证两者严丝合缝。
   */
  --photo-border: 12px;
  --photo-border-bottom: 46px;

  /* 撑出整张相纸的高度：照片区 3:4 + 上下白边。
   * 图片层随后用 inset:0 铺满，border 在内部吃掉白边，两者严丝合缝。
   */
  &::before {
    content: '';
    display: block;
    width: 100%;
    padding-top: calc(100% * 4 / 3 + var(--photo-border) + var(--photo-border-bottom));
  }

  /* 整张相纸的尺寸 = 320 宽 × photoH 高。
   * 关键：用 box-sizing: border-box + inset: 0 铺满 figure，
   *       border 从内部吃掉空间，照片区自然等于「相纸 - 白边」，
   *       无需任何 calc 反算，也不会溢出一像素。
   */
  .hero-photo-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    border: var(--photo-border) solid var(--bg-card);
    border-bottom-width: var(--photo-border-bottom);
    border-radius: 4px;
    object-fit: cover;
    object-position: center;
    display: block;
    max-width: none;      /* 覆盖全局 img { max-width: 100% } */
    filter: saturate(0.92) contrast(0.96);
    will-change: opacity, transform;
    box-shadow: 0 26px 60px rgba(45, 42, 38, 0.18), 0 6px 14px rgba(45, 42, 38, 0.08);
  }

  /* 后出现的图层盖在前一层之上 */
  .hero-photo-img + .hero-photo-img {
    z-index: 2;
  }

  /* 日期落在下方白边区域内（白边高 46px，居中偏上一点） */
  figcaption {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 14px;
    text-align: center;
    font-family: $font-serif;
    font-size: $text-xs;
    letter-spacing: 0.08em;
    color: var(--text-muted);
    z-index: 3;
    pointer-events: none;
  }

  /* hover：整张相纸轻微立起。阴影转移到图层上，
   * 这里用 ::before 的 translate 无法带动图层，故改用「抬升整块」的方式。
   */
  &:hover {
    transform: rotate(-1.2deg) translateY(-3px);
  }
}

/* 左右切换按钮：悬浮整块区域才显现，垂直居中 */
.hero-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: $radius-full;
  background: rgba(28, 25, 22, 0.42);
  color: #fff;
  cursor: pointer;
  backdrop-filter: blur(6px);
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.24s $ease-out, background 0.2s ease, visibility 0.24s;
  z-index: 4;

  &:hover {
    background: rgba(28, 25, 22, 0.7);
  }

  &:focus-visible {
    opacity: 1;
    visibility: visible;
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
}

.hero-nav-prev {
  left: -14px;
}

.hero-nav-next {
  right: -14px;
}

.hero-photo-wrap:hover .hero-nav,
.hero-photo-wrap:focus-within .hero-nav {
  opacity: 1;
  visibility: visible;
}

@media (prefers-reduced-motion: reduce) {
  .hero-nav {
    transition: none;
  }
}

/* ===== 公共小节标题 ===== */
.section-head {
  display: flex;
  align-items: baseline;
  gap: $space-3;
  margin-bottom: $space-4;

  h2 {
    font-family: $font-serif;
    font-size: $text-xl;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .eyebrow {
    font-size: $text-xs;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
}

.more-link {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: $text-xs;
  color: var(--primary-text);
  text-decoration: none;

  &:hover {
    color: var(--primary-dark);
  }
}

/* ===== 历史上的今天（原样） ===== */
.on-this-day {
  margin-bottom: $space-7;
}

.otd-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: $space-4;
}

.otd-item {
  position: relative;
  border-radius: $radius-md;
  overflow: hidden;
  cursor: pointer;
  aspect-ratio: 4 / 3;
  background: var(--bg-light);
  border: 1px solid var(--border);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.6s $ease-out;
  }

  &:hover img {
    transform: scale(1.04);
  }

  figcaption {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    padding: $space-4 $space-3 $space-3;
    background: linear-gradient(transparent 40%, rgba(20, 18, 16, 0.66));
    color: #fff;
  }
}

.otd-ago {
  font-family: $font-serif;
  font-size: $text-xl;
  font-weight: 600;
  line-height: 1.2;
}

.otd-date {
  font-size: $text-xs;
  opacity: 0.85;
  letter-spacing: 0.04em;
  margin-top: 2px;
}

/* ===== 最近回忆（原样） ===== */
.recent {
  margin-bottom: $space-7;
}

.recent-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: $space-4;
}

.recent-item {
  position: relative;
  border-radius: $radius-md;
  overflow: hidden;
  cursor: pointer;
  aspect-ratio: 4 / 3;
  background: var(--bg-light);
  border: 1px solid var(--border);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.6s $ease-out;
  }

  &:hover img {
    transform: scale(1.04);
  }

  figcaption {
    position: absolute;
    inset: auto 0 0 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: $space-5 $space-3 $space-2;
    background: linear-gradient(transparent, rgba(20, 18, 16, 0.62));
    color: #fff;
    opacity: 0;
    transform: translateY(6px);
    transition: $transition;
  }

  &:hover figcaption {
    opacity: 1;
    transform: translateY(0);
  }
}

.recent-date {
  font-size: $text-xs;
  letter-spacing: 0.04em;
}

.recent-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: $text-xs;
  background: rgba(255, 255, 255, 0.18);
  padding: 2px 8px;
  border-radius: $radius-full;
}

/* ===== 响应式 ===== */
@media (max-width: 900px) {
  .hero {
    min-height: auto;
  }

  .hero-grid {
    grid-template-columns: 1fr;
    gap: $space-5;
  }

  .hero-photo-wrap {
    justify-self: start;
    width: 220px;
    order: -1;
  }

  /* 触屏设备没有 hover，按钮常驻但降为半透明 */
  .hero-nav {
    opacity: 0.85;
    visibility: visible;
  }

  .hero-nav-prev {
    left: -8px;
  }

  .hero-nav-next {
    right: -8px;
  }

  .hero-title {
    font-size: $text-3xl;
  }

  .hero-digits {
    gap: $space-6;
  }
}

@media (max-width: $bp-mobile) {
  .hero {
    padding: $space-5 0 $space-4;
    border-radius: $radius-md;
  }

  .hero-grid {
    padding: 0 $space-4;
  }

  .hero-title {
    font-size: $text-2xl;
  }

  /* 手机：主图排在文案与统计之后，占满宽度 */
  .hero-photo-wrap {
    order: 0;
    width: 100%;
  }

  .recent-grid,
  .otd-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

/* 平板 641–1024：回忆墙 4 列 */
@media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-tablet) {
  .recent-grid,
  .otd-grid {
    grid-template-columns: repeat(4, 1fr);
  }
}
.milestone-ribbon {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: $space-3;
  margin: 0 auto $space-6;
  max-width: 1120px;
  padding: $space-3 $space-4;
  border-radius: $radius-md;
  background: linear-gradient(135deg, color-mix(in srgb, var(--primary) 10%, var(--bg-card)), var(--bg-card));
  border: 1px solid color-mix(in srgb, var(--primary) 28%, var(--border));
  color: var(--text-primary);
  font-size: $text-sm;
  transition: transform 0.18s $ease-out, border-color 0.18s $ease-out;

  &:hover {
    transform: translateY(-1px);
    border-color: var(--primary);
  }
}

.mr-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 10px;
  border-radius: $radius-full;
  background: $primary-soft;
  color: var(--primary-text);
  font-size: $text-xs;
  font-weight: 600;
}

.mr-text {
  flex: 1;
  min-width: 200px;
  color: var(--text-secondary);

  strong {
    color: var(--text-primary);
    font-weight: 600;
  }
}

.mr-go {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: $text-xs;
  font-weight: 500;
  color: var(--primary-text);
}
</style>

