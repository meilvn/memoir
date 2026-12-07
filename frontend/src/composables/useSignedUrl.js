import { ref, watch, onBeforeUnmount } from 'vue'
import { API_BASE, filesApi, peekSignedUrl, putSignedUrl } from '@/api'

/** 静态资源签名 URL：向 POST /files/sign 换取短时效地址并缓存。 */

const isRemote = (p) => /^https?:\/\//i.test(p || '')
const currentPath = (r) => (typeof r === 'function' ? r() : r?.value)

/** 批量预热签名 */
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

/** 响应式图片地址：自动签名并在过期前续签 */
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

  // 每 60s 检查一次，过期则续签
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
