import { ref, watch, onBeforeUnmount } from 'vue'
import { API_BASE, filesApi, peekSignedUrl, putSignedUrl } from '@/api'

/**
 * 静态资源签名 URL（前端侧）。
 *
 * 为什么不再用 `?token=<jwt>`：
 *   JWT 是全权、7 天有效、与具体文件无关的凭证。拼进图片 URL 后，URL 会流入
 *   浏览器历史、Referer 头、反代 access.log、截图分享。泄露一次 = 整个账号失守。
 *
 * 现在每张图拿一个「5 分钟 + 绑定路径」的 HMAC 签名，由 POST /files/sign 签发。
 * 签名接口本身要求登录态（走 Authorization 头）。
 */

const isRemote = (p) => /^https?:\/\//i.test(p || '')
const currentPath = (r) => (typeof r === 'function' ? r() : r?.value)

/** 批量预热：列表页渲染前调用，避免逐张发请求 */
export async function prefetchSignedUrls(paths = []) {
  const need = [...new Set(paths.filter((p) => p && !isRemote(p) && !peekSignedUrl(p)))]
  if (!need.length) return

  const CHUNK = 200 // 与后端 ArrayMaxSize 对齐
  for (let i = 0; i < need.length; i += CHUNK) {
    const chunk = need.slice(i, i + CHUNK)
    try {
      const { urls } = await filesApi.signBatch(chunk)
      chunk.forEach((p, idx) => putSignedUrl(p, urls?.[idx]))
    } catch {
      // 批量失败不阻断渲染，单张会走按需签名
    }
  }
}

/** 单张按需签名 */
export async function signOne(path) {
  if (!path) return ''
  if (isRemote(path)) return path
  const hit = peekSignedUrl(path)
  if (hit) return hit
  try {
    const { url } = await filesApi.sign(path)
    putSignedUrl(path, url)
    return url || ''
  } catch {
    return ''
  }
}

/**
 * 响应式图片地址。模板里 `:src="url"` 直接用。
 * 未命中缓存时自动签名，完成后自动更新；到期前自动续签。
 */
export function useSignedUrl(pathSource) {
  const url = ref('')
  let disposed = false
  let timer = null

  async function resolve() {
    const p = currentPath(pathSource)
    if (!p) {
      url.value = ''
      return
    }
    if (isRemote(p)) {
      url.value = p
      return
    }
    const hit = peekSignedUrl(p)
    if (hit) {
      url.value = `${API_BASE}${hit}`
      return
    }
    const signed = await signOne(p)
    if (!disposed) url.value = signed ? `${API_BASE}${signed}` : ''
  }

  resolve()

  // 路径切换（列表复用组件、切换照片）时重签
  watch(() => currentPath(pathSource), () => resolve())

  // 每 60s 检查一次，临近过期就续签，避免页面长停留后图片突然裂开
  timer = setInterval(() => {
    const p = currentPath(pathSource)
    if (!p || isRemote(p)) return
    if (!peekSignedUrl(p)) resolve()
  }, 60_000)

  onBeforeUnmount(() => {
    disposed = true
    clearInterval(timer)
  })

  return url
}

export { clearSignedUrlCache } from '@/api'
