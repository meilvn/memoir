import { defineStore } from 'pinia'
import { ref } from 'vue'
import { mediaApi, notesApi, API_BASE, peekSignedUrl } from '@/api'
import { prefetchSignedUrls, signOne } from '@/composables/useSignedUrl'

// Placeholder SVG for broken images
const PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#F2EDE4"/><text x="200" y="160" text-anchor="middle" fill="#A79E93" font-family="sans-serif" font-size="14">图片加载失败</text></svg>`
export const PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(PLACEHOLDER_SVG)}`

export const useMediaStore = defineStore('media', () => {
  const items = ref([])
  const years = ref([])
  const timeline = ref([])
  const total = ref(0)
  const loading = ref(false)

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
    return mediaApi.upload(file)
  }

  async function removeMedia(id) {
    await mediaApi.remove(id)
    items.value = items.value.filter((m) => m.id !== id)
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

  // 签名完成后递增版本号，通知依赖它的视图重算图片地址。
  // 必须声明在 getMediaUrl 之前：函数内部会读取它，若声明在后会触发 TDZ 报错。
  const signedVersion = ref(0)
  function bumpVersion() {
    signedVersion.value++
  }

  // 同步取签名地址：命中缓存直接返回，未命中返回空串（模板显示占位底色），
  // 同时触发后台签名，完成后靠 signedVersion 触发重渲染自动补上。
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

  // 批量预热：列表数据到手后调用，避免逐张发请求
  async function prefetchUrls(list, pick = ['thumbnailPath', 'originalPath']) {
    const paths = []
    for (const item of list || []) {
      for (const k of pick) if (item?.[k]) paths.push(item[k])
    }
    await prefetchSignedUrls(paths)
    bumpVersion()
  }

  return {
    items, years, timeline, total, loading, signedVersion,
    fetchMedia, fetchRandomMedia, fetchYears, fetchTimeline,
    uploadMedia, removeMedia, getMediaUrl, prefetchUrls,
  }
})
