import { ref } from 'vue'
import { peopleApi } from '@/api'
import { useMediaStore } from '@/stores/media'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'

let faceApiPromise = null
let modelsLoadedPromise = null

const MODEL_BASE = `${import.meta.env.BASE_URL || '/'}models/face`.replace(/\/{2,}/g, '/')
const MAX_SCAN_SIDE = 1024
const MIN_CONFIDENCE = 0.55

async function loadFaceApi() {
  if (!faceApiPromise) {
    faceApiPromise = import('@vladmandic/face-api')
  }
  return faceApiPromise
}

/** 懒加载内置离线人脸模型（从本地 /models/face 读取，绝不访问外网 CDN） */
export async function ensureFaceModelsLoaded() {
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = (async () => {
      const faceapi = await loadFaceApi()
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_BASE),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_BASE),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_BASE),
      ])
      return faceapi
    })().catch((err) => {
      modelsLoadedPromise = null
      throw err
    })
  }
  return modelsLoadedPromise
}

function loadHtmlImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片加载失败'))
    img.src = src
  })
}

function drawResizedCanvas(img) {
  const w = img.naturalWidth || img.width || 1
  const h = img.naturalHeight || img.height || 1
  const scale = Math.min(1, MAX_SCAN_SIDE / Math.max(w, h))
  const cw = Math.max(1, Math.round(w * scale))
  const ch = Math.max(1, Math.round(h * scale))
  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0, cw, ch)
  return { canvas, width: cw, height: ch }
}

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v) || 0))
}

/** 对单张图片 URL 执行本地离线人脸检测并提取 128 维特征向量 */
export async function detectFacesInImageUrl(imageUrl) {
  if (!imageUrl) return []
  const faceapi = await ensureFaceModelsLoaded()
  const img = await loadHtmlImage(imageUrl)
  const { canvas, width, height } = drawResizedCanvas(img)

  const detections = await faceapi
    .detectAllFaces(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: MIN_CONFIDENCE }))
    .withFaceLandmarks(true)
    .withFaceDescriptors()

  return (detections || []).map((det) => {
    const b = det.detection.box
    return {
      box: {
        x: clamp01(b.x / width),
        y: clamp01(b.y / height),
        width: clamp01(b.width / width),
        height: clamp01(b.height / height),
      },
      descriptor: Array.from(det.descriptor || []),
      confidence: Math.round((det.detection.score || 0) * 1000) / 1000,
    }
  })
}

/** 上传后静默在本地浏览器对单张刚上传的照片跑一次离线识别，失败不影响上传流程 */
export async function scanUploadedFileSilently(mediaId, file) {
  if (!mediaId || !file || !file.type?.startsWith('image/')) return null
  const blobUrl = URL.createObjectURL(file)
  try {
    const faces = await detectFacesInImageUrl(blobUrl)
    return await peopleApi.saveScan(mediaId, faces)
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(blobUrl)
  }
}

/** 批量增量扫描控制器（支持随时暂停、继续，分批拉取待扫描照片） */
export function useBatchFaceScanner() {
  const mediaStore = useMediaStore()
  const scanning = ref(false)
  const paused = ref(false)
  const modelLoading = ref(false)
  const total = ref(0)
  const processed = ref(0)
  const detectedFaces = ref(0)
  const currentFilename = ref('')
  const error = ref('')

  let abortFlag = false

  function sleepTick() {
    return new Promise((r) => setTimeout(r, 40))
  }

  async function waitWhilePaused() {
    while (paused.value && !abortFlag) {
      await new Promise((r) => setTimeout(r, 150))
    }
  }

  async function startScan(onBatchFinished) {
    if (scanning.value) {
      paused.value = false
      return
    }
    abortFlag = false
    paused.value = false
    error.value = ''
    processed.value = 0
    detectedFaces.value = 0
    currentFilename.value = ''
    scanning.value = true

    try {
      modelLoading.value = true
      await ensureFaceModelsLoaded()
      modelLoading.value = false

      while (!abortFlag) {
        await waitWhilePaused()
        if (abortFlag) break

        const batch = await peopleApi.getUnscanned(16)
        const list = batch?.items || []
        if (!total.value) total.value = Number(batch?.remaining || list.length)
        if (!list.length) break

        // 预签本批待扫描缩略图（优先 s800 兼顾速度与识别精度）
        const paths = []
        for (const m of list) {
          const p = m.thumbnails?.s800 || m.thumbnailPath || m.originalPath
          if (p) paths.push(p)
        }
        if (paths.length) await prefetchSignedUrls([...new Set(paths)])

        for (const m of list) {
          await waitWhilePaused()
          if (abortFlag) break

          currentFilename.value = m.filename || ''
          const url = mediaStore.getMediaUrl(m.thumbnails?.s800 || m.thumbnailPath || m.originalPath)
          let faces = []
          try {
            if (url) faces = await detectFacesInImageUrl(url)
          } catch {
            // 单张解码异常跳过但仍标记已扫，防止卡死队列
            faces = []
          }

          const res = await peopleApi.saveScan(m.id, faces)
          detectedFaces.value += Number(res?.detected || 0)
          processed.value += 1
          await sleepTick()
        }

        if (typeof onBatchFinished === 'function') {
          await onBatchFinished()
        }
      }
    } catch (err) {
      error.value = err?.message || '本地模型加载或扫描失败'
    } finally {
      modelLoading.value = false
      scanning.value = false
      paused.value = false
      currentFilename.value = ''
    }
  }

  function pauseScan() {
    if (scanning.value) paused.value = true
  }

  function resumeScan() {
    if (scanning.value) paused.value = false
  }

  function stopScan() {
    abortFlag = true
    paused.value = false
  }

  return {
    scanning,
    paused,
    modelLoading,
    total,
    processed,
    detectedFaces,
    currentFilename,
    error,
    startScan,
    pauseScan,
    resumeScan,
    stopScan,
  }
}
