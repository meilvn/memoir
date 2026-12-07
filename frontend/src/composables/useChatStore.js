/**
 * 小陶对话的本地持久化（localStorage）。
 *
 * 为什么按用户隔离：
 *   messages 里可能含照片缩略图地址、检索关键词（如"去年的照片"），属于私密内容。
 *   同一浏览器换账号登录时必须清空，否则上一位用户的对话会被下一位看到。
 *
 * 为什么现在用 localStorage 而不是后端表：
 *   1. 当前是「规则解析 + 直连现有接口」，没有 LLM 需要服务端上下文，不需要服务端会话；
 *   2. 后端表结构应当等接上 LLM、明确要存 tool_calls / token 用量之后再定，否则要改两次；
 *   3. 本地存储天然"不出内网"，隐私风险最低。
 *   后续做数据库缓存时，只需替换本文件的 load/save/clear 三个函数即可，组件无需改动。
 */

const PREFIX = 'xiaotao:chat:v1:'
// 单个会话最多保留的消息条数，避免 localStorage 超限（配额通常 5MB）
const MAX_MESSAGES = 60

function keyFor(userId) {
  // 未登录理论上不会走到这里，仍给一个匿名桶兜底
  return `${PREFIX}${userId || 'anonymous'}`
}

/**
 * 持久化时只保留「可重建的轻量字段」。
 * 结果图片不存绝对 URL —— 签名 URL 5 分钟就会失效，存下来也是死链。
 * 只存 mediaId 与元信息，渲染时用签名接口重新取，避免读出过期地址。
 */
function slimMessage(msg) {
  const base = {
    id: msg.id,
    role: msg.role,
    text: msg.text,
    type: msg.type || 'text',
    chips: msg.chips || [],
  }
  if (msg.type === 'media') {
    base.items = (msg.items || []).map((m) => ({
      id: m.id,
      filename: m.filename,
      thumbnailPath: m.thumbnailPath,
      mediaType: m.mediaType,
      isFavorite: m.isFavorite,
    }))
    base.total = msg.total
    base.moreTo = msg.moreTo
  }
  if (msg.type === 'stats') base.stats = msg.stats
  if (msg.type === 'timeline') {
    base.timeline = msg.timeline
    base.maxCount = msg.maxCount
  }
  if (msg.type === 'stories') base.stories = msg.stories
  return base
}

/** 读回历史；解析失败或结构异常时返回空数组，绝不让脏数据卡死面板 */
export function loadMessages(userId) {
  try {
    const raw = localStorage.getItem(keyFor(userId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((m) => m && (m.role === 'user' || m.role === 'bot') && typeof m.text === 'string')
  } catch {
    // 损坏就丢掉，避免每次打开都报错
    try {
      localStorage.removeItem(keyFor(userId))
    } catch {}
    return []
  }
}

export function saveMessages(userId, messages) {
  try {
    const slim = messages.slice(-MAX_MESSAGES).map(slimMessage)
    localStorage.setItem(keyFor(userId), JSON.stringify(slim))
  } catch {
    // 配额超限 / 隐私模式禁用存储：静默降级为纯内存，不影响当前会话
  }
}

/** 清空某个用户的对话历史 */
export function clearMessages(userId) {
  try {
    localStorage.removeItem(keyFor(userId))
  } catch {}
}

/**
 * 清空所有小陶会话历史。
 * 退出登录时调用：清掉前缀下的全部记录，避免历史遗留的其他账号对话。
 */
export function clearAllMessages() {
  try {
    const keys = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(PREFIX)) keys.push(k)
    }
    keys.forEach((k) => localStorage.removeItem(k))
  } catch {}
}
