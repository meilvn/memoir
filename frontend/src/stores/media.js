import { defineStore } from 'pinia'
import { ref } from 'vue'
import { mediaApi, notesApi, API_BASE, peekSignedUrl } from '@/api'
import { prefetchSignedUrls, refreshSignedUrls, signOne } from '@/composables/useSignedUrl'

// 深浅模式通用的占位 SVG（暖灰半透明，避免深色模式像浅色补丁）
const PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#8A8177" fill-opacity="0.14"/><text x="200" y="156" text-anchor="middle" fill="#8A8177" font-family="sans-serif" font-size="14">图片加载失败</text></svg>`
export const PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(PLACEHOLDER_SVG)}`

const VIDEO_PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#2A241E" fill-opacity="0.72"/><circle cx="200" cy="136" r="28" fill="#FFFFFF" fill-opacity="0.18"/><polygon points="192,122 192,150 216,136" fill="#FFFFFF" fill-opacity="0.9"/><text x="200" y="192" text-anchor="middle" fill="#E8DFD3" font-family="sans-serif" font-size="13">视频回忆</text></svg>`
export const VIDEO_PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(VIDEO_PLACEHOLDER_SVG)}`

export const useMediaStore = defineStore('media', () => {
  const items = ref([])
  const years = ref([])
  const timeline = ref([])
  const total = ref(0)
  const loading = ref(false)
  const galleryDirty = ref(false)

  function markGalleryDirty() {
    galleryDirty.value = true
  }

  function clearGalleryDirty() {
    galleryDirty.value = false
  }

  async function fetchMedia(params = {}) {
    loading.value = true
    try {
      const data = await mediaApi.findAll({ page: 1, limit: 50, ...params })
      items.value = data.items
      total.value = data.total
      return data
    } finally {
      loading.value = false
    }
  }

  async function fetchYears() {
    years.value = await mediaApi.getYears()
    return years.value
  }

  async function fetchTimeline() {
    timeline.value = await mediaApi.getTimeline()
    return timeline.value
  }

  async function uploadMedia(file) {
    const res = await mediaApi.upload(file)
    galleryDirty.value = true
    return res
  }

  async function removeMedia(id) {
    await mediaApi.remove(id)
    items.value = items.value.filter((m) => m.id !== id)
    galleryDirty.value = true
  }

  // 首页轮播池：后端随机返回的照片数组。
  // 失败时返回空数组，由调用方决定是否退化（不轮播），绝不抛错阻断首页其他模块。
  async function fetchRandomMedia(limit = 20) {
    try {
      const list = await mediaApi.getRandom(limit)
      return Array.isArray(list) ? list.filter((m) => m?.thumbnailPath) : []
    } catch {
      return []
    }
  }

  // 签名完成后自增，通知视图重算图片地址。需声明在 getMediaUrl 之前。
  const signedVersion = ref(0)
  function bumpVersion() {
    signedVersion.value++
  }

  // 命中缓存返回签名地址，未命中返回空串并后台补签
  function getMediaUrl(path) {
    void signedVersion.value
    if (!path) return ''
    if (/^https?:\/\//i.test(path)) return path
    const hit = peekSignedUrl(path)
    if (hit) return `${API_BASE}${hit}`
    // 未命中：异步补签（不 await，避免模板里同步阻塞）
    signOne(path).then((signed) => {
      if (signed) bumpVersion()
    })
    return ''
  }

  // 批量预热签名
  async function prefetchUrls(list, pick = ['thumbnailPath', 'originalPath']) {
    const paths = []
    for (const item of list || []) {
      for (const k of pick) if (item?.[k]) paths.push(item[k])
    }
    await prefetchSignedUrls(paths)
    bumpVersion()
  }

  // 强制重新签名当前媒体在卡片里会用到的路径（图片 401/过期时兜底重试）
  async function refreshMediaUrls(media) {
    const t = media?.thumbnails
    const paths = [t?.s200, t?.s400, media?.thumbnailPath]
    if (!media?.mediaType || media.mediaType !== 'VIDEO') paths.push(media?.originalPath)
    const ok = await refreshSignedUrls(paths.filter(Boolean))
    if (ok) bumpVersion()
    return ok
  }

  // 取某档缩略图签名地址；该档缺失时回退到现有 400 缩略图，再不行回退原图
  function thumbUrl(media, size) {
    const t = media?.thumbnails
    if (t && t[size]) return getMediaUrl(t[size])
    return getMediaUrl(media?.thumbnailPath || media?.originalPath)
  }

  // 取“可用的最大档”缩略图：新版有 s2400，老数据只有 s1600/800，避免回退到 400 变糊
  function bestThumbUrl(media, sizes = ['s2400', 's1600', 's800', 's400']) {
    const t = media?.thumbnails
    if (t) {
      for (const s of sizes) {
        if (t[s]) return getMediaUrl(t[s])
      }
    }
    return getMediaUrl(media?.thumbnailPath || media?.originalPath)
  }

  // 卡片只给小档 srcset（200/400w），800/1600 大图留给灯箱与详情页，避免首屏解码大图
  function thumbSrcset(media) {
    const t = media?.thumbnails
    if (!t) return undefined
    const parts = []
    const s200 = t.s200 ? getMediaUrl(t.s200) : ''
    const s400 = t.s400 ? getMediaUrl(t.s400) : ''
    // 签名未就绪时地址为空，不能拼出 " 200w" 这类非法项
    if (s200) parts.push(`${s200} 200w`)
    if (s400) parts.push(`${s400} 400w`)
    return parts.join(', ') || undefined
  }

  return {
    items, years, timeline, total, loading, signedVersion, galleryDirty,
    markGalleryDirty, clearGalleryDirty,
    fetchMedia, fetchRandomMedia, fetchYears, fetchTimeline,
    uploadMedia, removeMedia, getMediaUrl, prefetchUrls, refreshMediaUrls, thumbUrl, bestThumbUrl, thumbSrcset,
  }
})
