import { computed, ref } from 'vue'

// 「重走旅途」自动飞行回放状态机
export function useTour({
  chronoPlaces,
  focusCityCamera,
  updateProvinceStates,
  emitHover,
  onBeforeStart,
  resetCamera,
}) {
  const tourActive = ref(false)
  const tourIndex = ref(0)
  let tourTimer = null

  const tourCurrentPlace = computed(() =>
    tourActive.value ? chronoPlaces.value[tourIndex.value] || null : null,
  )

  function scheduleTourNext() {
    clearTimeout(tourTimer)
    tourTimer = setTimeout(() => {
      if (!tourActive.value) return
      tourIndex.value = (tourIndex.value + 1) % chronoPlaces.value.length
      flyToTourStop()
    }, 3800)
  }

  function flyToTourStop() {
    const place = chronoPlaces.value[tourIndex.value]
    if (!place) return
    updateProvinceStates()
    emitHover(place.key)
    focusCityCamera(place, 1.0, 1250, () => {
      if (tourActive.value) scheduleTourNext()
    })
  }

  function startTour() {
    if (chronoPlaces.value.length < 2) return
    if (onBeforeStart) onBeforeStart()
    tourActive.value = true
    tourIndex.value = 0
    flyToTourStop()
  }

  function stopTour(resetView = true) {
    clearTimeout(tourTimer)
    tourTimer = null
    const wasActive = tourActive.value
    tourActive.value = false
    emitHover('')
    updateProvinceStates()
    if (wasActive && resetView) {
      resetCamera()
    }
  }

  function toggleTour() {
    if (tourActive.value) stopTour(true)
    else startTour()
  }

  function stepTour(delta) {
    if (!tourActive.value || !chronoPlaces.value.length) return
    clearTimeout(tourTimer)
    const len = chronoPlaces.value.length
    tourIndex.value = (tourIndex.value + delta + len) % len
    flyToTourStop()
  }

  function disposeTour() {
    clearTimeout(tourTimer)
    tourTimer = null
  }

  return {
    tourActive,
    tourIndex,
    tourCurrentPlace,
    startTour,
    stopTour,
    toggleTour,
    stepTour,
    disposeTour,
  }
}
