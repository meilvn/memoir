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
    <section v-if="bandItem" class="today-band" :class="{ 'tb-band--flat': bandCompact }">
      <template v-if="!bandCompact">
        <figure class="tb-hero" v-focusable @click="openBand">
          <img :src="mediaStore.getMediaUrl(bandItem.thumbnailPath)" :alt="bandItem.filename" />
          <div class="tb-shade" aria-hidden="true" />
          <span class="tb-pill">
            <AppIcon name="clock" :size="12" />
            {{ bandPill }}
          </span>
          <figcaption class="tb-txt">
            <h2 class="serif">{{ bandTitle }}</h2>
            <p class="tb-meta">
              <span>{{ formatDate(bandItem.takenAt) }}</span>
              <template v-if="bandPlace"><i class="tb-sep" />{{ bandPlace }}</template>
              <template v-if="bandIsOtd"><i class="tb-sep" />{{ bandCount }} 张</template>
            </p>
          </figcaption>
          <button class="tb-cta" type="button" @click.stop="bandIsOtd ? goBandDay() : openBand()">
            {{ bandIsOtd ? '看那一年' : '看看这张' }}<AppIcon name="arrowRight" :size="13" />
          </button>
        </figure>

        <div class="tb-side">
          <div class="tb-card">
            <div class="tb-card-h">
              <strong>今天</strong>
              <em>{{ todayLabel }}</em>
            </div>
            <div v-if="todayMedia.length" class="tb-mini">
              <button
                v-for="(m, i) in todayMedia"
                :key="m.id"
                type="button"
                class="tb-cell"
                @click="openToday(i)"
              >
                <img :src="mediaStore.thumbUrl(m, 's400') || undefined" :alt="m.filename" loading="lazy" />
                <span v-if="m.mediaType === 'VIDEO'" class="tb-vtag">视频</span>
              </button>
              <span v-if="todayMedia.length < 4" class="tb-cell more">
                {{ todayMore }}
              </span>
            </div>
            <p v-else class="tb-empty">
              今天还没有新照片，<router-link to="/upload">随手传一张</router-link>
            </p>
            <div class="tb-card-f">
              <span><b>{{ todayCount }}</b> 张 · 最近 {{ recentAgoText }}</span>
              <router-link to="/gallery">查看 →</router-link>
            </div>
          </div>

          <router-link v-if="nextMilestone" to="/milestones" class="tb-anniv">
            <span class="tb-anniv-top"><AppIcon name="calendar" :size="12" /> 家庭纪念日</span>
            <strong v-if="nextMilestone.isToday">就是今天</strong>
            <strong v-else>还有 {{ nextMilestone.daysUntilNext }} 天</strong>
            <p>{{ nextMilestone.title }}</p>
          </router-link>

          <div v-if="otdYearRows.length" class="tb-card tb-years">
            <div class="tb-card-h">
              <strong>往年今天</strong>
              <em>{{ bandMonthDay }}</em>
            </div>
            <p class="tb-years-sub">这些年的这一天，都留了痕迹</p>

            <button
              v-for="g in otdYearRows"
              :key="g.year"
              type="button"
              class="tb-yrow"
              @click="goBandYear(g.year)"
            >
              <span class="tb-y-year">
                <b class="serif">{{ g.year }}</b>
                <span>{{ g.count }} 张</span>
              </span>
              <span class="tb-y-thumbs">
                <img
                  v-for="m in g.items.slice(0, 3)"
                  :key="m.id"
                  :src="mediaStore.thumbUrl(m, 's400') || mediaStore.getMediaUrl(m.thumbnailPath) || undefined"
                  :alt="m.filename"
                  loading="lazy"
                />
                <span v-if="g.count > 3" class="tb-y-more">+{{ g.count - 3 }}</span>
              </span>
              <AppIcon class="tb-y-arrow" name="arrowRight" :size="15" />
            </button>

            <button type="button" class="tb-years-all" @click="goBandDay">
              查看所有年份的今天 →
            </button>
          </div>
        </div>
      </template>

      <!-- 右栏没有可放的第二模块时：大图占满，信息放在图外 footer，不遮挡照片 -->
      <article v-else class="tb-feature" v-focusable @click="openBand">
        <div class="tb-feature-media">
          <img :src="mediaStore.getMediaUrl(bandItem.thumbnailPath)" :alt="bandItem.filename" />
          <span class="tb-pill">
            <AppIcon name="clock" :size="12" />
            {{ bandPill }}
          </span>
        </div>
        <footer class="tb-feature-foot" @click.stop>
          <div class="tb-f-info">
            <h2 class="serif">{{ bandFlatTitle }}</h2>
            <p class="tb-f-meta">
              <span>{{ formatDate(bandItem.takenAt) }}</span>
              <template v-if="bandPlace"><i class="tb-f-sep" />{{ bandPlace }}</template>
              <template v-if="bandIsOtd"><i class="tb-f-sep" />{{ bandCount }} 张</template>
            </p>
            <p v-if="todayCount === 0" class="tb-f-upload">
              今天还没有新照片，<router-link to="/upload">随手传一张 →</router-link>
            </p>
          </div>
          <button class="tb-f-cta" type="button" @click="bandIsOtd ? goBandDay() : openBand()">
            {{ bandIsOtd ? '看那一年' : '看看这张' }}<AppIcon name="arrowRight" :size="14" />
          </button>
        </footer>
      </article>
    </section>

    <!-- ===== 快捷入口（保持原样） ===== -->
    <nav class="quick-nav">
      <div
        v-for="(card, i) in quickCards"
        :key="card.title"
        class="quick-item quick-fade-up"
        :style="{ animationDelay: `${0.45 + i * 0.1}s` }"
        v-focusable
        @click="handleQuickCard(card)"
      >
        <span class="quick-icon"><AppIcon :name="card.icon" :size="19" /></span>
        <span class="quick-text">
          <strong>{{ card.title }}</strong>
          <em>{{ card.desc }}</em>
        </span>
        <AppIcon name="chevronRight" :size="15" class="quick-arrow" />
      </div>
    </nav>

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
    <section ref="journeyEl" class="journey">
      <div class="section-head">
        <h2>时光之旅</h2>
        <span class="eyebrow">Scroll to travel</span>
      </div>

      <div v-if="journeyStory" class="journey-body">
        <figure ref="journeyPhotoWrap" class="journey-photo">
          <img
            :src="mediaStore.getMediaUrl(journeyStory.media.thumbnailPath)"
            :alt="journeyStory.media.filename"
          />
          <figcaption>{{ formatDate(journeyStory.media.takenAt) }} · {{ journeyCaptionLabel }}</figcaption>
        </figure>

        <div class="journey-text">
          <span ref="yearEl" class="journey-year">{{ journeyYear }}</span>
          <p ref="journeyKicker" class="journey-kicker">{{ journeyKickerText }}</p>
          <p ref="journeyContent" class="journey-content">{{ journeyStory.content }}</p>
          <router-link
            :to="`/media/${journeyStory.mediaId}`"
            class="journey-link"
          >
            打开这段回忆<AppIcon name="arrowRight" :size="13" />
          </router-link>
        </div>
      </div>

      <div v-else class="journey-empty">
        <EmptyMascot pose="book" color="peach"><AppIcon name="book" :size="18" /></EmptyMascot>
        <p>写下第一个故事，这里会按时间带你往回走</p>
        <router-link to="/stories" class="btn btn-primary">去写故事</router-link>
      </div>

      <div v-if="timelineYears.length" class="journey-timeline">
        <div ref="timelineLineRef" class="timeline-line" />
        <div class="timeline-nodes">
          <button
            v-for="y in timelineYears"
            :key="y.year"
            ref="timelineNodeRefs"
            type="button"
            class="timeline-node"
            :class="{ on: y.year === journeyYear, 'has-story': !!storyByYear[y.year] }"
            :title="storyByYear[y.year] ? `查看 ${y.year} 年的故事` : `前往 ${y.year} 年时间线`"
            @click="selectJourneyYear(y.year)"
          >
            {{ y.year }}
          </button>
        </div>
      </div>
    </section>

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
    <section v-if="wallColumns.length" ref="wallEl" class="story-wall">
      <div class="section-head">
        <h2>故事墙</h2>
        <span class="eyebrow">Stories · {{ stories.length }}</span>
        <router-link to="/stories" class="more-link">
          查看全部<AppIcon name="arrowRight" :size="14" />
        </router-link>
      </div>

      <div class="wall-cols">
        <div
          v-for="(col, ci) in wallColumns"
          :key="ci"
          :ref="(el) => setWallColRef(el, ci)"
          class="wall-col"
          :class="`col-${ci}`"
        >
          <article
            v-for="story in col"
            :key="story.id"
            class="wall-card"
            v-focusable
            @click="router.push(`/media/${story.mediaId}`)"
          >
            <div class="wall-img">
              <img
                :src="mediaStore.getMediaUrl(story.media?.thumbnailPath)"
                :alt="story.media?.filename"
                loading="lazy"
              />
              <span v-if="(story.extraMediaIds || []).length" class="wall-count">
                {{ 1 + story.extraMediaIds.length }} 张
              </span>
            </div>
            <div class="wall-ops">
              <FavoriteButton
                :model-value="!!favMap[story.mediaId]"
                :media-id="story.mediaId"
                variant="card"
                @update:model-value="(v) => (favMap[story.mediaId] = v)"
              />
              <button class="wall-op" title="编辑故事" @click.stop="openEdit(story)">
                <AppIcon name="edit" :size="14" />
              </button>
              <button class="wall-op danger" title="删除故事" @click.stop="confirmDelete(story)">
                <AppIcon name="trash" :size="14" />
              </button>
            </div>
            <div class="wall-memo">
              <span class="wall-date">{{ formatDate(story.media?.takenAt) }}</span>
              <p class="wall-text">{{ story.content }}</p>
            </div>
          </article>
        </div>
      </div>
    </section>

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
import { countUp } from '@/directives/reveal'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import AppIcon from '@/components/AppIcon.vue'
import Lightbox from '@/components/Lightbox.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'
import FavoriteButton from '@/components/FavoriteButton.vue'
import StoryEditModal from '@/components/StoryEditModal.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import GuestHome from '@/components/GuestHome.vue'
import { celebrateMascot } from '@/composables/useMascot'

gsap.registerPlugin(ScrollTrigger)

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
const journeyEl = ref(null)
const journeyPhotoWrap = ref(null)
const yearEl = ref(null)
const journeyKicker = ref(null)
const journeyContent = ref(null)
const timelineLineRef = ref(null)
const timelineNodeRefs = ref([])
const wallEl = ref(null)
const wallColRefs = ref([])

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

// 首屏实体照片：优先最近一张，其次最早的故事封面
/* ===== 首屏轮播池 =====
 * 来源：后端 /media/random（全库随机照片）。
 * 策略：登录后一次取 INITIAL_POOL 张，本地定时轮播；剩 REFILL_AT 张时后台补货，
 *      保证不出现「循环回同一张」的空档。接口失败则退化为「只显示一张」。
 */
const INITIAL_POOL = 20
const REFILL_SIZE = 10
const REFILL_AT = 3
const ROTATE_MS = 6000
const MAX_POOL = 60

const carouselPool = ref([])
const carouselIndex = ref(0)
const carouselPaused = ref(false)
let rotateTimer = null
let carouselTween = null
let refilling = false
// 记录当前显示的照片 id：切换期间 coverMedia 已被替换，但动画结束前点击应跳当前可见的那张
const currentPhotoId = ref(null)

/* 图层数组：由 Vue 渲染，最多保持 2 层（当前 + 正在进入的）。
 * 切换时 push 一层，动画结束后只保留最后那一层。
 * 这样做的好处：Vue 完全知道 DOM 里有几个节点，不会在 patch 时算错位置。
 */
const heroLayers = ref([])
let layerSeq = 0
const currentLayerKey = ref(null)

function setLayerRef(el, key) {
  if (!el) return
  layerRefs.set(key, el)
}
const layerRefs = new Map()

// 池子至少 2 张才轮播；少于 2 张时完全退化为静态一张
const canRotate = computed(() => authStore.isLoggedIn && carouselPool.value.length > 1)

const coverMedia = computed(() => {
  const pool = carouselPool.value
  if (pool.length) return pool[carouselIndex.value % pool.length]
  // 兜底：轮播池为空（接口失败 / 无照片）时沿用原有逻辑
  return recentMedia.value[0] || stories.value[0]?.media || null
})

// 日期单独跟随：动画中途先切到新图，日期延迟一点再变
const captionDate = ref(null)

function openCurrentPhoto() {
  const id = currentPhotoId.value || coverMedia.value?.id
  if (id) router.push(`/media/${id}`)
}

// 某个图层加载失败：清掉它，若是当前层则跳过这张继续
function onLayerError(key) {
  const layer = heroLayers.value.find((l) => l.key === key)
  if (!layer) return
  // 签名还没好时 src 是空的，这不算"图片坏了"，等签名回来会重新赋值
  if (!mediaStore.getMediaUrl(layer.thumbnailPath)) return
  // 失败层移出数组（Vue 会移除对应 DOM）
  heroLayers.value = heroLayers.value.filter((l) => l.key !== key)
  layerRefs.delete(key)
  if (key === currentLayerKey.value) {
    const badIndex = carouselPool.value.findIndex((m) => m.id === layer.mediaId)
    if (badIndex >= 0) carouselPool.value.splice(badIndex, 1)
    if (carouselPool.value.length > 1) stepCarousel(1)
  }
}

function makeLayer(media) {
  return {
    key: `L${++layerSeq}`,
    mediaId: media.id,
    thumbnailPath: media.thumbnailPath,
    alt: media.filename || '',
  }
}

async function loadCarouselPool() {
  const list = await mediaStore.fetchRandomMedia(INITIAL_POOL)
  if (!list.length) return

  carouselPool.value = list
  carouselIndex.value = 0
  currentPhotoId.value = list[0].id
  captionDate.value = list[0].takenAt
  // 初始只放一层
  heroLayers.value = [makeLayer(list[0])]
  currentLayerKey.value = heroLayers.value[0].key
}

// 轮播池不可用时，用最近回忆 / 故事封面兜底渲染静态一张，
// 保证首屏照片区域不会因为接口失败而整体空白。
function fallbackCover() {
  if (heroLayers.value.length) return
  const m = recentMedia.value[0] || stories.value[0]?.media
  if (!m?.thumbnailPath) return
  heroLayers.value = [makeLayer(m)]
  currentLayerKey.value = heroLayers.value[0].key
  captionDate.value = m.takenAt
  currentPhotoId.value = m.id
}

// 预加载：切换前先把下一张图塞进浏览器缓存，避免淡入时才拉取
function preloadNext() {
  const pool = carouselPool.value
  if (pool.length < 2) return
  const next = pool[(carouselIndex.value + 1) % pool.length]
  const url = mediaStore.getMediaUrl(next.thumbnailPath)
  if (url) new Image().src = url
}

// 补货：快播完时后台追加，按 id 去重，避免重复出现
async function refillPool() {
  if (refilling) return
  refilling = true
  try {
    const more = await mediaStore.fetchRandomMedia(REFILL_SIZE)
    if (!more.length) return
    const seen = new Set(carouselPool.value.map((m) => m.id))
    const fresh = more.filter((m) => !seen.has(m.id))
    if (!fresh.length) return

    carouselPool.value.push(...fresh)
    // 池子过长时裁掉已播过的部分，保持索引指向当前这张
    if (carouselPool.value.length > MAX_POOL) {
      const drop = carouselPool.value.length - 40
      carouselPool.value.splice(0, drop)
      carouselIndex.value = Math.max(carouselIndex.value - drop, 0)
    }
  } finally {
    refilling = false
  }
}

function startAutoRotate() {
  stopAutoRotate()
  if (!canRotate.value || isReduced()) return
  rotateTimer = setInterval(() => {
    // 悬停中 / 页面不可见 / 已有转场在跑时不自动切
    if (carouselPaused.value || document.hidden || carouselTween?.isActive()) return
    stepCarousel(1)
  }, ROTATE_MS)
}

function stopAutoRotate() {
  if (rotateTimer) {
    clearInterval(rotateTimer)
    rotateTimer = null
  }
}

function pauseCarousel() {
  carouselPaused.value = true
}

function resumeCarousel() {
  carouselPaused.value = false
}

/* 切换核心：方案三「拍立得卡片甩入」
 * 新图带旋转从侧下方甩入并回弹，终点即静态姿态；旧图向上淡出。
 *
 * 实现要点：
 * 1. 图层由 Vue 的 v-for 渲染（heroLayers），绝不在 JS 里 insertBefore，
 *    否则 Vue patch 时会算错节点位置，导致旧图层越积越多。
 * 2. GSAP 只负责给「已存在的 DOM 节点」加动画，不负责增删节点。
 * 3. 动画结束后把数组裁到只剩最后一层，Vue 自动移除旧节点。
 */
function stepCarousel(dir) {
  const pool = carouselPool.value
  if (pool.length < 2) return
  if (carouselTween?.isActive()) return

  const nextIndex = (carouselIndex.value + dir + pool.length) % pool.length
  const nextData = pool[nextIndex]
  const nextUrl = mediaStore.getMediaUrl(nextData.thumbnailPath)
  if (!nextUrl) return

  const oldLayer = heroLayers.value[heroLayers.value.length - 1]
  if (!oldLayer) return

  // 1) 先把新层加入数组，Vue 会渲染出新的 <img>
  const newLayer = makeLayer(nextData)
  heroLayers.value = [...heroLayers.value, newLayer]

  // 2) 等 Vue 把 DOM 渲染出来（nextTick 之后 ref 才可用）
  nextTick(() => {
    const oldEl = layerRefs.get(oldLayer.key)
    const newEl = layerRefs.get(newLayer.key)
    if (!oldEl || !newEl) {
      // DOM 没准备好：回滚，避免卡在中间态
      heroLayers.value = [oldLayer]
      return
    }

    // 新层先设好起始状态，避免「原尺寸闪一下」
    gsap.set(newEl, { x: dir * 90, y: 28, rotate: dir * 9, scale: 0.94, opacity: 0 })

    const play = () => {
      carouselIndex.value = nextIndex
      currentPhotoId.value = nextData.id
      currentLayerKey.value = newLayer.key

      carouselTween = gsap
        .timeline({
          onComplete: () => {
            // 只保留最新一层，Vue 自动移除旧的 DOM 节点
            heroLayers.value = [newLayer]
            gsap.set(newEl, { clearProps: 'all' })
            carouselTween = null
            preloadNext()
            if (pool.length - carouselIndex.value <= REFILL_AT) refillPool()
          },
        })
        // 旧相纸：向上退场 + 缩小淡出，让位给新相纸
        .to(
          oldEl,
          { opacity: 0, y: -26, scale: 0.94, duration: 0.4, ease: 'power2.in' },
          0,
        )
        .to(
          newEl,
          { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1, duration: 0.8, ease: 'back.out(1.5)' },
          0.1,
        )

      // 日期错开 0.2s，做出层次
      const cap = heroPhotoEl.value?.querySelector('figcaption')
      if (cap) {
        gsap.to(cap, {
          opacity: 0,
          y: 4,
          duration: 0.2,
          ease: 'power1.in',
          delay: 0.18,
          onComplete: () => {
            captionDate.value = nextData.takenAt
            gsap.fromTo(
              cap,
              { opacity: 0, y: -4 },
              { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out', clearProps: 'opacity,transform' },
            )
          },
        })
      }
    }

    // 3) 等新图解码完成再播动画，避免空白帧
    if (newEl.complete && newEl.naturalWidth > 0) {
      play()
    } else {
      newEl.addEventListener('load', play, { once: true })
      newEl.addEventListener(
        'error',
        () => {
          // 这一张失败：撤掉新层，跳过它继续下一张
          heroLayers.value = [oldLayer]
          layerRefs.delete(newLayer.key)
          const badIndex = pool.findIndex((m) => m.id === nextData.id)
          if (badIndex >= 0) pool.splice(badIndex, 1)
          if (pool.length > 1) stepCarousel(dir)
        },
        { once: true },
      )
    }
  })
}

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

function setWallColRef(el, i) {
  if (el) wallColRefs.value[i] = el
}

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

/* ===== GSAP 动效 ===== */
let ctx = null

function isReduced() {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-animations') === 'off') {
    return true
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function initMotion() {
  if (isReduced()) return // 尊重系统设置，直接停在终态

  ctx = gsap.context(() => {
    // 1) 首屏文字：两行依次上浮入场
    if (titleEl.value) {
      gsap.from(titleEl.value.querySelectorAll('.line'), {
        opacity: 0,
        y: 26,
        duration: 0.95,
        stagger: 0.14,
        ease: 'power2.out',
      })
    }
    if (ruleEl.value) {
      gsap.from(ruleEl.value, {
        scaleX: 0,
        opacity: 0,
        transformOrigin: 'left center',
        duration: 0.8,
        delay: 0.35,
        ease: 'power2.out',
      })
    }

    // 2) 首屏实体照片：从下方浮起并旋正
    // 注意：入场动画作用在外层 .hero-photo（figure）上，
    //      而轮播转场作用在内层 .hero-photo-img 上，两者互不覆盖。
    const heroFigure = heroPhotoEl.value?.querySelector('.hero-photo')
    if (heroFigure) {
      gsap.fromTo(
        heroFigure,
        { y: 26, opacity: 0, rotate: 0, scale: 0.96 },
        { y: 0, opacity: 1, rotate: -2.6, scale: 1, duration: 1.1, delay: 0.15, ease: 'power3.out' },
      )
      // 动画结束后交还 CSS，保证 hover 的 rotate/位移还能生效
      gsap.delayedCall(1.3, () => {
        if (heroFigure) gsap.set(heroFigure, { clearProps: 'transform,opacity' })
        // 入场结束，开始自动轮播
        startAutoRotate()
      })
    } else {
      startAutoRotate()
    }

    // 3) 数字递增：沿用现有 countUp，不另造一套
    if (photosRef.value) countUp(photosRef.value, stats.value.photos || 0, 900)
    if (storiesRef.value) countUp(storiesRef.value, stats.value.noteCount || 0, 1050)

    // 4) 首屏随滚动轻微上移淡出
    if (heroEl.value) {
      gsap.to(heroCopyEl.value, {
        y: -36,
        opacity: 0.55,
        ease: 'none',
        scrollTrigger: { trigger: heroEl.value, start: 'top top', end: 'bottom top', scrub: true },
      })
    }

    // 5) 时光之旅：照片揭幕、年份聚焦、正文错峰、时间轴生长
    if (journeyEl.value && journeyStory.value) {
      gsap.set(journeyPhotoWrap.value, { clipPath: 'inset(100% 0% 0% 0%)', scale: 1.06 })
      gsap.set(yearEl.value, { opacity: 0, filter: 'blur(14px)' })

      ScrollTrigger.create({
        trigger: journeyEl.value,
        start: 'top 78%',
        once: true,
        onEnter: () => {
          gsap.to(journeyPhotoWrap.value, {
            clipPath: 'inset(0% 0% 0% 0%)',
            scale: 1,
            duration: 1.05,
            ease: 'power3.out',
          })
          gsap.to(yearEl.value, {
            opacity: 1,
            filter: 'blur(0px)',
            duration: 1,
            ease: 'power2.out',
          })
          gsap.from([journeyKicker.value, journeyContent.value], {
            y: 18,
            opacity: 0,
            duration: 0.75,
            stagger: 0.18,
            delay: 0.15,
            ease: 'power2.out',
          })
          if (timelineLineRef.value) {
            gsap.from(timelineLineRef.value, {
              scaleX: 0,
              transformOrigin: 'left center',
              duration: 1.1,
              delay: 0.2,
              ease: 'power2.inOut',
            })
          }
          if (timelineNodeRefs.value.length) {
            gsap.from(timelineNodeRefs.value, {
              opacity: 0,
              y: 8,
              duration: 0.5,
              stagger: 0.1,
              delay: 0.35,
            })
          }
        },
      })
    }

    // 6) 故事墙：三列视差 + 卡片错峰入场
    if (wallEl.value) {
      wallColRefs.value.forEach((col, i) => {
        if (!col) return
        const dist = [-44, -12, 26][i] ?? 0
        gsap.to(col, {
          y: dist,
          ease: 'none',
          scrollTrigger: { trigger: wallEl.value, start: 'top bottom', end: 'bottom top', scrub: 1 },
        })
      })

      const cards = wallEl.value.querySelectorAll('.wall-card')
      if (cards.length) {
        gsap.from(cards, {
          y: 22,
          opacity: 0,
          duration: 0.6,
          stagger: 0.07,
          ease: 'power2.out',
          scrollTrigger: { trigger: wallEl.value, start: 'top 82%', once: true },
        })
      }
    }
  }, rootEl.value)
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
  stopAutoRotate()
  carouselTween?.kill()
  carouselTween = null
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('keydown', onKeydown)
  if (ctx) ctx.revert()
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

/* ===== 那年今天：首屏照片版块 ===== */
.today-band {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: $space-5;
  margin: 0 auto $space-6;
  max-width: 1240px;
  padding: 0 $space-6;
}

.tb-hero {
  position: relative;
  margin: 0;
  height: 400px;
  border-radius: $radius-xl;
  overflow: hidden;
  cursor: pointer;
  box-shadow: 0 18px 44px rgba(60, 40, 28, 0.16);
  transition: $transition;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.5s $ease-out;
  }

  &:hover img { transform: scale(1.02); }
  &:hover .tb-cta { background: rgba(255, 255, 255, 0.26); }
}

.tb-shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(20, 14, 10, 0.18) 0%, rgba(20, 14, 10, 0) 34%, rgba(20, 14, 10, 0.62) 100%);
}

.tb-pill {
  position: absolute;
  top: 18px;
  left: 18px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px;
  border-radius: $radius-full;
  background: rgba(255, 255, 255, 0.2);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.34);
  color: #fff;
  font-size: $text-xs;
  letter-spacing: 0.02em;
}

.tb-txt {
  position: absolute;
  left: 24px;
  right: 130px;
  bottom: 20px;
  color: #fff;

  h2 {
    font-family: $font-serif;
    font-size: $text-3xl;
    font-weight: 600;
    letter-spacing: 1px;
    margin-bottom: 8px;
    text-shadow: 0 2px 16px rgba(0, 0, 0, 0.35);
  }
}

.tb-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
  font-size: $text-sm;
  color: rgba(255, 255, 255, 0.86);
}

.tb-sep {
  width: 1px;
  height: 11px;
  background: rgba(255, 255, 255, 0.35);
}

.tb-cta {
  position: absolute;
  right: 20px;
  bottom: 18px;
  height: 36px;
  padding: 0 15px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: $radius-full;
  border: 1px solid rgba(255, 255, 255, 0.4);
  background: rgba(255, 255, 255, 0.16);
  backdrop-filter: blur(12px);
  color: #fff;
  font-size: $text-sm;
  font-weight: 600;
  cursor: pointer;
  transition: $transition-fast;
}

.tb-side {
  display: flex;
  flex-direction: column;
  gap: $space-4;
  min-width: 0;
}

.tb-card {
  // 纸卡恒为浅色底，显式声明墨色，避免深色模式继承全局浅色文字
  color: $text-primary;
  background: $bg-card;
  border: 1px solid $border;
  border-radius: $radius-lg;
  padding: $space-4;
}

.tb-card-h {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: $space-3;

  strong { color: $text-primary; font-family: $font-serif; font-size: $text-lg; font-weight: 600; }
  em { font-style: normal; font-size: $text-xs; color: $text-muted; }
}

.tb-mini {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.tb-cell {
  position: relative;
  height: 76px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  overflow: hidden;
  cursor: pointer;
  background: $bg-light;

  img { width: 100%; height: 100%; object-fit: cover; display: block; }

  &.more {
    display: flex;
    align-items: center;
    justify-content: center;
    background: $primary-ghost;
    color: $primary-text;
    font-size: $text-xs;
    cursor: default;
  }
}

.tb-vtag {
  position: absolute;
  right: 5px;
  bottom: 5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  font-size: 0.6rem;
}

.tb-empty {
  font-size: $text-sm;
  color: $text-muted;
  line-height: 1.7;

  a { color: $primary-text; }
}

.tb-card-f {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: $space-3;
  font-size: $text-xs;
  color: $text-muted;

  b { color: $primary-text; font-weight: 600; }
  a { color: $primary-text; }
}

.tb-anniv {
  display: block;
  padding: $space-4;
  border-radius: $radius-lg;
  border: 1px solid #ebd3c3;
  background: linear-gradient(150deg, #fdf3ed, #f6e6da);
  text-decoration: none;

  .tb-anniv-top {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: $text-xs;
    letter-spacing: 0.05em;
    color: $primary-text;
  }

  strong {
    display: block;
    margin: 10px 0 3px;
    font-family: $font-serif;
    font-size: $text-xl;
    font-weight: 600;
    color: #7a3a22;
  }

  p {
    font-size: $text-xs;
    color: #8a6a58;
  }
}

/* ===== 往年今天年份卡 ===== */
.tb-years {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.tb-years-sub {
  margin: -4px 0 6px;
  font-size: $text-xs;
  color: $text-muted;
}

.tb-yrow {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 11px 0;
  border: 0;
  border-top: 1px solid #f2ece3;
  background: transparent;
  color: $text-primary;
  text-align: left;
  cursor: pointer;

  &:first-of-type { border-top: 0; }
  &:hover .tb-y-arrow { color: $primary-text; transform: translateX(2px); }
}

.tb-y-year {
  flex: 0 0 48px;

  b {
    display: block;
    font-size: $text-lg;
    font-weight: 650;
    color: #4a3b2f;
    line-height: 1.15;
  }

  span { font-size: 11px; color: #b3a698; }
}

.tb-y-thumbs {
  flex: 1;
  display: flex;
  gap: 7px;
  min-width: 0;

  img {
    width: 58px;
    height: 46px;
    object-fit: cover;
    border-radius: 9px;
    box-shadow: 0 4px 10px -6px rgba(80, 50, 30, 0.5);
  }
}

.tb-y-more {
  width: 58px;
  height: 46px;
  border-radius: 9px;
  background: #f4eee6;
  color: #9a8b7c;
  font-size: $text-xs;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.tb-y-arrow {
  flex: 0 0 auto;
  color: #c9b7a6;
  transition: $transition-fast;
}

.tb-years-all {
  margin-top: auto;
  padding: 12px 0 0;
  border: 0;
  border-top: 1px dashed $border;
  background: transparent;
  color: $primary-text;
  font-size: $text-xs;
  font-weight: 600;
  cursor: pointer;
}

/* 纸卡恒为白底：深色模式下把偏浅的辅助墨色压深到可读对比度 */
:global(html[data-theme='dark']) .tb-card .tb-y-year span,
:global(html[data-theme='dark']) .tb-card .tb-y-more {
  color: $text-muted;
}

:global(html[data-theme='dark']) .tb-card .tb-y-arrow {
  color: $text-muted;
}

/* ===== 无右栏模块时：图下信息栏布局 ===== */
.today-band.tb-band--flat {
  grid-template-columns: minmax(0, 1fr);
}

.tb-feature {
  background: $bg-card;
  border: 1px solid $border;
  border-radius: $radius-xl;
  overflow: hidden;
  box-shadow: 0 18px 44px rgba(60, 40, 28, 0.14);
  cursor: pointer;
  transition: $transition;

  &:hover { box-shadow: 0 22px 52px rgba(60, 40, 28, 0.18); }
  &:hover .tb-feature-media img { transform: scale(1.015); }
}

.tb-feature-media {
  position: relative;
  height: 360px;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.5s $ease-out;
  }
}

.tb-feature-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-5;
  padding: 18px 24px 20px;
}

.tb-f-title {
  font-size: 23px;
  font-weight: 600;
  color: #33271f;
  margin-bottom: 6px;
}

.tb-f-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
  font-size: $text-xs;
  color: $text-muted;
}

.tb-f-sep {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #d2c5b8;
}

.tb-f-upload {
  margin-top: 9px;
  font-size: $text-xs;
  color: #a99b8d;

  a {
    color: $primary-text;
    font-weight: 600;
    text-decoration: none;
  }
}

.tb-f-cta {
  flex: 0 0 auto;
  height: 40px;
  padding: 0 20px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  border-radius: $radius-full;
  background: $primary;
  color: #fff;
  font-size: $text-sm;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 10px 20px -12px rgba(201, 111, 74, 0.9);
  transition: $transition-fast;

  &:hover { background: $primary-dark; }
}

/* ===== 快捷入口（原样） ===== */
.quick-nav {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: $space-3;
  padding: $space-5 0 $space-7;
  border-top: 1px solid var(--border);
}

.quick-item {
  display: flex;
  align-items: center;
  gap: $space-3;
  padding: $space-4;
  border: 1px solid var(--border);
  border-radius: $radius-md;
  background: var(--bg-card);
  text-decoration: none;
  color: inherit;
  cursor: pointer;
  transform: translateY(0);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.3s cubic-bezier(0.4, 0, 0.2, 1), border-color 0.3s ease;

  &:hover {
    border-color: var(--primary);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.1), 0 2px 6px rgba(0, 0, 0, 0.06);
    transform: translateY(-4px);

    .quick-icon {
      background: var(--primary);
      color: #fff;
      transform: scale(1.05);
    }

    .quick-arrow {
      opacity: 1;
      transform: translateX(3px);
    }
  }
}

.quick-icon {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: $primary-soft;
  color: var(--primary);
  display: grid;
  place-items: center;
  flex-shrink: 0;
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), background 0.3s ease, color 0.3s ease;
}

.quick-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  line-height: 1.4;

  strong {
    font-size: $text-base;
    font-weight: 600;
  }

  em {
    font-style: normal;
    font-size: $text-xs;
    color: var(--text-muted);
    margin-top: 2px;
  }
}

.quick-arrow {
  color: var(--text-muted);
  opacity: 0;
  transition: $transition;
}

@keyframes hero-fade-down {
  from { opacity: 0; transform: translateY(-10px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes hero-fade-up {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}

.hero-fade-down {
  animation: hero-fade-down 0.5s $ease-out both;
}

.hero-fade-up {
  animation: hero-fade-up 0.55s $ease-out 0.35s both;
}

.quick-item.quick-fade-up {
  animation: hero-fade-up 0.45s $ease-out both;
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

/* ===== 时光之旅 ===== */
.journey {
  padding: $space-7 0;
  border-top: 1px solid var(--border);
}

.journey-body {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  gap: $space-7;
  align-items: start;
}

.journey-photo {
  background: var(--bg-card);
  border: 1px solid var(--border);
  padding: 12px;
  border-radius: 3px;
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.14);
  overflow: hidden;

  img {
    width: 100%;
    aspect-ratio: 3 / 2;
    object-fit: cover;
    display: block;
    filter: saturate(0.9);
  }

  figcaption {
    font-size: $text-xs;
    color: var(--text-muted);
    letter-spacing: 0.06em;
    margin-top: $space-2;
  }
}

.journey-text {
  position: relative;
  padding-top: $space-4;
  min-width: 0;
}

.journey-year {
  position: absolute;
  right: 0;
  top: -12px;
  font-family: $font-serif;
  font-size: 76px;
  font-weight: 600;
  line-height: 1;
  color: rgba(var(--primary-rgb), 0.16);
  pointer-events: none;
}

.journey-kicker {
  position: relative;
  z-index: 1;
  font-size: $text-xs;
  letter-spacing: 0.16em;
  color: var(--primary-text);
  margin-bottom: $space-3;
}

.journey-content {
  position: relative;
  z-index: 1;
  font-family: $font-serif;
  font-size: $text-base;
  line-height: 2;
  color: var(--text-secondary);
  white-space: pre-line;
  display: -webkit-box;
  -webkit-line-clamp: 6;
  line-clamp: 6;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.journey-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: $space-3;
  font-size: $text-xs;
  color: var(--primary-text);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.journey-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $space-3;
  padding: $space-6;
  border: 1px dashed var(--border-strong);
  border-radius: $radius-lg;
  color: var(--text-secondary);

  p {
    margin: 0;
    font-size: $text-sm;
  }
}

.journey-timeline {
  margin-top: $space-7;
  padding: 0 2px;
}

.timeline-line {
  height: 1px;
  background: var(--border-strong);
}

.timeline-nodes {
  display: flex;
  justify-content: space-between;
  margin-top: -1px;
}

.refresh-picks {
  background: none;
  border: none;
  padding: 2px 6px;
  border-radius: $radius-sm;
  cursor: pointer;
  font-family: inherit;

  &:hover:not(:disabled) {
    background: $primary-soft;
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
}

.timeline-node {
  position: relative;
  padding: $space-4 4px 2px;
  border: none;
  background: none;
  font-family: inherit;
  font-size: $text-xs;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  cursor: pointer;
  transition: color 0.15s $ease-out;

  &::before {
    content: '';
    position: absolute;
    top: -4px;
    left: 4px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--border-strong);
    transition: background-color 0.15s $ease-out, transform 0.15s $ease-out, box-shadow 0.15s $ease-out;
  }

  &.has-story::before {
    background: var(--primary-light);
  }

  &:hover {
    color: var(--primary-text);

    &::before {
      background: var(--primary);
      transform: scale(1.2);
    }
  }

  &.on {
    color: var(--primary-text);
    font-weight: 600;

    &::before {
      background: var(--primary);
      box-shadow: 0 0 0 4px rgba(var(--primary-rgb), 0.16);
    }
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

/* ===== 故事墙 ===== */
.story-wall {
  padding: $space-7 0 $space-8;
  border-top: 1px solid var(--border);
}

.wall-cols {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $space-5;
  align-items: start;
}

.wall-col {
  display: flex;
  flex-direction: column;
  gap: $space-5;
  will-change: transform;

  &.col-1 {
    margin-top: $space-5;
  }

  &.col-2 {
    margin-top: $space-7;
  }
}

.wall-card {
  position: relative;
  background: var(--bg-card);
  border: 1px solid var(--border);
  padding: 8px;
  border-radius: 3px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.12);
  cursor: pointer;
  transition: transform 0.35s $ease-out, box-shadow 0.35s $ease-out;

  .wall-img {
    position: relative;
    border-radius: 3px;
    overflow: hidden;

    img {
      width: 100%;
      object-fit: cover;
      display: block;
      filter: saturate(0.9) contrast(0.97);
    }
  }

  &:nth-child(odd) .wall-img img {
    aspect-ratio: 4 / 3;
  }

  &:nth-child(even) .wall-img img {
    aspect-ratio: 3 / 2;
  }

  &:hover {
    transform: translateY(-3px);
    box-shadow: 0 20px 44px rgba(45, 42, 38, 0.18);

    .wall-ops {
      opacity: 1;
      transform: translateY(0);
    }
  }
}

.wall-count {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 1px 7px;
  border-radius: $radius-full;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 11px;
}

.wall-ops {
  position: absolute;
  top: 16px;
  right: 16px;
  display: flex;
  gap: 6px;
  opacity: 0;
  transform: translateY(-4px);
  transition: opacity 0.24s $ease-out, transform 0.24s $ease-out;
}

.wall-op {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: $radius-full;
  background: rgba(28, 25, 22, 0.45);
  color: #fff;
  cursor: pointer;
  backdrop-filter: blur(4px);
  transition: $transition-fast;

  &:hover {
    background: rgba(28, 25, 22, 0.62);
  }

  &.danger:hover {
    background: var(--error);
  }
}

.wall-memo {
  padding: $space-3 $space-1 $space-1;

  .wall-date {
    display: block;
    font-size: 10px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
    margin-bottom: 5px;
  }

  .wall-text {
    font-family: $font-serif;
    font-size: $text-sm;
    line-height: 1.85;
    color: var(--text-secondary);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
}

/* ===== 响应式 ===== */
@media (max-width: 900px) {
  /* 那年今天：平板/手机堆叠成上下 */
  .today-band {
    grid-template-columns: minmax(0, 1fr);
    gap: $space-4;
    padding: 0 $space-4;
  }

  .tb-hero { height: 320px; }

  .tb-feature-media { height: 280px; }

  .tb-feature-foot {
    flex-wrap: wrap;
    gap: $space-3;
    padding: 16px 18px 18px;
  }

  .tb-f-cta { margin-left: auto; }

  .tb-txt h2 { font-size: $text-2xl; }

  .tb-side { flex-direction: row; }

  .tb-card { flex: 1; }

  .tb-anniv { flex: 0 0 180px; }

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

  .journey-body {
    grid-template-columns: 1fr;
    gap: $space-5;
  }

  .journey-year {
    font-size: 56px;
  }

  .wall-cols {
    grid-template-columns: 1fr;
  }

  .wall-col {
    margin-top: 0 !important;
  }

  .wall-ops {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: $bp-mobile) {
  /* 那年今天：手机上大图压到 240，右侧两卡上下排 */
  .today-band { margin-bottom: $space-5; }

  .tb-hero { height: 240px; border-radius: $radius-lg; }

  .tb-feature-media { height: 220px; }

  .tb-feature-foot {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }

  .tb-f-title { font-size: $text-xl; }

  .tb-f-cta {
    align-self: flex-end;
    margin-left: 0;
  }

  .tb-pill { top: 12px; left: 12px; height: 25px; font-size: 0.7rem; }

  .tb-txt {
    left: 14px;
    right: 14px;
    bottom: 14px;

    h2 { font-size: $text-xl; margin-bottom: 5px; }
  }

  .tb-meta { font-size: $text-xs; gap: 7px; }

  .tb-cta { display: none; }

  .tb-side { flex-direction: column; }

  .tb-anniv { flex: none; }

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

  /* 快捷入口 2×2，卡片纵向排布 */
  .quick-nav {
    grid-template-columns: repeat(2, 1fr);
  }

  .quick-item {
    flex-direction: column;
    align-items: flex-start;
    gap: $space-2;
  }

  .recent-grid,
  .otd-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .journey {
    padding: $space-6 0;
  }

  .timeline-nodes {
    flex-wrap: wrap;
    gap: $space-3;
  }
}

/* 平板 641–1024：快捷入口与回忆墙 4 列 */
@media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-tablet) {
  .quick-nav {
    grid-template-columns: repeat(4, 1fr);
  }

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

