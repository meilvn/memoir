import { ref } from 'vue'
import { useToast } from 'vue-toastification'
import { useMediaStore } from '@/stores/media'
import { celebrateMascot } from '@/composables/useMascot'

const MEDIA_FILE_EXT = /\.(jpe?g|png|gif|webp|bmp|heic|heif|mp4|mov|mkv|webm|avi|m4v)$/i

function isMediaFile(file) {
  const t = file?.type || ''
  if (t.startsWith('image/') || t.startsWith('video/')) return true
  return MEDIA_FILE_EXT.test(file?.name || '')
}

function hasFileTransfer(e) {
  return Array.from(e.dataTransfer?.types || []).includes('Files')
}

export function useGalleryDropUpload({ onUploaded } = {}) {
  const mediaStore = useMediaStore()
  const toast = useToast()

  const pageDragging = ref(false)
  let dragDepth = 0

  function onPageDragEnter(e) {
    if (!hasFileTransfer(e)) return
    dragDepth++
    pageDragging.value = true
  }

  function onPageDragOver(e) {
    if (!hasFileTransfer(e)) return
    pageDragging.value = true
  }

  function onPageDragLeave() {
    dragDepth = Math.max(0, dragDepth - 1)
    if (dragDepth === 0) pageDragging.value = false
  }

  async function onPageDrop(e) {
    dragDepth = 0
    pageDragging.value = false
    const dropped = Array.from(e.dataTransfer?.files || []).filter(isMediaFile)
    if (!dropped.length) return
    await uploadFilesBatch(dropped)
  }

  async function uploadFilesBatch(fileList) {
    const raw = Array.from(fileList || [])
    if (!raw.length) return
    const files = raw.filter(isMediaFile)
    if (!files.length) {
      toast.warning('未识别到可上传的图片或视频格式')
      return
    }
    let ok = 0
    let dup = 0
    let fail = 0
    let cursor = 0
    toast.info(`正在上传 ${files.length} 个文件…`)
    async function worker() {
      while (cursor < files.length) {
        const file = files[cursor++]
        try {
          await mediaStore.uploadMedia(file)
          ok++
        } catch (err) {
          const status = err?.response?.status
          if (status === 409) {
            dup++
          } else if (!status || status >= 500 || status === 429) {
            // 网络抖动自动重试 1 次
            try {
              await new Promise((r) => setTimeout(r, 1000))
              await mediaStore.uploadMedia(file)
              ok++
            } catch (retryErr) {
              if (retryErr?.response?.status === 409) dup++
              else fail++
            }
          } else {
            fail++
          }
        }
      }
    }
    // 控制为 2 并发，兼顾手机端 Safari 连接数与台式机处理速度
    await Promise.all(Array.from({ length: Math.min(2, files.length) }, () => worker()))
    if (ok) {
      toast.success(`成功上传 ${ok} 个回忆`)
      celebrateMascot('upload')
    }
    if (dup) toast.info(`跳过 ${dup} 个已存在的重复文件`)
    if (fail) toast.error(`${fail} 个文件上传失败`)
    await onUploaded?.()
  }

  async function handleUpload(eOrFiles) {
    let picked = []
    if (Array.isArray(eOrFiles)) {
      picked = eOrFiles
    } else if (eOrFiles?.target?.files) {
      picked = Array.from(eOrFiles.target.files)
      eOrFiles.target.value = ''
    }
    if (!picked.length) return
    await uploadFilesBatch(picked)
  }

  return {
    pageDragging,
    onPageDragEnter,
    onPageDragOver,
    onPageDragLeave,
    onPageDrop,
    handleUpload,
  }
}
