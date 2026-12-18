import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { countUp } from '@/directives/reveal'

gsap.registerPlugin(ScrollTrigger)

export function isReduced() {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-animations') === 'off') {
    return true
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/* ===== 首屏 GSAP 动效 ===== */
export function useHomeMotion({
  rootEl,
  heroEl,
  heroCopyEl,
  heroPhotoEl,
  titleEl,
  ruleEl,
  photosRef,
  storiesRef,
  stats,
  startAutoRotate,
}) {
  let ctx = null

  function initMotion() {
    if (isReduced()) return // 尊重系统设置，直接停在终态

    ctx = gsap.context(() => {
      // 1) 首屏文字：两行依次上浮入场
      if (titleEl.value) {
        gsap.from(titleEl.value.querySelectorAll('.line'), {
          opacity: 0,
          y: 26,
          duration: 0.95,
          stagger: 0.14,
          ease: 'power2.out',
        })
      }
      if (ruleEl.value) {
        gsap.from(ruleEl.value, {
          scaleX: 0,
          opacity: 0,
          transformOrigin: 'left center',
          duration: 0.8,
          delay: 0.35,
          ease: 'power2.out',
        })
      }

      // 2) 首屏实体照片：从下方浮起并旋正
      // 注意：入场动画作用在外层 .hero-photo（figure）上，
      //      而轮播转场作用在内层 .hero-photo-img 上，两者互不覆盖。
      const heroFigure = heroPhotoEl.value?.querySelector('.hero-photo')
      if (heroFigure) {
        gsap.fromTo(
          heroFigure,
          { y: 26, opacity: 0, rotate: 0, scale: 0.96 },
          { y: 0, opacity: 1, rotate: -2.6, scale: 1, duration: 1.1, delay: 0.15, ease: 'power3.out' },
        )
        // 动画结束后交还 CSS，保证 hover 的 rotate/位移还能生效
        gsap.delayedCall(1.3, () => {
          if (heroFigure) gsap.set(heroFigure, { clearProps: 'transform,opacity' })
          // 入场结束，开始自动轮播
          startAutoRotate()
        })
      } else {
        startAutoRotate()
      }

      // 3) 数字递增：沿用现有 countUp，不另造一套
      if (photosRef.value) countUp(photosRef.value, stats.value.photos || 0, 900)
      if (storiesRef.value) countUp(storiesRef.value, stats.value.noteCount || 0, 1050)

      // 4) 首屏随滚动轻微上移淡出
      if (heroEl.value) {
        gsap.to(heroCopyEl.value, {
          y: -36,
          opacity: 0.55,
          ease: 'none',
          scrollTrigger: { trigger: heroEl.value, start: 'top top', end: 'bottom top', scrub: true },
        })
      }
    }, rootEl.value)
  }

  function revert() {
    if (ctx) {
      ctx.revert()
      ctx = null
    }
  }

  return { initMotion, revert }
}
