import { defineStore } from 'pinia'
import { ref } from 'vue'
import { mediaApi, notesApi, fileUrl } from '@/api'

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

  function getMediaUrl(path) {
    return fileUrl(path)
  }

  return { items, years, timeline, total, loading, fetchMedia, fetchRandomMedia, fetchYears, fetchTimeline, uploadMedia, removeMedia, getMediaUrl }
})
