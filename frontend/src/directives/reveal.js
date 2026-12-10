// 滚动渐显指令：元素进入视口时播放原生 8px 上浮淡入动画（零第三方依赖）
// 用法：v-reveal="index * 40"（数字为错峰延迟毫秒数，可省略）
const observer =
  typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return
            const el = entry.target
            observer.unobserve(el)
            const delay = Number(el.dataset.revealDelay || 0)
            if (typeof el.animate === 'function') {
              const anim = el.animate(
                [
                  { opacity: 0, transform: 'translateY(8px)' },
                  { opacity: 1, transform: 'translateY(0)' },
                ],
                {
                  duration: 240,
                  delay,
                  easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
                  fill: 'both',
                },
              )
              anim.onfinish = () => {
                el.style.opacity = ''
                el.style.transform = ''
              }
            } else {
              el.style.opacity = ''
              el.style.transform = ''
            }
          })
        },
        { threshold: 0.1, rootMargin: '0px 0px -32px 0px' },
      )
    : null

function animationsDisabled() {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-animations') === 'off') {
    return true
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return true
  }
  return false
}

export const vReveal = {
  mounted(el, binding) {
    if (!observer || animationsDisabled()) {
      return // 无 IO 支持或关闭动效时直接显示
    }
    el.style.opacity = '0'
    el.dataset.revealDelay = String(binding.value ?? 0)
    observer.observe(el)
  },
  beforeUnmount(el) {
    observer?.unobserve(el)
  },
}

// 数字滚动动画（首页与统计页共用）：从 0 按 outExpo 曲线滚动到目标值
export function countUp(el, target, duration = 1200) {
  if (!el) return
  const end = Number(target) || 0
  if (animationsDisabled() || typeof requestAnimationFrame === 'undefined' || duration <= 0) {
    el.textContent = Math.round(end).toLocaleString('zh-CN')
    return
  }
  const start = performance.now()
  function tick(now) {
    const t = Math.min(1, (now - start) / duration)
    const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t)
    el.textContent = Math.round(end * eased).toLocaleString('zh-CN')
    if (t < 1) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
