import { ref, computed, nextTick } from 'vue'
import gsap from 'gsap'
import { isReduced } from './useHomeMotion'

/* ===== 首屏轮播池 =====
 * 来源：后端 /media/random（全库随机照片）。
 * 策略：登录后一次取 INITIAL_POOL 张，本地定时轮播；剩 REFILL_AT 张时后台补货，
 *      保证不出现「循环回同一张」的空档。接口失败则退化为「只显示一张」。
 */
const INITIAL_POOL = 20
const REFILL_SIZE = 10
const REFILL_AT = 3
const ROTATE_MS = 6000
const MAX_POOL = 60

export function useHeroCarousel({ mediaStore, authStore, heroPhotoEl, recentMedia, stories }) {
  const carouselPool = ref([])
  const carouselIndex = ref(0)
  const carouselPaused = ref(false)
  let rotateTimer = null
  let carouselTween = null
  let refilling = false
  // 记录当前显示的照片 id：切换期间 coverMedia 已被替换，但动画结束前点击应跳当前可见的那张
  const currentPhotoId = ref(null)

  /* 图层数组：由 Vue 渲染，最多保持 2 层（当前 + 正在进入的）。
   * 切换时 push 一层，动画结束后只保留最后那一层。
   * 这样做的好处：Vue 完全知道 DOM 里有几个节点，不会在 patch 时算错位置。
   */
  const heroLayers = ref([])
  let layerSeq = 0
  const currentLayerKey = ref(null)

  function setLayerRef(el, key) {
    if (!el) return
    layerRefs.set(key, el)
  }
  const layerRefs = new Map()

  // 池子至少 2 张才轮播；少于 2 张时完全退化为静态一张
  const canRotate = computed(() => authStore.isLoggedIn && carouselPool.value.length > 1)

  const coverMedia = computed(() => {
    const pool = carouselPool.value
    if (pool.length) return pool[carouselIndex.value % pool.length]
    // 兜底：轮播池为空（接口失败 / 无照片）时沿用原有逻辑
    return recentMedia.value[0] || stories.value[0]?.media || null
  })

  // 日期单独跟随：动画中途先切到新图，日期延迟一点再变
  const captionDate = ref(null)

  // 某个图层加载失败：清掉它，若是当前层则跳过这张继续
  function onLayerError(key) {
    const layer = heroLayers.value.find((l) => l.key === key)
    if (!layer) return
    // 签名还没好时 src 是空的，这不算"图片坏了"，等签名回来会重新赋值
    if (!mediaStore.getMediaUrl(layer.thumbnailPath)) return
    // 失败层移出数组（Vue 会移除对应 DOM）
    heroLayers.value = heroLayers.value.filter((l) => l.key !== key)
    layerRefs.delete(key)
    if (key === currentLayerKey.value) {
      const badIndex = carouselPool.value.findIndex((m) => m.id === layer.mediaId)
      if (badIndex >= 0) carouselPool.value.splice(badIndex, 1)
      if (carouselPool.value.length > 1) stepCarousel(1)
    }
  }

  function makeLayer(media) {
    return {
      key: `L${++layerSeq}`,
      mediaId: media.id,
      thumbnailPath: media.thumbnailPath,
      alt: media.filename || '',
    }
  }

  async function loadCarouselPool() {
    const list = await mediaStore.fetchRandomMedia(INITIAL_POOL)
    if (!list.length) return

    carouselPool.value = list
    carouselIndex.value = 0
    currentPhotoId.value = list[0].id
    captionDate.value = list[0].takenAt
    // 初始只放一层
    heroLayers.value = [makeLayer(list[0])]
    currentLayerKey.value = heroLayers.value[0].key
  }

  // 轮播池不可用时，用最近回忆 / 故事封面兜底渲染静态一张，
  // 保证首屏照片区域不会因为接口失败而整体空白。
  function fallbackCover() {
    if (heroLayers.value.length) return
    const m = recentMedia.value[0] || stories.value[0]?.media
    if (!m?.thumbnailPath) return
    heroLayers.value = [makeLayer(m)]
    currentLayerKey.value = heroLayers.value[0].key
    captionDate.value = m.takenAt
    currentPhotoId.value = m.id
  }

  // 预加载：切换前先把下一张图塞进浏览器缓存，避免淡入时才拉取
  function preloadNext() {
    const pool = carouselPool.value
    if (pool.length < 2) return
    const next = pool[(carouselIndex.value + 1) % pool.length]
    const url = mediaStore.getMediaUrl(next.thumbnailPath)
    if (url) new Image().src = url
  }

  // 补货：快播完时后台追加，按 id 去重，避免重复出现
  async function refillPool() {
    if (refilling) return
    refilling = true
    try {
      const more = await mediaStore.fetchRandomMedia(REFILL_SIZE)
      if (!more.length) return
      const seen = new Set(carouselPool.value.map((m) => m.id))
      const fresh = more.filter((m) => !seen.has(m.id))
      if (!fresh.length) return

      carouselPool.value.push(...fresh)
      // 池子过长时裁掉已播过的部分，保持索引指向当前这张
      if (carouselPool.value.length > MAX_POOL) {
        const drop = carouselPool.value.length - 40
        carouselPool.value.splice(0, drop)
        carouselIndex.value = Math.max(carouselIndex.value - drop, 0)
      }
    } finally {
      refilling = false
    }
  }

  function startAutoRotate() {
    stopAutoRotate()
    if (!canRotate.value || isReduced()) return
    rotateTimer = setInterval(() => {
      // 悬停中 / 页面不可见 / 已有转场在跑时不自动切
      if (carouselPaused.value || document.hidden || carouselTween?.isActive()) return
      stepCarousel(1)
    }, ROTATE_MS)
  }

  function stopAutoRotate() {
    if (rotateTimer) {
      clearInterval(rotateTimer)
      rotateTimer = null
    }
  }

  function pauseCarousel() {
    carouselPaused.value = true
  }

  function resumeCarousel() {
    carouselPaused.value = false
  }

  /* 切换核心：方案三「拍立得卡片甩入」
   * 新图带旋转从侧下方甩入并回弹，终点即静态姿态；旧图向上淡出。
   *
   * 实现要点：
   * 1. 图层由 Vue 的 v-for 渲染（heroLayers），绝不在 JS 里 insertBefore，
   *    否则 Vue patch 时会算错节点位置，导致旧图层越积越多。
   * 2. GSAP 只负责给「已存在的 DOM 节点」加动画，不负责增删节点。
   * 3. 动画结束后把数组裁到只剩最后一层，Vue 自动移除旧节点。
   */
  function stepCarousel(dir) {
    const pool = carouselPool.value
    if (pool.length < 2) return
    if (carouselTween?.isActive()) return

    const nextIndex = (carouselIndex.value + dir + pool.length) % pool.length
    const nextData = pool[nextIndex]
    const nextUrl = mediaStore.getMediaUrl(nextData.thumbnailPath)
    if (!nextUrl) return

    const oldLayer = heroLayers.value[heroLayers.value.length - 1]
    if (!oldLayer) return

    // 1) 先把新层加入数组，Vue 会渲染出新的 <img>
    const newLayer = makeLayer(nextData)
    heroLayers.value = [...heroLayers.value, newLayer]

    // 2) 等 Vue 把 DOM 渲染出来（nextTick 之后 ref 才可用）
    nextTick(() => {
      const oldEl = layerRefs.get(oldLayer.key)
      const newEl = layerRefs.get(newLayer.key)
      if (!oldEl || !newEl) {
        // DOM 没准备好：回滚，避免卡在中间态
        heroLayers.value = [oldLayer]
        return
      }

      // 新层先设好起始状态，避免「原尺寸闪一下」
      gsap.set(newEl, { x: dir * 90, y: 28, rotate: dir * 9, scale: 0.94, opacity: 0 })

      const play = () => {
        carouselIndex.value = nextIndex
        currentPhotoId.value = nextData.id
        currentLayerKey.value = newLayer.key

        carouselTween = gsap
          .timeline({
            onComplete: () => {
              // 只保留最新一层，Vue 自动移除旧的 DOM 节点
              heroLayers.value = [newLayer]
              gsap.set(newEl, { clearProps: 'all' })
              carouselTween = null
              preloadNext()
              if (pool.length - carouselIndex.value <= REFILL_AT) refillPool()
            },
          })
          // 旧相纸：向上退场 + 缩小淡出，让位给新相纸
          .to(
            oldEl,
            { opacity: 0, y: -26, scale: 0.94, duration: 0.4, ease: 'power2.in' },
            0,
          )
          .to(
            newEl,
            { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1, duration: 0.8, ease: 'back.out(1.5)' },
            0.1,
          )

        // 日期错开 0.2s，做出层次
        const cap = heroPhotoEl.value?.querySelector('figcaption')
        if (cap) {
          gsap.to(cap, {
            opacity: 0,
            y: 4,
            duration: 0.2,
            ease: 'power1.in',
            delay: 0.18,
            onComplete: () => {
              captionDate.value = nextData.takenAt
              gsap.fromTo(
                cap,
                { opacity: 0, y: -4 },
                { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out', clearProps: 'opacity,transform' },
              )
            },
          })
        }
      }

      // 3) 等新图解码完成再播动画，避免空白帧
      if (newEl.complete && newEl.naturalWidth > 0) {
        play()
      } else {
        newEl.addEventListener('load', play, { once: true })
        newEl.addEventListener(
          'error',
          () => {
            // 这一张失败：撤掉新层，跳过它继续下一张
            heroLayers.value = [oldLayer]
            layerRefs.delete(newLayer.key)
            const badIndex = pool.findIndex((m) => m.id === nextData.id)
            if (badIndex >= 0) pool.splice(badIndex, 1)
            if (pool.length > 1) stepCarousel(dir)
          },
          { once: true },
        )
      }
    })
  }

  function dispose() {
    stopAutoRotate()
    carouselTween?.kill()
    carouselTween = null
  }

  return {
    carouselPool,
    carouselIndex,
    carouselPaused,
    currentPhotoId,
    heroLayers,
    currentLayerKey,
    canRotate,
    coverMedia,
    captionDate,
    setLayerRef,
    onLayerError,
    loadCarouselPool,
    fallbackCover,
    startAutoRotate,
    stopAutoRotate,
    pauseCarousel,
    resumeCarousel,
    stepCarousel,
    dispose,
  }
}
