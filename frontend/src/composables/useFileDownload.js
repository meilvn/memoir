import { useToast } from 'vue-toastification'

// 优先用 media.filename，否则从签名地址路径推导，并在缺少扩展名时按 MIME 补上
export function resolveDownloadName(filename, url, mimeType) {
  const name = String(filename || '').trim()
  if (name) return name
  let base = ''
  try {
    const u = new URL(url, window.location.href)
    const seg = u.pathname.split('/').filter(Boolean).pop() || ''
    base = decodeURIComponent(seg)
  } catch {
    base = 'download'
  }
  if (!base) base = 'download'
  if (!/\.[a-z0-9]{2,8}$/i.test(base)) {
    const extByMime = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'image/heic': '.heic',
      'video/mp4': '.mp4',
      'video/quicktime': '.mov',
      'video/webm': '.webm',
    }
    const ext = extByMime[(mimeType || '').toLowerCase().split(';')[0].trim()] || ''
    if (ext) base += ext
  }
  return base
}

// 通过 fetch 取 blob 后用同源 blob URL 下载；fetch 失败时给出提示并兜底新开原图
export async function saveRemoteFile(url, filename, options = {}) {
  const toast = options.toast || useToast()
  const errorMessage = options.errorMessage || '下载失败，已在新标签页打开原图'
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = resolveDownloadName(filename, url, blob.type)
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(blobUrl)
    return true
  } catch {
    // 固定 id 让连续失败只保留一条提示，避免重复 toast
    toast.error(errorMessage, { id: 'save-remote-file-error' })
    if (options.fallback !== false) window.open(url, '_blank', 'noopener')
    return false
  }
}
