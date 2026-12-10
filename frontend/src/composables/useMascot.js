// 小陶互动事件：仅在正向节点（收藏、上传成功、保存故事）通知小陶庆祝，避免任意点击都冒红心打扰用户
const EVENT_NAME = 'xiaotao:celebrate'

export function celebrateMascot(reason = 'joy') {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { reason } }))
}

export function onMascotCelebrate(handler) {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(EVENT_NAME, handler)
  return () => window.removeEventListener(EVENT_NAME, handler)
}
