/**
 * 小陶·本地规则解析器（阶段 1，无 LLM）
 *
 * 职责：把中文自然语言映射成 `GET /media` 能直接消化的查询参数。
 * 之所以先做规则版：
 *  - 全站照片是私密数据，规则版完全不出网，零隐私成本；
 *  - 后端 QueryMediaDto 已有 year/month/day/mediaType/favorite/keyword/
 *    tag/startDate/endDate 这 9 个结构化条件，自然语言里 90% 的意图都能落到它们上面；
 *  - 规则版可以当作阶段 2 接 LLM 时的「兜底」与「few-shot 样例」，不会白写。
 *
 * 设计原则：
 *  1. 纯函数、无副作用、不依赖 Vue，便于单测；
 *  2. 解析结果一律包含 `explain`（给小陶用人话复述）和 `chips`（给用户看命中条件）；
 *  3. 不做任何「猜」：解析不出条件时返回 null，由调用方决定如何追问。
 */

const MONTH_CN = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6,
  七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12,
}

/** 关键词 → 媒体类型 */
const VIDEO_HINTS = ['视频', '录像', '短片', '影片', 'movie', 'video']
const PHOTO_HINTS = ['照片', '图片', '相片', 'picture', 'photo']

/** 关键词 → 收藏 */
const FAVORITE_HINTS = ['收藏', '心形', '珍藏', '最喜欢', '最爱', 'favorite']

/** 关键词 → 统计/洞察 */
const STATS_HINTS = ['统计', '一共多少', '总共多少', '洞察', '多少张', '有多少', '占多少', '存储']

/** 关键词 → 随机/怀旧 */
const RANDOM_HINTS = ['随机', '随便看看', '看看回忆', '来点回忆', '惊喜']

/** 关键词 → 历史上的今天 */
const ON_THIS_DAY_HINTS = ['历史上的今天', '那年今天', '往年今天', '去年今天', '同一天']

/** 关键词 → 时间线 */
const TIMELINE_HINTS = ['时间线', '时间轴', '按年份', '年度']

/** 关键词 → 故事 */
const STORY_HINTS = ['故事', '备注', '我写过', '我写过 story']

/**
 * 去掉这些虚词后再当关键词，否则 "找一下2023年的照片" 会把 "找一下" 也塞进 LIKE。
 *
 * 坑：像「去年」「上个月」这类时间词，如果只在 parseYear 里消费、而原词仍留在
 * 待清洗文本里，就会变成 keyword="去年"，把年份筛选废掉（去年 = 2025，
 * 再去 LIKE 匹配含"去年"的记录 = 0 条）。所以时间词必须一并列进噪声表。
 * 顺序要求：长的放前面，避免 "去年" 先被 "年" 吃掉一半。
 */
const NOISE_WORDS = [
  '帮我', '帮忙', '请', '麻烦', '小陶', '我想', '我要', '能不能', '可以', '一下',
  '找找', '查找', '搜一下', '搜索', '搜', '找', '查', '看看', '展示', '显示',
  '打开', '给我', '所有', '全部', '相关', '关于', '有关',
  // 时间词（与 parseYear / parseMonth / parseDateRange 的消费范围保持一致）
  '去年', '前年', '今年', '本年', '上个月', '上月', '这个月', '本月',
  '最近', '近', '以来', '以前', '之前', '年', '月', '日', '号',
  // 第一人称与疑问/语气词
  '我', '我的', '自己', '那些', '一些', '这些', '里', '中', '的', '了', '吧', '吗', '呢', '呀', '啊',
  // 媒体类型词（已转成 mediaType，不应再进 LIKE）
  '照片', '图片', '相片', '视频', '录像', '短片', '影片',
]

function pad2(n) {
  return String(n).padStart(2, '0')
}

/** 中文数字（≤31）转阿拉伯数字，仅支持日常表达范围 */
function cnNumberToInt(raw) {
  if (!raw) return null
  if (/^\d+$/.test(raw)) return Number(raw)
  const digits = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  if (raw === '十') return 10
  if (raw.startsWith('十')) return 10 + (digits[raw[1]] || 0)
  if (raw.includes('十')) {
    const [a, b] = raw.split('十')
    return (digits[a] || 0) * 10 + (digits[b] || 0)
  }
  return digits[raw] ?? null
}

/**
 * 解析年份表达式。
 * 支持：2023年 / 2023 / 去年 / 前年 / 今年 / 两年前
 */
function parseYear(text, now) {
  const explicit = text.match(/(19|20)\d{2}\s*年?/)
  if (explicit) return Number(explicit[0].replace('年', '').trim())

  if (/前年/.test(text)) return now.getFullYear() - 2
  if (/去年/.test(text)) return now.getFullYear() - 1
  if (/今年|本年/.test(text)) return now.getFullYear()

  const nYearsAgo = text.match(/([一二三四五六七八九十\d]+)\s*年前/)
  if (nYearsAgo) {
    const n = cnNumberToInt(nYearsAgo[1])
    if (n) return now.getFullYear() - n
  }
  return null
}

/**
 * 解析月份表达式。
 * 支持：3月 / 三月 / 上个月 / 这个月 / 本月
 */
function parseMonth(text, now, hasYear) {
  const explicit = text.match(/(\d{1,2}|十一|十二|十|[一二三四五六七八九])\s*月(?!份?\s*(?:以前|之前))/)
  if (explicit) {
    const m = cnNumberToInt(explicit[1])
    if (m && m >= 1 && m <= 12) return m
  }
  if (/上个月|上月/.test(text)) {
    const d = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    return { month: d.getMonth() + 1, year: hasYear ? hasYear : d.getFullYear() }
  }
  if (/这个月|本月/.test(text)) return { month: now.getMonth() + 1, year: hasYear ? hasYear : now.getFullYear() }
  return null
}

/**
 * 解析相对时间区间。
 * 支持：最近三天 / 近一周 / 这一周 / 这个月 / 上个月 / 今年以来 / 最近 N 天
 */
function parseDateRange(text, now) {
  const dayMs = 24 * 60 * 60 * 1000
  const fmt = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`

  const nDay = text.match(/近\s*([一二三四五六七八九十\d]+)\s*天/) || text.match(/最近\s*([一二三四五六七八九十\d]+)\s*天/)
  if (nDay) {
    const n = cnNumberToInt(nDay[1]) || 7
    return { startDate: fmt(new Date(now.getTime() - (n - 1) * dayMs)), endDate: fmt(now) }
  }
  if (/最近一周|近一周|这周|本周|这一周/.test(text)) {
    return { startDate: fmt(new Date(now.getTime() - 6 * dayMs)), endDate: fmt(now) }
  }
  if (/最近一个月|近一个月|上个月/.test(text)) {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const end = new Date(now.getFullYear(), now.getMonth(), 0)
    return { startDate: fmt(start), endDate: fmt(end) }
  }
  if (/今年以来|今年/.test(text) && !parseYear(text, now)) {
    return { startDate: `${now.getFullYear()}-01-01`, endDate: fmt(now) }
  }
  return null
}

/**
 * 剩余文本 → 关键词。
 * 把已命中的时间词、类型词、虚词全部剔除，剩下的中英文片段才是真正的语义关键词。
 */
function extractKeyword(text, consumed) {
  let rest = text
  for (const piece of consumed) {
    if (piece) rest = rest.split(piece).join(' ')
  }
  for (const w of NOISE_WORDS) rest = rest.split(w).join(' ')
  // 只保留中文、字母、数字；其它标点一律当分隔符
  const tokens = rest
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1 && !/^\d+$/.test(t))
  if (!tokens.length) return ''
  // 单个汉字太容易误命中（比如「花」「海」），要求至少 2 个字符或纯英文
  const meaningful = tokens.filter((t) => /[a-zA-Z]/.test(t) || t.length >= 2)
  return (meaningful.length ? meaningful : tokens).join(' ').slice(0, 40)
}

/**
 * 主入口。
 * @param {string} input 用户输入
 * @param {Date} [now] 可注入的"当前时间"，便于单测
 * @returns {null | {params: object, kind: string, explain: string, chips: string[]}}
 */
export function parseQuery(input, now = new Date()) {
  const raw = String(input || '').trim()
  if (!raw) return null

  const text = raw.toLowerCase()
  const params = {}
  const chips = []
  const consumed = []

  // ---- 0. 先判定「动作型」意图：这些不产出 GET /media 参数 ----
  if (ON_THIS_DAY_HINTS.some((h) => text.includes(h))) {
    return { kind: 'onThisDay', params: {}, explain: '我去翻翻往年今天的回忆…', chips: ['历史上的今天'] }
  }
  if (STATS_HINTS.some((h) => text.includes(h))) {
    return { kind: 'stats', params: {}, explain: '我帮你数了数这些年的回忆…', chips: ['回忆洞察'] }
  }
  if (RANDOM_HINTS.some((h) => text.includes(h))) {
    return { kind: 'random', params: { limit: 18 }, explain: '闭着眼睛抽了几张给你～', chips: ['随机回忆'] }
  }
  if (TIMELINE_HINTS.some((h) => text.includes(h))) {
    return { kind: 'timeline', params: {}, explain: '这是这些年的时间线…', chips: ['时间线'] }
  }
  if (STORY_HINTS.some((h) => text.includes(h)) && !/照片|图片|视频/.test(text)) {
    return { kind: 'stories', params: {}, explain: '这些是你写下过的故事…', chips: ['我的故事'] }
  }

  // ---- 1. 媒体类型 ----
  if (VIDEO_HINTS.some((h) => text.includes(h))) {
    params.mediaType = 'VIDEO'
    chips.push('仅视频')
    consumed.push('视频', '录像', '短片', '影片')
  } else if (PHOTO_HINTS.some((h) => text.includes(h))) {
    params.mediaType = 'PHOTO'
    chips.push('仅照片')
    consumed.push('照片', '图片', '相片')
  }

  // ---- 2. 收藏 ----
  if (FAVORITE_HINTS.some((h) => text.includes(h))) {
    params.favorite = true
    chips.push('已收藏')
    for (const h of FAVORITE_HINTS) consumed.push(h)
  }

  // ---- 3. 年份 ----
  const yearMatch = raw.match(/(19|20)\d{2}\s*年?[一二三四五六七八九十\d]{1,2}\s*月/)
  if (yearMatch) consumed.push(yearMatch[0])

  let year = parseYear(raw, now)
  if (year) {
    params.year = year
    chips.push(`${year} 年`)
    consumed.push(`${year}年`, `${year} 年`, String(year))
  }

  // ---- 4. 月份（可能带回年份，如「上个月」跨年）----
  const monthRes = parseMonth(raw, now, year)
  if (monthRes !== null) {
    if (typeof monthRes === 'object') {
      params.month = monthRes.month
      if (!params.year) {
        params.year = monthRes.year
        chips.push(`${monthRes.year} 年`)
      }
    } else {
      params.month = monthRes
    }
    chips.push(`${params.month} 月`)
    const mm = raw.match(/(\d{1,2}|十一|十二|十|[一二三四五六七八九])\s*月/)
    if (mm) consumed.push(mm[0])
    consumed.push('上个月', '上月', '这个月', '本月')
  }

  // ---- 5. 日期区间（只在没有年份限制时使用，避免 year 与区间互相打架）----
  if (!params.year && !params.month) {
    const range = parseDateRange(raw, now)
    if (range) {
      params.startDate = range.startDate
      params.endDate = range.endDate
      chips.push(`${range.startDate} ~ ${range.endDate}`)
      consumed.push('最近', '近', '一周', '这周', '本周', '这一周', '一个月', '今年以来', '今年')
    }
  }

  // ---- 6. 关键词兜底 ----
  const keyword = extractKeyword(raw, consumed)
  if (keyword) {
    // 若关键词恰好是一个标签，优先走 tag 精确匹配（后端 tags 是 JSONB，LIKE 不可靠）
    params.keyword = keyword
    chips.push(`关键词「${keyword}」`)
  }

  if (!Object.keys(params).length) return null

  params.page = 1
  params.limit = 30

  return {
    kind: 'search',
    params,
    chips,
    explain: keyword
      ? `我在回忆里翻找「${keyword}」…`
      : `我去翻翻符合条件的回忆…`,
  }
}

/**
 * 把解析出的条件翻译成一句给小陶复述的话，用于结果为空时的追问。
 */
export function describeParams(params) {
  const bits = []
  if (params.year) bits.push(`${params.year} 年`)
  if (params.month) bits.push(`${params.month} 月`)
  if (params.mediaType === 'VIDEO') bits.push('视频')
  if (params.mediaType === 'PHOTO') bits.push('照片')
  if (params.favorite) bits.push('收藏的')
  if (params.startDate) bits.push(`${params.startDate} 之后`)
  if (params.keyword) bits.push(`含「${params.keyword}」`)
  return bits.join(' · ') || '全部回忆'
}

/** 面板首次打开时的引导语与快捷指令 */
export const QUICK_PROMPTS = [
  { label: '去年的照片', text: '去年的照片' },
  { label: '我的收藏', text: '看看我收藏的照片' },
  { label: '历史上的今天', text: '历史上的今天' },
  { label: '近一周', text: '最近一周的照片' },
  { label: '回忆洞察', text: '帮我统计一下' },
]
