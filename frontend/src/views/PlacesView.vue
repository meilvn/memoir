<template>
  <div class="places-page">
    <header class="page-head">
      <div>
        <p class="eyebrow">Footprints · 家庭足迹</p>
        <h1 class="page-title serif">去过的地方</h1>
        <p class="page-sub">
          <template v-if="data.totalLocations">
            我们在 <strong>{{ data.totalLocations }}</strong> 个地方留下了 <strong>{{ data.totalTaggedMedia }}</strong> 条带坐标的回忆
          </template>
          <template v-else>
            根据照片中的拍摄地点，按城市与旅行地收纳家庭回忆
          </template>
        </p>
      </div>
      <div class="head-links">
        <router-link to="/travel-map" class="btn btn-primary">
          <AppIcon name="map" :size="15" />
          <span>3D 中国旅行地图</span>
        </router-link>
        <router-link to="/year-review" class="btn btn-secondary">
          <AppIcon name="sparkle" :size="15" />
          <span>年度回忆报告</span>
        </router-link>
      </div>
    </header>

    <div v-if="loading" class="places-loading">
      <SkeletonCard v-for="n in 6" :key="n" variant="default" height="220px" />
    </div>

    <template v-else-if="data.places.length">
      <!-- 轻量化暖纸风经纬足迹图（仅在有 GPS 坐标时展示） -->
      <section v-if="geoPoints.length" class="map-panel card">
        <div class="map-head">
          <h2 class="serif">足迹坐标图</h2>
          <span class="map-hint">悬停查看地点，点击直接翻阅该地照片</span>
        </div>
        <div class="map-canvas">
          <svg viewBox="0 0 800 340" class="footprint-svg" role="img" aria-label="家庭足迹散点图">
            <!-- 经纬网格底纹 -->
            <g class="grid-lines">
              <line v-for="y in [68, 136, 204, 272]" :key="`h-${y}`" x1="0" :y1="y" x2="800" :y2="y" />
              <line v-for="x in [100, 200, 300, 400, 500, 600, 700]" :key="`v-${x}`" :x1="x" y1="0" :x2="x" y2="340" />
            </g>
            <!-- 连接线：按时间先后虚线串联足迹 -->
            <polyline
              v-if="routePolyline"
              :points="routePolyline"
              class="route-line"
              fill="none"
            />
            <!-- 足迹坐标点 -->
            <g
              v-for="pt in geoPoints"
              :key="pt.key"
              class="map-pin"
              :class="{ active: hoveredKey === pt.key }"
              tabindex="0"
              role="button"
              :aria-label="`${pt.label} · ${pt.count} 条回忆`"
              @mouseenter="hoveredKey = pt.key"
              @mouseleave="hoveredKey = ''"
              @focus="hoveredKey = pt.key"
              @blur="hoveredKey = ''"
              @click="openPlace(pt.label)"
              @keydown.enter="openPlace(pt.label)"
            >
              <circle :cx="pt.x" :cy="pt.y" :r="pt.r + 7" class="pin-halo" />
              <circle :cx="pt.x" :cy="pt.y" :r="pt.r" class="pin-dot" />
              <text :x="pt.x" :y="pt.y - pt.r - 7" class="pin-label" text-anchor="middle">
                {{ pt.label }} ({{ pt.count }})
              </text>
            </g>
          </svg>
        </div>
      </section>

      <!-- 城市回忆卡片墙 -->
      <section class="places-grid">
        <button
          v-for="p in data.places"
          :key="p.key"
          type="button"
          class="place-card card"
          @mouseenter="hoveredKey = p.key"
          @mouseleave="hoveredKey = ''"
          @click="openPlace(p.label)"
        >
          <div class="place-cover">
            <img
              v-if="p.coverPath"
              :src="mediaStore.getMediaUrl(p.coverPath)"
              :alt="p.label"
              loading="lazy"
            />
            <div v-else class="place-cover-placeholder">
              <AppIcon name="pin" :size="24" />
            </div>
            <span class="place-count">{{ p.count }} 张</span>
          </div>
          <div class="place-body">
            <div class="place-title-row">
              <strong class="place-name serif">{{ p.label }}</strong>
              <span v-if="p.country && p.country !== p.label" class="place-country">{{ p.country }}</span>
            </div>
            <p class="place-span">{{ formatSpan(p.earliestAt, p.latestAt) }}</p>
          </div>
        </button>
      </section>
    </template>

    <section v-else class="empty-wrap card">
      <EmptyMascot pose="camera" color="peach"><AppIcon name="pin" :size="18" /></EmptyMascot>
      <p class="empty-title serif">还没有识别到拍摄地点</p>
      <p class="empty-desc">上传带有手机定位（EXIF GPS）的照片后，这里会自动按城市为你点亮家庭足迹。</p>
      <router-link to="/upload" class="btn btn-primary">去上传照片</router-link>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { mediaApi } from '@/api'
import { useMediaStore } from '@/stores/media'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'

const router = useRouter()
const mediaStore = useMediaStore()
const toast = useToast()

const loading = ref(true)
const hoveredKey = ref('')
const data = ref({ totalLocations: 0, totalTaggedMedia: 0, places: [] })

// 将有经纬度的足迹点按自适应视野映射到 800×340 画布（兼顾本地出行与跨国旅行）
const geoPoints = computed(() => {
  const withCoords = (data.value.places || []).filter(
    (p) => typeof p.lat === 'number' && typeof p.lon === 'number',
  )
  if (!withCoords.length) return []

  const lats = withCoords.map((p) => p.lat)
  const lons = withCoords.map((p) => p.lon)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const minLon = Math.min(...lons)
  const maxLon = Math.max(...lons)

  const latSpan = Math.max(maxLat - minLat, 6)
  const lonSpan = Math.max(maxLon - minLon, 10)
  const padLat = latSpan * 0.25
  const padLon = lonSpan * 0.2

  const loLat = minLat - padLat
  const hiLat = maxLat + padLat
  const loLon = minLon - padLon
  const hiLon = maxLon + padLon

  const maxCount = Math.max(1, ...withCoords.map((p) => p.count))

  return withCoords.map((p) => {
    const nx = (p.lon - loLon) / (hiLon - loLon)
    const ny = 1 - (p.lat - loLat) / (hiLat - loLat)
    const x = 64 + nx * (800 - 128)
    const y = 46 + ny * (340 - 92)
    const r = 5 + Math.round((p.count / maxCount) * 7)
    return { ...p, x: Math.round(x), y: Math.round(y), r }
  })
})

const routePolyline = computed(() => {
  if (geoPoints.value.length < 2) return ''
  return [...geoPoints.value]
    .sort((a, b) => new Date(a.earliestAt).getTime() - new Date(b.earliestAt).getTime())
    .map((p) => `${p.x},${p.y}`)
    .join(' ')
})

function formatSpan(earliest, latest) {
  if (!latest) return ''
  const y1 = earliest ? new Date(earliest).getFullYear() : null
  const y2 = new Date(latest).getFullYear()
  if (y1 && y1 !== y2) return `${y1} – ${y2} 年`
  const d = new Date(latest)
  return `${d.getFullYear()}年${d.getMonth() + 1}月`
}

function openPlace(label) {
  router.push({ path: '/gallery', query: { place: label } })
}

onMounted(async () => {
  loading.value = true
  try {
    const res = await mediaApi.getPlaces()
    data.value = res || { totalLocations: 0, totalTaggedMedia: 0, places: [] }
    const covers = (data.value.places || []).map((p) => p.coverPath).filter(Boolean)
    if (covers.length) await prefetchSignedUrls([...new Set(covers)])
  } catch {
    toast.error('加载家庭足迹失败')
  } finally {
    loading.value = false
  }
})
</script>

<style scoped lang="scss">
.places-page {
  max-width: 1040px;
  margin: 0 auto;
  padding-bottom: $space-8;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: $space-4;
  flex-wrap: wrap;
  margin-bottom: $space-6;
  padding-bottom: $space-4;
  border-bottom: 1px solid var(--border);
}

.head-links {
  display: flex;
  align-items: center;
  gap: $space-2;
  flex-wrap: wrap;
}

.eyebrow {
  font-size: $text-xs;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: 6px;
}

.page-title {
  font-size: $text-3xl;
  font-weight: 600;
}

.page-sub {
  margin-top: 6px;
  font-size: $text-sm;
  color: var(--text-secondary);

  strong {
    color: var(--primary);
    font-weight: 600;
  }
}

.places-loading {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: $space-4;
}

.map-panel {
  padding: $space-5;
  margin-bottom: $space-5;
}

.map-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px $space-3;
  margin-bottom: $space-3;

  h2 {
    font-size: $text-lg;
    font-weight: 600;
    white-space: nowrap;
  }
}

.map-hint {
  font-size: $text-xs;
  color: var(--text-muted);
}

.map-canvas {
  border-radius: $radius-md;
  background: color-mix(in srgb, var(--primary) 4%, var(--bg-light));
  border: 1px solid var(--border);
  overflow: hidden;
}

.footprint-svg {
  width: 100%;
  height: auto;
  display: block;
}

.grid-lines line {
  stroke: var(--border);
  stroke-width: 1;
  stroke-dasharray: 4 6;
  opacity: 0.7;
}

.route-line {
  stroke: var(--primary);
  stroke-width: 1.5;
  stroke-dasharray: 5 5;
  opacity: 0.45;
}

.map-pin {
  cursor: pointer;

  .pin-halo {
    fill: var(--primary);
    opacity: 0.14;
    transition: opacity 0.18s $ease-out;
  }

  .pin-dot {
    fill: var(--primary);
    stroke: var(--bg-card);
    stroke-width: 2;
  }

  .pin-label {
    fill: var(--text-primary);
    font-size: 13.5px;
    font-weight: 600;
    paint-order: stroke;
    stroke: var(--bg-card);
    stroke-width: 3px;
    stroke-linejoin: round;
  }

  &:hover .pin-halo,
  &.active .pin-halo {
    opacity: 0.32;
  }
}

.places-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: $space-4;
}

.place-card {
  padding: 0;
  overflow: hidden;
  text-align: left;
  cursor: pointer;
  transition: transform 0.2s $ease-out, border-color 0.2s $ease-out;

  &:hover {
    transform: translateY(-3px);
    border-color: var(--primary);

    .place-cover img {
      transform: scale(1.04);
    }
  }
}

.place-cover {
  position: relative;
  aspect-ratio: 16 / 10;
  background: var(--bg-light);
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.3s $ease-out;
  }
}

.place-cover-placeholder {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: var(--text-muted);
}

.place-count {
  position: absolute;
  right: 10px;
  bottom: 10px;
  padding: 2px 10px;
  border-radius: $radius-full;
  background: rgba(24, 18, 15, 0.62);
  color: #fff;
  font-size: $text-xs;
  font-weight: 500;
}

.place-body {
  padding: $space-3 $space-4 $space-4;
}

.place-title-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.place-name {
  font-size: $text-lg;
  font-weight: 600;
  color: var(--text-primary);
}

.place-country {
  font-size: $text-xs;
  color: var(--text-muted);
}

.place-span {
  margin-top: 4px;
  font-size: $text-xs;
  color: var(--text-muted);
}

.empty-wrap {
  padding: $space-8 $space-5;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $space-3;
}

.empty-title {
  font-size: $text-xl;
  font-weight: 600;
}

.empty-desc {
  font-size: $text-sm;
  color: var(--text-muted);
  max-width: 380px;
  line-height: 1.65;
}
</style>
