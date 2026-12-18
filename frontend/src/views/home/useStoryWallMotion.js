import { onMounted, onUnmounted } from 'vue'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { isReduced } from './useHomeMotion'

gsap.registerPlugin(ScrollTrigger)

/* ===== 故事墙：三列视差 + 卡片错峰入场 ===== */
export function useStoryWallMotion(wallEl, wallColRefs) {
  let ctx = null

  onMounted(() => {
    if (isReduced() || !wallEl.value) return

    ctx = gsap.context(() => {
      wallColRefs.value.forEach((col, i) => {
        if (!col) return
        const dist = [-44, -12, 26][i] ?? 0
        gsap.to(col, {
          y: dist,
          ease: 'none',
          scrollTrigger: { trigger: wallEl.value, start: 'top bottom', end: 'bottom top', scrub: 1 },
        })
      })

      const cards = wallEl.value.querySelectorAll('.wall-card')
      if (cards.length) {
        gsap.from(cards, {
          y: 22,
          opacity: 0,
          duration: 0.6,
          stagger: 0.07,
          ease: 'power2.out',
          scrollTrigger: { trigger: wallEl.value, start: 'top 82%', once: true },
        })
      }
    }, wallEl.value)
  })

  onUnmounted(() => {
    if (ctx) {
      ctx.revert()
      ctx = null
    }
  })
}
