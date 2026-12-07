/**
 * 小陶对话本地持久化，按 userId 隔离，换账号即清空。
 * 后续换数据库缓存时只需替换 load/save/clear 三个函数。
 */

const PREFIX = 'xiaotao:chat:v1:'
const MAX_MESSAGES = 60

function keyFor(userId) {
  return `${PREFIX}${userId || 'anonymous'}`
}

// 只保留可重建的轻量字段，不存签名 URL（会过期）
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

/** 读回历史；数据损坏时返回空数组 */
export function loadMessages(userId) {
  try {
    const raw = localStorage.getItem(keyFor(userId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((m) => m && (m.role === 'user' || m.role === 'bot') && typeof m.text === 'string')
  } catch {
    // 损坏则清除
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
    // 配额超限或存储被禁用时静默降级
  }
}

/** 清空某个用户的对话历史 */
export function clearMessages(userId) {
  try {
    localStorage.removeItem(keyFor(userId))
  } catch {}
}

/** 清空全部对话历史，退出登录时调用 */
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
