<template>
  <!--
    小陶对话面板（阶段 1：本地规则引擎，零外网请求）
    - 由 PetMascot 点击唤起；面板与小陶本体联动（思考/说话/开心三种表情）
    - 所有查询都复用现有的 GET /media、/media/stats、/media/on-this-day、/notes/my
      等已鉴权接口，不新增任何后端能力，因此不存在越权面
    - 阶段 2 接 LLM 时，只需把 respond() 里的 parseQuery 换成远端解析，
      消息流、结果卡片、表情联动这些都不需要改
  -->
  <Teleport to="body">
    <transition name="xt-panel">
      <section
        v-if="open"
        ref="panelEl"
        class="xt-panel"
        :class="{ 'is-narrow': isNarrow }"
        :style="panelPos"
        role="dialog"
        aria-label="小陶助手"
      >
        <header class="xt-head">
          <div class="xt-avatar" aria-hidden="true">
            <svg viewBox="0 0 100 110">
              <path class="cap" d="M6,58 C6,20 26,8 50,8 C74,8 94,20 94,58 Q50,70 6,58 Z" />
              <path class="gill" d="M10,56 Q50,70 90,56 L90,62 Q50,76 10,62 Z" />
              <path class="stem" d="M27,54 L73,54 L70,94 Q50,103 30,94 Z" />
              <circle class="spot" cx="30" cy="28" r="6" />
              <circle class="spot" cx="66" cy="22" r="5" />
              <circle class="pupil" cx="41" cy="68" r="5.5" />
              <circle class="pupil" cx="59" cy="68" r="5.5" />
              <ellipse class="cheek" cx="32" cy="78" rx="4.5" ry="3" />
              <ellipse class="cheek" cx="68" cy="78" rx="4.5" ry="3" />
            </svg>
          </div>
          <div class="xt-title">
            <strong>小陶</strong>
            <span>帮你找回忆</span>
          </div>
          <button
            v-if="messages.length"
            class="xt-clear"
            title="清空对话记录"
            aria-label="清空对话记录"
            @click="resetChat"
          >
            <AppIcon name="trash" :size="15" />
          </button>
          <button class="xt-close" title="收起小陶" aria-label="收起小陶" @click="emit('close')">
            <AppIcon name="close" :size="16" />
          </button>
        </header>

        <div ref="listEl" class="xt-body">
          <div
            v-for="msg in messages"
            :key="msg.id"
            class="xt-msg"
            :class="msg.role === 'user' ? 'from-user' : 'from-bot'"
          >
            <div v-if="msg.role === 'bot'" class="xt-bubble bot">
              <p class="xt-text">{{ msg.text }}</p>

              <div v-if="msg.chips?.length" class="xt-chips">
                <span v-for="chip in msg.chips" :key="chip" class="xt-chip">{{ chip }}</span>
              </div>

              <!-- 检索结果 -->
              <div v-if="msg.type === 'media' && msg.items?.length" class="xt-grid">
                <router-link
                  v-for="item in msg.items"
                  :key="item.id"
                  :to="`/media/${item.id}`"
                  class="xt-cell"
                  :title="item.filename"
                  @click="emit('close')"
                >
                  <img :src="thumbUrl(item.thumbnailPath)" :alt="item.filename" loading="lazy" />
                  <i v-if="item.mediaType === 'VIDEO'" class="xt-badge">
                    <AppIcon name="play" :size="10" />
                  </i>
                  <i v-if="item.isFavorite" class="xt-badge fav">
                    <AppIcon name="heart" :size="10" />
                  </i>
                </router-link>
              </div>
              <p v-else-if="msg.type === 'media'" class="xt-empty">这条线索没找到照片，换个说法我再找找～</p>

              <!-- 更多结果入口 -->
              <div v-if="msg.type === 'media' && msg.total > msg.items.length" class="xt-more">
                <router-link :to="msg.moreTo" class="xt-more-link" @click="emit('close')">
                  还有 {{ msg.total - msg.items.length }} 张，去画廊看全部
                  <AppIcon name="arrowRight" :size="13" />
                </router-link>
              </div>

              <!-- 统计卡片 -->
              <div v-if="msg.type === 'stats' && msg.stats" class="xt-stats">
                <div class="xt-stat">
                  <b>{{ msg.stats.total }}</b>
                  <span>条回忆</span>
                </div>
                <div class="xt-stat">
                  <b>{{ msg.stats.photos }}</b>
                  <span>张照片</span>
                </div>
                <div class="xt-stat">
                  <b>{{ msg.stats.videos }}</b>
                  <span>段视频</span>
                </div>
                <div class="xt-stat">
                  <b>{{ msg.stats.favorites }}</b>
                  <span>已收藏</span>
                </div>
                <p v-if="msg.stats.span" class="xt-span-note">
                  从 {{ msg.stats.span.from }} 年一直到 {{ msg.stats.span.to }} 年
                </p>
              </div>

              <!-- 时间线 -->
              <div v-if="msg.type === 'timeline' && msg.timeline?.length" class="xt-timeline">
                <router-link
                  v-for="row in msg.timeline"
                  :key="row.year"
                  :to="`/media/${row.sampleId}`"
                  class="xt-year"
                  :title="`先看一眼 ${row.year} 年的一张照片`"
                  @click="emit('close')"
                >
                  <span class="xt-year-num">{{ row.year }}</span>
                  <span class="xt-year-bar" :style="{ width: barWidth(row.count, msg.maxCount) }" />
                  <span class="xt-year-count">{{ row.count }}</span>
                </router-link>
              </div>

              <!-- 故事列表 -->
              <div v-if="msg.type === 'stories' && msg.stories?.length" class="xt-stories">
                <router-link
                  v-for="note in msg.stories"
                  :key="note.id"
                  :to="`/media/${note.mediaId}`"
                  class="xt-story"
                  @click="emit('close')"
                >
                  <span class="xt-story-text">{{ note.content }}</span>
                  <span class="xt-story-tags">
                    <i v-for="t in (note.tags || []).slice(0, 3)" :key="t">#{{ t }}</i>
                  </span>
                </router-link>
              </div>
            </div>

            <div v-else class="xt-bubble user">
              <p class="xt-text">{{ msg.text }}</p>
            </div>
          </div>

          <!-- 思考中气泡 -->
          <div v-if="thinking" class="xt-msg from-bot">
            <div class="xt-bubble bot typing">
              <i /><i /><i />
            </div>
          </div>
        </div>

        <footer class="xt-foot">
          <div v-if="showQuick" class="xt-quick">
            <button
              v-for="p in QUICK_PROMPTS"
              :key="p.text"
              class="xt-quick-btn"
              @click="submit(p.text)"
            >
              {{ p.label }}
            </button>
          </div>
          <form class="xt-input" @submit.prevent="submit(draft)">
            <input
              ref="inputEl"
              v-model="draft"
              type="text"
              maxlength="60"
              placeholder="问问小陶：去年的照片、我的收藏…"
              aria-label="向小陶提问"
            />
            <button type="submit" class="xt-send" :disabled="!draft.trim() || thinking" aria-label="发送">
              <AppIcon name="arrowRight" :size="16" />
            </button>
          </form>
        </footer>
      </section>
    </transition>
  </Teleport>
</template>

<script setup>
import { ref, watch, nextTick, computed, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { mediaApi, notesApi, API_BASE, peekSignedUrl } from '@/api'
import { prefetchSignedUrls, signOne } from '@/composables/useSignedUrl'
import { parseQuery, describeParams, QUICK_PROMPTS } from '@/composables/xiaotaoParser'
import { loadMessages, saveMessages, clearMessages } from '@/composables/useChatStore'
import { useAuthStore } from '@/stores/auth'

// 结果卡片里的缩略图：签名地址同步取缓存，未命中则空串（占位底色）+ 后台补签。
// signedTick 作为响应式依赖，签名返回后自增，触发图片重新渲染。
const signedTick = ref(0)
function thumbUrl(path) {
  void signedTick.value
  if (!path) return ''
  const hit = peekSignedUrl(path)
  if (hit) return `${API_BASE}${hit}`
  signOne(path).then((s) => { if (s) signedTick.value++ })
  return ''
}

const props = defineProps({
  open: { type: Boolean, default: false },
  // 小陶本体所在的屏幕坐标，面板据此贴到气泡一侧
  anchor: { type: Object, default: () => ({ x: 0, y: 0 }) },
})

const emit = defineEmits(['close', 'state'])

const router = useRouter()
const authStore = useAuthStore()
const panelEl = ref(null)
const listEl = ref(null)
const inputEl = ref(null)
const draft = ref('')
const thinking = ref(false)
const isNarrow = ref(false)
// 内联定位（left / bottom / --xt-bottom），由 placePanel 计算后注入 :style
const panelPos = ref({ left: 'auto', right: 'auto', bottom: '', '--xt-bottom': '140px' })

// 当前用户 id：本地缓存按用户隔离，换账号必须清空
const currentUserId = computed(() => authStore.user?.id || '')

// 消息从 localStorage 读回（同一用户跨刷新保留，换账号看不到上一个用户的记录）
const messages = ref(loadMessages(currentUserId.value))

// 历史读回后 seq 要从已有最大 id 续起，否则新消息会和旧消息 id 重复导致渲染异常
let seq = messages.value.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0)
// 用户动手输入后就收起快捷提示，避免面板显得拥挤
const hasUserMsg = computed(() => messages.value.some((m) => m.role === 'user'))
const showQuick = computed(() => !thinking.value && !hasUserMsg.value)

function setState(s) {
  emit('state', s)
}

function pushBot(payload) {
  messages.value.push({ id: ++seq, role: 'bot', ...payload })
  scrollToBottom()
}

function scrollToBottom() {
  nextTick(() => {
    if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
  })
}

/** 面板与小陶之间的净留白。32px 视觉上仍偏挤（小陶有呼吸放大），改到 44px。 */
const PET_GAP = 44
const EDGE_MARGIN = 16

const PET_W = 64
const PET_H = 70
const PANEL_W = 340

/**
 * 计算面板位置。
 *
 * 之前两次都失败的根因：
 *  1. 只设 bottom、没有同时压低 max-height —— 面板过高时会被视口上沿裁切，
 *     视觉上底边"看起来"又回到小陶身上；
 *  2. 拿 ref 里的旧坐标去算，而不是读本体真实 DOM 矩形 —— 拖拽/呼吸缩放后
 *     估算的 petTop 与实际渲染位置有偏差。
 * 现在优先用 getBoundingClientRect 读真实位置，读不到才退回 anchor 估算。
 */
function placePanel() {
  const width = window.innerWidth
  const height = window.innerHeight
  isNarrow.value = width < 640

  // 真实矩形优先（PetMascot 把自己的 DOM 矩形通过 anchor 传入更好，
  // 这里先用 anchor 值 + 默认尺寸，ensureNoOverlap 会用真实 DOM 校正）
  const ax = Number(props.anchor?.x) || 0
  const petTop = Number(props.anchor?.y) || 0

  // 水平：以本体中心对齐，再钳制在视口内
  let left = ax + PET_W / 2 - PANEL_W / 2
  left = Math.min(Math.max(EDGE_MARGIN, left), width - PANEL_W - EDGE_MARGIN)
  panelPos.value.left = `${Math.round(left)}px`
  panelPos.value.right = 'auto'

  if (isNarrow.value) {
    // 小屏交给 CSS（.is-narrow），只把间距写进变量供 max-height 计算
    panelPos.value.bottom = ''
    panelPos.value['--xt-bottom'] = `${Math.round(88 + PET_GAP)}px`
    return
  }

  // 面板底边 = 小陶头顶再往上 PET_GAP
  const bottomPx = Math.round(height - petTop + PET_GAP)
  panelPos.value.bottom = `${bottomPx}px`
  panelPos.value['--xt-bottom'] = `${bottomPx}px`
}

/**
 * 用真实 DOM 矩形做最终校验与修正。
 * 打开时、消息增长时、窗口尺寸变化时都会调用。
 */
function ensureNoOverlap() {
  const el = panelEl.value
  if (!el) return

  const rect = el.getBoundingClientRect()
  const pet = document.querySelector('.pet')

  // 小陶真实位置：优先读 DOM（拖拽后 anchor 可能滞后），否则退回 anchor
  let petRect = pet?.getBoundingClientRect()
  if (!petRect || (!petRect.width && !petRect.height)) {
    const ax = Number(props.anchor?.x) || 0
    const ay = Number(props.anchor?.y) || 0
    petRect = { left: ax, top: ay, right: ax + PET_W, bottom: ay + PET_H, width: PET_W, height: PET_H }
  }

  if (isNarrow.value) {
    // 小屏：面板全宽，一定与小陶横向相交，只校验纵向
    if (rect.bottom <= petRect.top) return
    const next = (parseFloat(panelPos.value['--xt-bottom']) || 0) + (rect.bottom - petRect.top) + PET_GAP
    panelPos.value['--xt-bottom'] = `${Math.round(next)}px`
    return
  }

  // 横向不相交就不用管（比如用户把小陶拖到左边，面板在右边）
  const overlapX = rect.right > petRect.left && rect.left < petRect.right
  if (!overlapX) return
  if (rect.bottom <= petRect.top) return

  // 纵向相交：整体上推，直到净间距恰好等于 PET_GAP
  const shift = rect.bottom - petRect.top + PET_GAP
  const current = parseFloat(panelPos.value.bottom) || 0
  const nextBottom = Math.round(current + shift)
  panelPos.value.bottom = `${nextBottom}px`
  panelPos.value['--xt-bottom'] = `${nextBottom}px`
}

function barWidth(count, max) {
  const ratio = max ? count / max : 0
  return `${Math.max(8, Math.round(ratio * 100))}%`
}

/* ---------------- 检索执行 ---------------- */

async function runSearch(parsed) {
  setState('speaking')
  const res = await mediaApi.findAll(parsed.params)
  const items = (res.items || []).filter((m) => m.thumbnailPath).slice(0, 9)
  const total = res.total || 0

  if (!total) {
    // 空结果时给出可操作的追问，而不是干巴巴一句"没找到"
    pushBot({
      text: `没有找到「${describeParams(parsed.params)}」的回忆。要不要放宽一下条件？`,
      chips: parsed.chips,
      type: 'text',
    })
    return
  }

  // 总命中数超过预览张数时，给一个带完整条件的画廊链接。
  // 只挑 GalleryView 真正会消费的参数，避免传了它读不懂的字段（如 day）导致结果不一致。
  const q = new URLSearchParams()
  const passable = ['keyword', 'mediaType', 'favorite', 'tag', 'startDate', 'endDate']
  for (const k of passable) {
    const v = parsed.params[k]
    if (v === undefined || v === null || v === '' || v === false) continue
    q.set(k, String(v))
  }

  pushBot({
    text: `找到 ${total} 条${parsed.chips.length ? '符合条件的' : ''}回忆，先给你看几张：`,
    chips: parsed.chips,
    type: 'media',
    items,
    total,
    moreTo: `/gallery?${q.toString()}`,
  })
}

async function runStats() {
  setState('speaking')
  const stats = await mediaApi.getStats()
  const spanText = stats.span ? `从 ${stats.span.from} 年到 ${stats.span.to} 年` : ''
  pushBot({
    text: stats.total
      ? `你一共存了 ${stats.total} 条回忆${spanText ? `，${spanText}，` : '，'}慢慢攒起来的。`
      : '还没有任何回忆，去上传第一张照片吧～',
    type: 'stats',
    stats,
  })
}

async function runOnThisDay() {
  setState('speaking')
  const list = await mediaApi.getOnThisDay()
  const items = (list || []).filter((m) => m.thumbnailPath).slice(0, 9)
  if (!items.length) {
    pushBot({ text: '往年今天还没有留下照片，今天要不要拍一张？', type: 'text' })
    return
  }
  pushBot({
    text: `往年今天一共有 ${list.length} 张照片，挑几张给你看看：`,
    chips: ['历史上的今天'],
    type: 'media',
    items,
    total: list.length,
    moreTo: '/gallery',
  })
}

async function runRandom(parsed) {
  setState('speaking')
  const list = await mediaApi.getRandom(parsed.params.limit || 18)
  const items = (list || []).filter((m) => m.thumbnailPath).slice(0, 9)
  pushBot({
    text: items.length ? '随手抽了几张，看看有没有戳到你的：' : '画廊还是空的，先去传几张吧～',
    chips: ['随机回忆'],
    type: 'media',
    items,
    total: items.length,
    moreTo: '/gallery',
  })
}

async function runTimeline() {
  setState('speaking')
  // 后端 /media/timeline 只返回 { year, count }，没有代表照片 id。
  // 为了点得进去，这里按年份各取 1 张作为跳转目标（年份数通常 < 30，开销可忽略）。
  const rows = (await mediaApi.getTimeline()) || []
  const withSample = await Promise.all(
    rows.map(async (r) => {
      try {
        const res = await mediaApi.findAll({ year: r.year, page: 1, limit: 1 })
        return { ...r, sampleId: res.items?.[0]?.id || '' }
      } catch {
        return { ...r, sampleId: '' }
      }
    }),
  )
  const maxCount = Math.max(1, ...withSample.map((r) => r.count))
  pushBot({
    text: '这是你这些年的记录密度：',
    type: 'timeline',
    timeline: withSample.filter((r) => r.sampleId),
    maxCount,
  })
}

async function runStories() {
  setState('speaking')
  const list = await notesApi.findMy()
  const stories = (list || []).slice(0, 5)
  pushBot({
    text: stories.length
      ? `你一共写下 ${list.length} 段故事，最近这几段：`
      : '你还没有写过故事，点开任意一张照片就能写。',
    type: 'stories',
    stories,
  })
}

/* ---------------- 主流程 ---------------- */

async function submit(text) {
  const value = String(text || '').trim()
  if (!value || thinking.value) return
  draft.value = ''
  messages.value.push({ id: ++seq, role: 'user', text: value })
  scrollToBottom()

  const parsed = parseQuery(value)
  if (!parsed) {
    pushBot({
      text: '我还没听懂这句话。可以试试「去年的照片」「我收藏的」「去年 5 月」「历史上的今天」这类说法。',
      type: 'text',
    })
    setState('shy')
    return
  }

  thinking.value = true
  setState('thinking')
  try {
    if (parsed.kind === 'search') await runSearch(parsed)
    else if (parsed.kind === 'stats') await runStats()
    else if (parsed.kind === 'onThisDay') await runOnThisDay()
    else if (parsed.kind === 'random') await runRandom(parsed)
    else if (parsed.kind === 'timeline') await runTimeline()
    else if (parsed.kind === 'stories') await runStories()
  } catch (e) {
    pushBot({ text: `刚刚走神了（${e?.message || '请求失败'}），再问我一次？`, type: 'text' })
    setState('dizzy')
  } finally {
    thinking.value = false
    // 说话完 900ms 后回到 idle，避免表情卡死在 happy
    setTimeout(() => setState('idle'), 900)
  }
}

/** 清空当前用户的对话记录，并重新说一次开场白 */
function resetChat() {
  messages.value = []
  clearMessages(currentUserId.value)
  seq = 0
  draft.value = ''
  thinking.value = false
  pushBot({
    text: '我是小陶，住在这座档案馆里。想找哪段回忆？照片、视频、收藏，或者某一年都可以问我。',
    type: 'text',
  })
  setState('speaking')
  setTimeout(() => setState('idle'), 900)
}

function onKeydown(e) {
  if (e.key === 'Escape' && props.open) emit('close')
}

function onResize() {
  if (!props.open) return
  placePanel()
  nextTick(ensureNoOverlap)
}

/** 同一帧内多次触发只跑最后一次，避免 消息增长 + 定位 互相抖动 */
function scheduleLayout() {
  nextTick(() => {
    ensureNoOverlap()
    // 二次校正：第一次改动可能触发 max-height 重新计算（面板变矮后位置要回退），
    // 再量一次保证最终状态一定不相交
    nextTick(ensureNoOverlap)
  })
}

watch(
  () => props.open,
  (v) => {
    if (v) {
      // 只有完全没有历史时才说开场白；恢复出来的历史不再重复问候
      if (!messages.value.length) {
        pushBot({
          text: '我是小陶，住在这座档案馆里。想找哪段回忆？照片、视频、收藏，或者某一年都可以问我。',
          type: 'text',
        })
        setState('speaking')
        setTimeout(() => setState('idle'), 900)
      }
      placePanel()
      scheduleLayout()
      // 恢复历史后直接定位到最新一条
      scrollToBottom()
      nextTick(() => inputEl.value?.focus())
    } else {
      setState('idle')
    }
  },
)

// 消息增多后面板会变高，每轮对话结束都重新校验一次，避免长高了又压到小陶。
// 同时落盘到 localStorage（按用户隔离）。
watch(
  () => messages.value.length,
  () => {
    if (props.open) scheduleLayout()
    saveMessages(currentUserId.value, messages.value)
  },
)

// 切换账号：立刻清掉上一个用户的对话并重新载入当前用户的
watch(currentUserId, (uid, oldUid) => {
  if (!uid) return
  // 先把旧用户的记录从内存里清掉，避免切换瞬间串出一帧上一个人的内容
  if (oldUid) clearMessages(oldUid)
  messages.value = loadMessages(uid)
  seq = messages.value.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0)
  draft.value = ''
  thinking.value = false
  setState('idle')
})

// 小陶被拖走后，面板要跟着重新贴合
watch(
  () => props.anchor,
  () => {
    if (!props.open) return
    placePanel()
    scheduleLayout()
  },
  { deep: true },
)

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', onResize)
}
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onResize)
})
</script>

<style scoped lang="scss">
.xt-panel {
  position: fixed;
  z-index: 940;
  /* 兜底定位：JS 未算出坐标前也不能让面板跑到文档流里（position:fixed 无 top/bottom
     时按静态位置渲染，会直接跑到页面底部看不见）。
     真正生效的坐标由 :style="panelPos" 注入（内联样式优先级高于这里的兜底值）。 */
  --xt-bottom: 140px;
  right: 24px;
  bottom: var(--xt-bottom);
  width: 340px;
  /* 高度上限必须扣除「底部留白 + 顶部留白」，否则面板会顶到视口上沿被裁切，
     视觉上就像"底边被拉到贴近小陶"。这里用 CSS 变量让 JS 能同步改。 */
  max-height: min(560px, calc(100vh - var(--xt-bottom) - 16px));
  display: flex;
  flex-direction: column;
  background: var(--bg-card, #fff);
  border: 1px solid var(--border, #e5ddd2);
  border-radius: $radius-lg;
  box-shadow: $shadow-lg;
  overflow: hidden;
  transform-origin: bottom center;

  /* 小屏全宽：此时 JS 不注入坐标，全部由 CSS 决定 */
  &.is-narrow {
    left: 12px;
    right: 12px;
    width: auto;
    --xt-bottom: 88px;
    bottom: var(--xt-bottom);
    max-height: min(70vh, calc(100vh - var(--xt-bottom) - 16px));
  }
}

/* ---- 头部 ---- */
.xt-head {
  display: flex;
  align-items: center;
  gap: $space-2;
  padding: $space-3 $space-3 $space-2;
  background: $gradient-subtle;
  border-bottom: 1px solid var(--border);
}

.xt-avatar {
  width: 30px;
  height: 33px;
  flex-shrink: 0;
  svg { width: 100%; height: 100%; display: block; overflow: visible; }
  .cap { fill: var(--primary); }
  .gill { fill: #e9d6ba; }
  .stem { fill: #f7eedd; }
  .spot { fill: #fbf4e8; }
  .pupil { fill: #2d2a26; }
  .cheek { fill: var(--primary-light); opacity: 0.55; }
}

.xt-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.25;
  strong {
    font-size: $text-base;
    color: var(--text-primary);
  }
  span {
    font-size: $text-xs;
    color: var(--text-muted);
  }
}

.xt-close {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: $radius-sm;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    background: var(--bg-light);
    color: var(--text-primary);
  }
}

/* 清空对话：默认低调，hover 才显现，避免抢注意力 */
.xt-clear {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: $radius-sm;
  background: transparent;
  color: var(--text-muted);
  opacity: 0.6;
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    background: var(--bg-light);
    color: var(--danger, #c25b4a);
    opacity: 1;
  }
}

/* ---- 消息流 ---- */
.xt-body {
  flex: 1;
  overflow-y: auto;
  padding: $space-3;
  display: flex;
  flex-direction: column;
  gap: $space-2;
  background: var(--bg-warm, #f8f5f0);
  scroll-behavior: smooth;
}

.xt-msg {
  display: flex;
  &.from-user {
    justify-content: flex-end;
  }
}

.xt-bubble {
  max-width: 88%;
  padding: $space-2 $space-3;
  border-radius: $radius-md;
  font-size: $text-sm;
  line-height: 1.6;
  word-break: break-word;

  &.bot {
    background: var(--bg-card, #fff);
    border: 1px solid var(--border);
    border-bottom-left-radius: $radius-sm;
    color: var(--text-primary);
  }

  &.user {
    background: var(--primary);
    color: #fff;
    border-bottom-right-radius: $radius-sm;
  }
}

.xt-text {
  margin: 0;
  white-space: pre-wrap;
}

.xt-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: $space-2;
}

.xt-chip {
  font-size: 11px;
  line-height: 1;
  padding: 3px 7px;
  border-radius: $radius-full;
  background: $primary-soft;
  color: var(--primary-text);
}

/* ---- 结果网格 ---- */
.xt-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
  margin-top: $space-2;
}

.xt-cell {
  position: relative;
  display: block;
  aspect-ratio: 1;
  border-radius: $radius-sm;
  overflow: hidden;
  background: var(--bg-light);
  transition: $transition-fast;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.24s $ease-out;
  }

  &:hover img {
    transform: scale(1.06);
  }
}

.xt-badge {
  position: absolute;
  bottom: 3px;
  right: 3px;
  width: 15px;
  height: 15px;
  display: grid;
  place-items: center;
  border-radius: $radius-full;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;

  &.fav {
    right: auto;
    left: 3px;
    background: var(--primary);
  }
}

.xt-empty {
  margin: $space-2 0 0;
  font-size: $text-xs;
  color: var(--text-muted);
}

.xt-more {
  margin-top: $space-2;
}

.xt-more-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: $text-xs;
  color: var(--primary-text);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

/* ---- 统计 ---- */
.xt-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  margin-top: $space-2;
}

.xt-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: $space-2 2px;
  border-radius: $radius-sm;
  background: var(--bg-light);

  b {
    font-size: $text-base;
    color: var(--primary-text);
  }
  span {
    font-size: 10px;
    color: var(--text-muted);
  }
}

.xt-span-note {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 11px;
  color: var(--text-muted);
  text-align: center;
}

/* ---- 时间线 ---- */
.xt-timeline {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: $space-2;
}

.xt-year {
  display: flex;
  align-items: center;
  gap: 6px;
  text-decoration: none;
  font-size: 11px;
  color: var(--text-secondary);

  &:hover .xt-year-num {
    color: var(--primary-text);
  }
}

.xt-year-num {
  width: 32px;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.xt-year-bar {
  height: 5px;
  min-width: 8%;
  border-radius: $radius-full;
  background: var(--primary-light);
}

.xt-year-count {
  width: 24px;
  text-align: right;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

/* ---- 故事 ---- */
.xt-stories {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: $space-2;
}

.xt-story {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: $space-2;
  border-radius: $radius-sm;
  background: var(--bg-light);
  text-decoration: none;
  color: var(--text-primary);

  &:hover {
    background: $primary-soft;
  }
}

.xt-story-text {
  font-size: $text-xs;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.xt-story-tags {
  display: flex;
  gap: 4px;
  font-size: 10px;
  color: var(--primary-text);
  font-style: normal;
}

/* ---- 打字动画 ---- */
.xt-bubble.typing {
  display: flex;
  gap: 4px;
  align-items: center;
  padding: $space-2 $space-3;

  i {
    width: 5px;
    height: 5px;
    border-radius: $radius-full;
    background: var(--text-muted);
    animation: xt-dot 1.1s ease-in-out infinite;

    &:nth-child(2) { animation-delay: 0.15s; }
    &:nth-child(3) { animation-delay: 0.3s; }
  }
}

@keyframes xt-dot {
  0%, 60%, 100% { opacity: 0.3; transform: translateY(0); }
  30% { opacity: 1; transform: translateY(-3px); }
}

/* ---- 底部输入 ---- */
.xt-foot {
  border-top: 1px solid var(--border);
  background: var(--bg-card, #fff);
  padding: $space-2 $space-3 $space-3;
}

.xt-quick {
  display: flex;
  gap: 5px;
  overflow-x: auto;
  padding-bottom: $space-2;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.xt-quick-btn {
  flex-shrink: 0;
  padding: 4px 9px;
  font-size: 11px;
  border: 1px solid var(--border);
  border-radius: $radius-full;
  background: var(--bg-warm);
  color: var(--text-secondary);
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    border-color: var(--primary-light);
    color: var(--primary-text);
    background: $primary-ghost;
  }
}

.xt-input {
  display: flex;
  align-items: center;
  gap: 6px;

  input {
    flex: 1;
    min-width: 0;
    height: 34px;
    padding: 0 $space-3;
    font-size: $text-sm;
    border: 1px solid var(--border);
    border-radius: $radius-full;
    background: var(--bg-warm);
    color: var(--text-primary);
    outline: none;
    transition: $transition-fast;

    &:focus {
      border-color: var(--primary-light);
      background: var(--bg-card);
    }

    &::placeholder {
      color: var(--text-muted);
    }
  }
}

.xt-send {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border: none;
  border-radius: $radius-full;
  background: var(--primary);
  color: #fff;
  cursor: pointer;
  transition: $transition-fast;

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  &:not(:disabled):hover {
    background: var(--primary-dark);
  }
}

/* ---- 进出场 ---- */
.xt-panel-enter-active,
.xt-panel-leave-active {
  transition: opacity 0.2s $ease-out, transform 0.2s $ease-out;
}
.xt-panel-enter-from,
.xt-panel-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.94);
}

@media (prefers-reduced-motion: reduce) {
  .xt-panel-enter-active,
  .xt-panel-leave-active {
    transition: opacity 0.12s linear;
  }
  .xt-panel-enter-from,
  .xt-panel-leave-to {
    transform: none;
  }
}
</style>
