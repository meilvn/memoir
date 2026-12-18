import { watch, onUnmounted } from 'vue'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { isReduced } from './useHomeMotion'

gsap.registerPlugin(ScrollTrigger)

/* ===== 时光之旅：GSAP 滚动叙事 =====
 * 照片揭幕、年份聚焦、正文错峰、时间轴生长。
 * 仅在首个故事渲染出来后初始化一次，行为与原先首页统一动效一致。
 */
export function useJourneyNarrative(journeyStory, els) {
  let ctx = null
  let started = false

  const stopWatch = watch(
    journeyStory,
    (story) => {
      if (!story || started || isReduced()) return
      if (!els.sectionEl.value) return
      started = true

      ctx = gsap.context(() => {
        gsap.set(els.photoEl.value, { clipPath: 'inset(100% 0% 0% 0%)', scale: 1.06 })
        gsap.set(els.yearEl.value, { opacity: 0, filter: 'blur(14px)' })

        ScrollTrigger.create({
          trigger: els.sectionEl.value,
          start: 'top 78%',
          once: true,
          onEnter: () => {
            gsap.to(els.photoEl.value, {
              clipPath: 'inset(0% 0% 0% 0%)',
              scale: 1,
              duration: 1.05,
              ease: 'power3.out',
            })
            gsap.to(els.yearEl.value, {
              opacity: 1,
              filter: 'blur(0px)',
              duration: 1,
              ease: 'power2.out',
            })
            gsap.from([els.kickerEl.value, els.contentEl.value], {
              y: 18,
              opacity: 0,
              duration: 0.75,
              stagger: 0.18,
              delay: 0.15,
              ease: 'power2.out',
            })
            if (els.lineEl.value) {
              gsap.from(els.lineEl.value, {
                scaleX: 0,
                transformOrigin: 'left center',
                duration: 1.1,
                delay: 0.2,
                ease: 'power2.inOut',
              })
            }
            if (els.nodeRefs.value.length) {
              gsap.from(els.nodeRefs.value, {
                opacity: 0,
                y: 8,
                duration: 0.5,
                stagger: 0.1,
                delay: 0.35,
              })
            }
          },
        })
      }, els.sectionEl.value)
    },
    { immediate: true, flush: 'post' },
  )

  onUnmounted(() => {
    stopWatch()
    if (ctx) {
      ctx.revert()
      ctx = null
    }
  })
}
