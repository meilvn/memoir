import { ref } from 'vue'
import { useToast } from 'vue-toastification'
import { mediaApi } from '@/api'
import { useMediaStore } from '@/stores/media'

const PAGE_SIZE = 18

/**
 * 画廊分页：优先使用后端游标分页（cursor / nextCursor / hasMore），
 * 若响应中完全没有 nextCursor 字段，则回退旧的 page 分页逻辑。
 * 不再使用全量窗口重取。
 */
export function useGalleryPaging({ buildFilterParams }) {
  const mediaStore = useMediaStore()
  const toast = useToast()

  const items = ref([])
  const loading = ref(false)
  const total = ref(0)
  const hasMore = ref(true)
  const loadingMore = ref(false)
  const currentPage = ref(1)
  const nextCursor = ref(null)

  // null 未探测；true 走游标分页；false 回退旧 page 分页
  let cursorSupported = null
  let loadSeq = 0

  function buildQueryParams(page = 1, limit = PAGE_SIZE) {
    return { ...buildFilterParams(), page, limit }
  }

  function hasCursorField(data) {
    return !!data && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, 'nextCursor')
  }

  function resolveCursorState(data) {
    nextCursor.value = data.nextCursor || null
    hasMore.value = typeof data.hasMore === 'boolean'
      ? data.hasMore && Boolean(nextCursor.value)
      : Boolean(nextCursor.value)
  }

  async function loadMedia(reset = true) {
    // 加载下一页时不能用 loading（它会整页切成骨架屏，列表高度塌陷导致滚动条闪回顶部）
    if (!reset && loadingMore.value) return
    if (!reset && !hasMore.value) return
    if (!reset && cursorSupported !== false && !nextCursor.value) return
    if (reset) {
      loading.value = true
      loadingMore.value = false
    } else {
      loadingMore.value = true
    }
    const seq = ++loadSeq
    try {
      let data
      let freshItems = []
      if (reset) {
        const params = { ...buildFilterParams(), limit: PAGE_SIZE }
        if (cursorSupported === false) params.page = 1
        data = await mediaApi.findAll(params)
        if (seq !== loadSeq) return
        const usingCursor = hasCursorField(data)
        cursorSupported = usingCursor
        currentPage.value = 1
        items.value = data.items || []
        freshItems = items.value
        total.value = data.total ?? items.value.length
        if (usingCursor) {
          resolveCursorState(data)
        } else {
          nextCursor.value = null
          hasMore.value = items.value.length < total.value
        }
      } else if (cursorSupported) {
        const cursor = nextCursor.value
        data = await mediaApi.findAll({ ...buildFilterParams(), cursor, limit: PAGE_SIZE })
        if (seq !== loadSeq) return
        const prev = items.value
        const prevIds = new Set(prev.map((m) => m.id))
        const appended = (data.items || []).filter((m) => !prevIds.has(m.id))
        items.value = [...prev, ...appended]
        freshItems = appended
        total.value = data.total ?? total.value
        resolveCursorState(data)
      } else {
        const page = currentPage.value + 1
        data = await mediaApi.findAll({ ...buildFilterParams(), page, limit: PAGE_SIZE })
        if (seq !== loadSeq) return
        const prev = items.value
        const prevIds = new Set(prev.map((m) => m.id))
        const appended = (data.items || []).filter((m) => !prevIds.has(m.id))
        items.value = [...prev, ...appended]
        freshItems = appended
        currentPage.value = page
        total.value = data.total ?? total.value
        hasMore.value = items.value.length < total.value
      }

      // 同步当前画廊列表到 store，供媒体详情页左右切换与键盘翻页复用
      mediaStore.items = items.value
      // 只预热新卡片实际使用的小档缩略图；原图路径等开灯箱/详情时再按需签名，避免白签原图
      const thumbPaths = freshItems.flatMap((m) => [
        m.thumbnails?.s200,
        m.thumbnails?.s400,
        m.thumbnailPath,
      ].filter(Boolean))
      if (thumbPaths.length) {
        await mediaStore.prefetchUrls(thumbPaths.map((p) => ({ p })), ['p'])
      }
    } catch {
      if (seq === loadSeq) toast.error('加载失败')
    } finally {
      if (seq === loadSeq) {
        if (reset) loading.value = false
        else loadingMore.value = false
      }
    }
  }

  return {
    items,
    loading,
    total,
    hasMore,
    loadingMore,
    loadMedia,
    buildQueryParams,
  }
}
