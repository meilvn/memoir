import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'
import { useMediaStore } from '@/stores/media'

// 优先选取适合 A4 打印的 800w 缩略图，缺失时逐级回退
export function pickPrintThumb(media) {
  if (!media) return ''
  return (
    media.thumbnails?.s800 ||
    media.thumbnails?.s400 ||
    media.thumbnailPath ||
    media.originalPath ||
    ''
  )
}

export function formatPrintDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

function waitForImages(rootEl, timeoutMs = 5000) {
  const scope = rootEl || document
  const imgs = Array.from(scope.querySelectorAll('img')).filter((img) => {
    const src = img.getAttribute('src')
    return Boolean(src)
  })
  if (!imgs.length) return Promise.resolve()

  const tasks = imgs.map(
    (img) =>
      new Promise((resolve) => {
        img.loading = 'eager'
        const done = () => {
          if (typeof img.decode === 'function') {
            img.decode().catch(() => {}).finally(resolve)
          } else {
            resolve()
          }
        }
        if (img.complete) {
          done()
          return
        }
        const finish = () => {
          img.removeEventListener('load', finish)
          img.removeEventListener('error', finish)
          done()
        }
        img.addEventListener('load', finish, { once: true })
        img.addEventListener('error', finish, { once: true })
      }),
  )

  return Promise.race([
    Promise.all(tasks),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ])
}

export function usePrintBook() {
  const mediaStore = useMediaStore()
  const printing = ref(false)
  const printReady = ref(false)

  let prevTitle = null
  let fallbackTimer = null

  function restoreAfterPrint() {
    clearTimeout(fallbackTimer)
    fallbackTimer = null
    if (prevTitle !== null) {
      document.title = prevTitle
      prevTitle = null
    }
    printing.value = false
    printReady.value = false
  }

  function onBeforePrint() {
    printReady.value = true
  }

  function onAfterPrint() {
    restoreAfterPrint()
  }

  onMounted(() => {
    window.addEventListener('beforeprint', onBeforePrint)
    window.addEventListener('afterprint', onAfterPrint)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('beforeprint', onBeforePrint)
    window.removeEventListener('afterprint', onAfterPrint)
    restoreAfterPrint()
  })

  async function printPage({ title, paths = [], rootEl = null } = {}) {
    if (printing.value) return
    printing.value = true

    try {
      const uniquePaths = [...new Set((paths || []).filter(Boolean))]
      if (uniquePaths.length) {
        await prefetchSignedUrls(uniquePaths)
        mediaStore.signedVersion++
      }

      printReady.value = true
      await nextTick()
      await waitForImages(rootEl, 5000)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

      if (title) {
        prevTitle = document.title
        document.title = title
      }

      // 部分环境下取消打印不触发 afterprint，打印调用返回后再兜底恢复标题与按钮状态
      window.print()
      fallbackTimer = setTimeout(restoreAfterPrint, 600)
    } catch {
      restoreAfterPrint()
      throw new Error('PRINT_PREPARE_FAILED')
    }
  }

  return {
    printing,
    printReady,
    printPage,
  }
}
