<template>
  <div ref="wrapRef" class="china-map-3d">
    <div ref="canvasHostRef" class="canvas-host" />

    <!-- WebGL 降级提示 -->
    <div v-if="webglFailed" class="webgl-fallback">
      <AppIcon name="pin" :size="28" />
      <p class="serif">当前浏览器暂不支持 3D 渲染</p>
      <p class="fallback-sub">可以直接点击下方城市卡片查看各地旅行照片与视频</p>
    </div>

    <!-- 连接「地表真实锚点」与「浮标底部」的纤细鎏金牵引线（实景照常显；纯标点模式在邻近错位时显现） -->
    <svg v-if="!webglFailed" class="leader-svg" aria-hidden="true">
      <g
        v-for="pin in projectedPins"
        v-show="photoPinsMode || pin.nudged"
        :key="`line-${pin.place.key}`"
        :class="{
          active: activeKey === pin.place.key,
          dimmed: tourActive && tourCurrentPlace?.key !== pin.place.key,
        }"
        :style="{ opacity: pin.visible ? (tourActive && tourCurrentPlace?.key !== pin.place.key ? 0.25 : 1) : 0 }"
      >
        <line
          :x1="pin.ax"
          :y1="pin.ay"
          :x2="pin.x"
          :y2="pin.y"
          class="leader-line"
        />
        <circle :cx="pin.ax" :cy="pin.ay" r="5.5" class="leader-halo" />
        <circle :cx="pin.ax" :cy="pin.ay" r="2.6" class="leader-dot" />
      </g>
    </svg>

    <!-- 3D 投影到屏幕的城市标点层（支持「实景拍立得」与「高德风贴地鎏金标」一键切换） -->
    <div v-if="!webglFailed" class="pins-layer">
      <button
        v-for="pin in projectedPins"
        :key="pin.place.key"
        type="button"
        class="map-pin-anchor"
        :class="[
          photoPinsMode ? 'mode-polaroid' : 'mode-gold',
          {
            active: activeKey === pin.place.key,
            dimmed: tourActive && tourCurrentPlace?.key !== pin.place.key,
          },
        ]"
        :style="{
          transform: `translate(${pin.x}px, ${pin.y}px) translate(-50%, -100%)`,
          opacity: pin.visible ? (tourActive && tourCurrentPlace?.key !== pin.place.key ? 0.42 : 1) : 0,
          pointerEvents: pin.visible ? 'auto' : 'none',
          zIndex: activeKey === pin.place.key || tourCurrentPlace?.key === pin.place.key ? 35 : 12,
        }"
        @mouseenter="onHoverCity(pin.place)"
        @mouseleave="onLeaveCity"
        @focus="onHoverCity(pin.place)"
        @click="handleCityClick(pin.place)"
      >
        <!-- 模式 A：实景拍立得照片浮标（由 SVG 牵引线牢牢锚在地表点位上） -->
        <template v-if="photoPinsMode">
          <div class="polaroid-frame">
            <div class="polaroid-photo">
              <img
                v-if="pin.place.coverPath"
                :src="mediaStore.getMediaUrl(pin.place.coverPath)"
                :alt="pin.place.label"
              />
              <span v-else class="polaroid-empty"><AppIcon name="pin" :size="14" /></span>
              <span v-if="pin.place.videoCount" class="polaroid-vid-dot" title="含视频">
                <AppIcon name="film" :size="9" />
              </span>
            </div>
            <div class="polaroid-foot">
              <span class="polaroid-city">{{ pin.place.label }}</span>
              <span class="polaroid-num">{{ pin.place.count }}</span>
            </div>
          </div>
        </template>

        <!-- 模式 B：高德风贴地指针胶囊（底部尖角正指地表发光星点） -->
        <template v-else>
          <span class="gold-pill" :class="{ 'is-nudged': pin.nudged }">
            <span class="gold-dot" />
            <span class="gold-city">{{ pin.place.label }}</span>
            <span class="gold-num">{{ pin.place.count }}</span>
          </span>
        </template>
      </button>
    </div>

    <!-- 悬停城市大片预览浮卡（非回放模式下显示） -->
    <transition name="card-pop">
      <div
        v-if="hoveredPlace && !tourActive && !webglFailed"
        class="hover-card"
        :style="hoverCardStyle"
        @mouseenter="keepHover = true"
        @mouseleave="clearHoverCard"
        @click="handleCityClick(hoveredPlace)"
      >
        <div class="hover-thumb">
          <img
            v-if="hoveredPlace.coverPath"
            :src="mediaStore.getMediaUrl(hoveredPlace.coverPath)"
            :alt="hoveredPlace.label"
          />
          <div v-else class="hover-thumb-empty">
            <AppIcon name="pin" :size="20" />
          </div>
          <span v-if="hoveredPlace.province" class="hover-province">{{ hoveredPlace.province }}</span>
        </div>
        <div class="hover-body">
          <div class="hover-title-row">
            <strong class="serif">{{ hoveredPlace.label }}</strong>
            <span class="hover-go">进入回忆 →</span>
          </div>
          <p class="hover-stats">
            <span v-if="hoveredPlace.photoCount">{{ hoveredPlace.photoCount }} 张照片</span>
            <span v-if="hoveredPlace.photoCount && hoveredPlace.videoCount"> · </span>
            <span v-if="hoveredPlace.videoCount">{{ hoveredPlace.videoCount }} 段视频</span>
            <span v-if="!hoveredPlace.photoCount && !hoveredPlace.videoCount">{{ hoveredPlace.count }} 条回忆</span>
          </p>
          <p v-if="hoveredSpan" class="hover-span">{{ hoveredSpan }}</p>
          <div v-if="hoveredPlace.districts?.length" class="hover-districts">
            <span
              v-for="d in hoveredPlace.districts.slice(0, 4)"
              :key="d.name"
              class="hover-district-chip"
            >
              {{ d.name }} · {{ d.count }}
            </span>
            <span v-if="hoveredPlace.districts.length > 4" class="hover-district-more">
              +{{ hoveredPlace.districts.length - 4 }} 处
            </span>
          </div>
        </div>
      </div>
    </transition>

    <!-- 右上角黑金操控条 -->
    <div v-if="!webglFailed" class="map-toolbar">
      <button
        v-if="chronoPlaces.length >= 2"
        type="button"
        class="tool-btn tour-cta"
        :class="{ playing: tourActive }"
        :title="tourActive ? '停止自动飞行回放' : '按时间顺序在 3D 地图上自动飞越去过的每一座城'"
        @click="toggleTour"
      >
        <AppIcon :name="tourActive ? 'pause' : 'play'" :size="13" />
        <span>{{ tourActive ? '停止回放' : '重走旅途' }}</span>
      </button>

      <button
        type="button"
        class="tool-btn"
        :class="{ active: photoPinsMode }"
        title="切换实景拍立得照片 / 鎏金城市标点"
        @click="photoPinsMode = !photoPinsMode"
      >
        <AppIcon name="image" :size="13" />
        <span>实景照</span>
      </button>

      <button
        type="button"
        class="tool-btn"
        :class="{ active: showArcs }"
        title="显示或隐藏流星航线"
        @click="toggleArcs"
      >
        <AppIcon name="sparkle" :size="13" />
        <span>流星航线</span>
      </button>

      <button
        type="button"
        class="tool-btn"
        :class="{ active: autoRotate }"
        title="开启或暂停地图缓慢旋转"
        @click="toggleAutoRotate"
      >
        <AppIcon name="shuffle" :size="13" />
        <span>微旋</span>
      </button>

      <button type="button" class="tool-btn" title="恢复默认 3D 视角" @click="resetCamera">
        <AppIcon name="maximize" :size="13" />
        <span>重置</span>
      </button>
    </div>

    <!-- 左下角黑金毛玻璃足迹数据卡（方案 3 招牌元素） -->
    <div v-if="!webglFailed && validPlaces.length" class="stats-hud" :class="{ 'hud-compact': tourActive }">
      <div class="stats-ring-row">
        <div class="ring-wrap" aria-hidden="true">
          <svg viewBox="0 0 44 44" class="ring-svg">
            <circle cx="22" cy="22" r="18" class="ring-bg" />
            <circle
              cx="22"
              cy="22"
              r="18"
              class="ring-val"
              :stroke-dasharray="RING_CIRC"
              :stroke-dashoffset="ringDashOffset"
            />
          </svg>
          <span class="ring-pct">{{ provincePercent }}%</span>
        </div>
        <div class="ring-copy">
          <p class="hud-eyebrow">CHINA FOOTPRINT</p>
          <p class="hud-main serif">
            <strong>{{ visitedProvinceCount }}</strong> / 34 省级行政区
          </p>
        </div>
      </div>

      <div class="stats-metrics">
        <div class="metric-item">
          <span class="metric-label">点亮城市</span>
          <strong class="metric-val serif">{{ validPlaces.length }} 座</strong>
        </div>
        <div class="metric-item">
          <span class="metric-label">估算行程</span>
          <strong class="metric-val serif">{{ formattedDistance }}</strong>
        </div>
        <div class="metric-item">
          <span class="metric-label">图文视频</span>
          <strong class="metric-val serif">{{ totalMediaCount }} 份</strong>
        </div>
      </div>
    </div>

    <!-- 「重走旅途」底部电影字幕式飞行进度卡片 -->
    <transition name="tour-slide">
      <div v-if="tourActive && tourCurrentPlace" class="tour-bar">
        <div class="tour-cover" @click="handleCityClick(tourCurrentPlace)">
          <img
            v-if="tourCurrentPlace.coverPath"
            :src="mediaStore.getMediaUrl(tourCurrentPlace.coverPath)"
            :alt="tourCurrentPlace.label"
          />
          <span v-else class="tour-cover-empty"><AppIcon name="pin" :size="18" /></span>
        </div>

        <div class="tour-info">
          <div class="tour-meta-row">
            <span class="tour-step">第 {{ tourIndex + 1 }} / {{ chronoPlaces.length }} 站</span>
            <span v-if="tourCurrentPlace.province" class="tour-prov">{{ tourCurrentPlace.province }}</span>
            <span class="tour-date">{{ formatPlaceSpan(tourCurrentPlace) }}</span>
          </div>
          <div class="tour-title-row">
            <h3 class="serif">{{ tourCurrentPlace.label }}</h3>
            <span class="tour-count">
              {{ tourCurrentPlace.photoCount || 0 }} 张照片 · {{ tourCurrentPlace.videoCount || 0 }} 段视频
            </span>
          </div>
        </div>

        <div class="tour-controls">
          <button type="button" class="tour-icon-btn" title="上一站" @click="stepTour(-1)">
            <AppIcon name="chevronLeft" :size="16" />
          </button>
          <button type="button" class="tour-icon-btn" title="下一站" @click="stepTour(1)">
            <AppIcon name="chevronRight" :size="16" />
          </button>
          <button type="button" class="tour-enter-btn" @click="handleCityClick(tourCurrentPlace)">
            查看图文视频 →
          </button>
          <button type="button" class="tour-icon-btn" title="结束回放" @click="stopTour">
            <AppIcon name="close" :size="15" />
          </button>
        </div>
      </div>
    </transition>

    <!-- 右下角操作提示与年份跨度 -->
    <div v-if="!webglFailed && !tourActive" class="map-footnote">
      <span v-if="yearRangeLabel" class="year-badge">{{ yearRangeLabel }}</span>
      <span>拖拽旋转 · 滚轮缩放 · 点击城市看回忆</span>
    </div>

    <!-- 手机端默认底部控制台：替代顶部两排按钮和桌面数据卡 -->
    <transition name="mobile-dock-slide">
      <div
        v-if="isMobile && !webglFailed && !tourActive && !mobileSelected && validPlaces.length"
        class="mobile-map-dock"
      >
        <div class="mobile-sheet-handle" />
        <div class="dock-stats">
          <div class="dock-ring">{{ provincePercent }}%</div>
          <div class="dock-copy">
            <strong>中国足迹 · {{ validPlaces.length }} 城</strong>
            <span>{{ formattedDistance }} · {{ totalMediaCount }} 份回忆</span>
          </div>
          <span v-if="yearRangeLabel" class="dock-year">{{ yearRangeLabel }}</span>
        </div>

        <button
          v-if="chronoPlaces.length >= 2"
          type="button"
          class="dock-primary"
          @click="toggleTour"
        >
          <AppIcon name="play" :size="14" />
          重走旅途
        </button>

        <div class="dock-actions">
          <button
            type="button"
            :class="{ active: photoPinsMode }"
            @click="photoPinsMode = !photoPinsMode"
          >
            <AppIcon name="image" :size="13" />
            {{ photoPinsMode ? '标点模式' : '实景照' }}
          </button>
          <button type="button" :class="{ active: showArcs }" @click="toggleArcs">
            <AppIcon name="sparkle" :size="13" />
            航线
          </button>
          <button type="button" :class="{ active: autoRotate }" @click="toggleAutoRotate">
            <AppIcon name="shuffle" :size="13" />
            微旋
          </button>
          <button type="button" @click="resetCamera">
            <AppIcon name="maximize" :size="13" />
            重置
          </button>
        </div>
      </div>
    </transition>

    <!-- 手机端选中城市底部卡：先预览，再进入完整城市页 -->
    <transition name="mobile-sheet-slide">
      <div
        v-if="isMobile && !webglFailed && !tourActive && mobileSelected"
        class="mobile-city-sheet"
      >
        <div class="mobile-sheet-handle" />
        <button
          type="button"
          class="sheet-close"
          aria-label="关闭城市信息"
          @click="closeMobileCitySheet"
        >
          <AppIcon name="close" :size="15" />
        </button>

        <div class="sheet-head">
          <div class="sheet-cover">
            <img
              v-if="mobileSelected.coverPath"
              :src="mediaStore.getMediaUrl(mobileSelected.coverPath)"
              :alt="mobileSelected.label"
            />
            <AppIcon v-else name="pin" :size="20" />
          </div>
          <div class="sheet-title-copy">
            <p v-if="mobileSelected.province" class="sheet-province">{{ mobileSelected.province }}</p>
            <h3 class="serif">{{ mobileSelected.label }}</h3>
            <p class="sheet-count">
              <span v-if="mobileSelected.photoCount">{{ mobileSelected.photoCount }} 张照片</span>
              <span v-if="mobileSelected.photoCount && mobileSelected.videoCount"> · </span>
              <span v-if="mobileSelected.videoCount">{{ mobileSelected.videoCount }} 段视频</span>
              <span v-if="!mobileSelected.photoCount && !mobileSelected.videoCount">
                {{ mobileSelected.count }} 份回忆
              </span>
            </p>
          </div>
        </div>

        <p v-if="formatPlaceSpan(mobileSelected)" class="sheet-date">
          {{ formatPlaceSpan(mobileSelected) }}
        </p>

        <div v-if="mobileSelected.districts?.length" class="sheet-districts">
          <span
            v-for="d in mobileSelected.districts.slice(0, 4)"
            :key="d.name"
            class="sheet-district"
          >
            {{ d.name }} {{ d.count }}
          </span>
        </div>

        <div class="sheet-actions">
          <button type="button" class="sheet-primary" @click="enterMobileCity">
            查看全部回忆
          </button>
          <button type="button" class="sheet-secondary" @click="openMobileGallery(mobileSelected)">
            画廊管理
          </button>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import chinaGeo from '@/assets/geo/china.json'
import { useMediaStore } from '@/stores/media'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  places: {
    type: Array,
    default: () => [],
  },
  highlightKey: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['select', 'hover'])

const router = useRouter()
const mediaStore = useMediaStore()
const isMobile = ref(
  typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches,
)
const mobileSelected = ref(null)
const wrapRef = ref(null)
const canvasHostRef = ref(null)

const webglFailed = ref(false)
const photoPinsMode = ref(!isMobile.value)
const showArcs = ref(true)
const autoRotate = ref(false)
const hoveredPlace = ref(null)
const keepHover = ref(false)
const projectedPins = ref([])

// 「重走旅途」自动飞行回放状态
const tourActive = ref(false)
const tourIndex = ref(0)
let tourTimer = null

const validPlaces = computed(() =>
  (props.places || []).filter((p) => typeof p.lat === 'number' && typeof p.lon === 'number'),
)

const chronoPlaces = computed(() =>
  [...validPlaces.value].sort(
    (a, b) => new Date(a.earliestAt || 0).getTime() - new Date(b.earliestAt || 0).getTime(),
  ),
)

const tourCurrentPlace = computed(() =>
  tourActive.value ? chronoPlaces.value[tourIndex.value] || null : null,
)

const activeKey = computed(
  () => tourCurrentPlace.value?.key
    || mobileSelected.value?.key
    || hoveredPlace.value?.key
    || props.highlightKey
    || '',
)

// 足迹统计指标
const RING_CIRC = 2 * Math.PI * 18

const visitedProvinceCount = computed(() => {
  const set = new Set()
  for (const p of validPlaces.value) {
    if (p.province) set.add(normalizeProvince(p.province))
    else if (p.city) set.add(normalizeProvince(p.city))
  }
  return set.size
})

const provincePercent = computed(() => Math.min(100, Math.round((visitedProvinceCount.value / 34) * 100)))
const ringDashOffset = computed(() => RING_CIRC * (1 - provincePercent.value / 100))

const totalMediaCount = computed(() =>
  validPlaces.value.reduce((sum, p) => sum + (p.count || 0), 0),
)

// 按经纬度估算相邻旅行城市之间的直线总里程（单位：公里）
function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

const estimatedKm = computed(() => {
  const list = chronoPlaces.value
  if (list.length < 2) return 0
  let total = 0
  for (let i = 0; i < list.length - 1; i++) {
    total += haversineKm(list[i].lat, list[i].lon, list[i + 1].lat, list[i + 1].lon)
  }
  return Math.round(total)
})

const formattedDistance = computed(() => {
  const km = estimatedKm.value
  if (!km) return '启程中'
  if (km >= 10000) return `${(km / 10000).toFixed(1)} 万 km`
  return `${km.toLocaleString()} km`
})

const yearRangeLabel = computed(() => {
  const years = validPlaces.value
    .flatMap((p) => [p.earliestAt, p.latestAt])
    .filter(Boolean)
    .map((d) => new Date(d).getFullYear())
    .filter((y) => Number.isFinite(y) && y > 1900)
  if (!years.length) return ''
  const minY = Math.min(...years)
  const maxY = Math.max(...years)
  return minY === maxY ? `${minY} 年` : `${minY} — ${maxY}`
})

// ===== 地理投影与 3D 尺寸常量 =====
const CENTER_LON = 104.2
const CENTER_LAT = 35.6
const SCALE_X = 0.258
const SCALE_Y = SCALE_X / Math.cos((CENTER_LAT * Math.PI) / 180)
const BASE_DEPTH = 0.54
const VISITED_LIFT = 0.26
const BASE_SURFACE_Y = BASE_DEPTH + 0.05

function projectLonLat(lon, lat) {
  const x = (lon - CENTER_LON) * SCALE_X
  const z = -(lat - CENTER_LAT) * SCALE_Y
  return { x, z }
}

function normalizeProvince(name) {
  return String(name || '')
    .trim()
    .replace(/(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区)$/u, '')
}

// 黑曜石鎏金配色体系（与家庭回忆录红陶土暖色一脉相承）
const PALETTE = {
  provinceTop: 0x221e1a,
  provinceSide: 0x14110e,
  visitedTop: 0x9b5431,
  visitedEmissive: 0x3b1808,
  visitedSide: 0xb9763f,
  hoverTop: 0xc97442,
  hoverEmissive: 0x5c260d,
  borderBase: 0x56483b,
  borderGlow: 0xf4c77c,
  dashGold: 0xc4955e,
  beaconBeam: 0xf0ad5e,
  diamondColor: 0xffe4b3,
  diamondEmissive: 0xe68b3e,
  ringGold: 0xf5be6b,
  arcGold: 0xe6a55a,
  cometHead: 0xfff5db,
  compassRing: 0x6e563d,
}

// 生成离线等高线 + 细微石纹画布贴图，让地图表面有高端浮雕暗纹
function createTopographyTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 256, 256)

  // 细微石质噪点
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * 256
    const y = Math.random() * 256
    const v = 236 + Math.floor(Math.random() * 18)
    ctx.fillStyle = `rgb(${v},${v},${v})`
    ctx.fillRect(x, y, 2, 2)
  }

  // 柔和等高线暗纹
  ctx.strokeStyle = 'rgba(180, 150, 120, 0.22)'
  ctx.lineWidth = 1
  for (let r = 24; r < 240; r += 26) {
    ctx.beginPath()
    ctx.ellipse(128, 128, r, r * 0.62, 0.35, 0, Math.PI * 2)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(0.18, 0.18)
  return tex
}

// 生成柔和径向光斑贴图（给地面光晕和星尘用）
function createGlowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
  grad.addColorStop(0, 'rgba(255, 232, 185, 0.95)')
  grad.addColorStop(0.35, 'rgba(240, 165, 84, 0.5)')
  grad.addColorStop(0.7, 'rgba(201, 111, 74, 0.15)')
  grad.addColorStop(1, 'rgba(201, 111, 74, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

// Three.js 运行时引用
let renderer = null
let scene = null
let camera = null
let controls = null
let rafId = 0
let resizeObserver = null
let startTime = 0
let topoTex = null
let glowTex = null

let mapGroup = null
let compassGroup = null
let starField = null
let provinceRecords = [] // { name, normName, group, mesh, topMat, sideMat, glowBorder, targetLift, curLift }
let markersGroup = null
let arcsGroup = null
let beaconRecords = [] // { place, worldTip, diamond, ringA, ringB, phase }
let cometRecords = [] // { curve, head, trails, speed, offset }

// 丝滑 3D 镜头飞越动画状态
let camTween = null // { startPos, endPos, startTarget, endTarget, startTime, duration, onComplete }
const DEFAULT_CAM_POS = new THREE.Vector3(0.4, 12.6, 13.0)
const DEFAULT_CAM_TARGET = new THREE.Vector3(0.2, 0.25, 0.5)

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
let pointerDownPos = { x: 0, y: 0 }

function formatPlaceSpan(p) {
  if (!p?.latestAt) return ''
  const y1 = p.earliestAt ? new Date(p.earliestAt).getFullYear() : null
  const y2 = new Date(p.latestAt).getFullYear()
  if (y1 && y1 !== y2) return `${y1} – ${y2} 年造访`
  const d = new Date(p.latestAt)
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月造访`
}

const hoveredSpan = computed(() => formatPlaceSpan(hoveredPlace.value))

const hoverCardStyle = computed(() => {
  const pin = projectedPins.value.find((item) => item.place.key === hoveredPlace.value?.key)
  const w = wrapRef.value?.clientWidth || 900
  const h = wrapRef.value?.clientHeight || 560
  if (!pin) return { right: '20px', top: '68px' }
  const cardW = 248
  const cardH = 204
  let left = pin.x + 42
  if (left + cardW > w - 16) left = Math.max(16, pin.x - cardW - 42)
  const top = Math.min(Math.max(60, pin.y - cardH / 2), h - cardH - 52)
  return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` }
})

function visitedProvinceSet() {
  const set = new Set()
  for (const p of validPlaces.value) {
    if (p.province) set.add(normalizeProvince(p.province))
    if (p.city) set.add(normalizeProvince(p.city))
  }
  return set
}

function updateProvinceStates() {
  const visited = visitedProvinceSet()
  const activePlace = validPlaces.value.find((p) => p.key === activeKey.value)
  const activeProv = activePlace ? normalizeProvince(activePlace.province || activePlace.city) : ''

  for (const rec of provinceRecords) {
    const isActive = Boolean(activeProv && rec.normName === activeProv)
    const isVisited = visited.has(rec.normName)

    if (isActive) {
      rec.topMat.color.setHex(PALETTE.hoverTop)
      rec.topMat.emissive.setHex(PALETTE.hoverEmissive)
      rec.sideMat.color.setHex(PALETTE.visitedSide)
      rec.targetLift = VISITED_LIFT + 0.14
      if (rec.glowBorder) rec.glowBorder.visible = true
    } else if (isVisited) {
      rec.topMat.color.setHex(PALETTE.visitedTop)
      rec.topMat.emissive.setHex(PALETTE.visitedEmissive)
      rec.sideMat.color.setHex(PALETTE.visitedSide)
      rec.targetLift = VISITED_LIFT
      if (rec.glowBorder) rec.glowBorder.visible = true
    } else {
      rec.topMat.color.setHex(PALETTE.provinceTop)
      rec.topMat.emissive.setHex(0x000000)
      rec.sideMat.color.setHex(PALETTE.provinceSide)
      rec.targetLift = 0
      if (rec.glowBorder) rec.glowBorder.visible = false
    }
  }
}

function buildAtmosphereAndCompass() {
  // 1) 柔和金色星尘背景
  const starCount = 220
  const starPos = new Float32Array(starCount * 3)
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 44
    starPos[i * 3 + 1] = -1.5 + Math.random() * 14
    starPos[i * 3 + 2] = (Math.random() - 0.5) * 36
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  const starMat = new THREE.PointsMaterial({
    color: 0xf5d49e,
    map: glowTex,
    size: 0.24,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  starField = new THREE.Points(starGeo, starMat)
  scene.add(starField)

  // 2) 底部旋转鎏金罗盘刻度圈
  compassGroup = new THREE.Group()
  compassGroup.position.set(0.2, -0.04, 0.6)

  for (const [inner, outer, op] of [
    [9.4, 9.48, 0.32],
    [11.2, 11.26, 0.22],
    [7.2, 7.24, 0.16],
  ]) {
    const rGeo = new THREE.RingGeometry(inner, outer, 96)
    rGeo.rotateX(-Math.PI / 2)
    const rMat = new THREE.MeshBasicMaterial({
      color: PALETTE.compassRing,
      transparent: true,
      opacity: op,
      side: THREE.DoubleSide,
    })
    compassGroup.add(new THREE.Mesh(rGeo, rMat))
  }

  // 罗盘径向刻度线
  const tickPts = []
  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * Math.PI * 2
    const major = i % 6 === 0
    const r1 = major ? 9.1 : 9.28
    const r2 = 9.46
    tickPts.push(Math.cos(ang) * r1, 0, Math.sin(ang) * r1, Math.cos(ang) * r2, 0, Math.sin(ang) * r2)
  }
  const tickGeo = new THREE.BufferGeometry()
  tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3))
  const tickMat = new THREE.LineBasicMaterial({
    color: 0x9b7952,
    transparent: true,
    opacity: 0.42,
  })
  compassGroup.add(new THREE.LineSegments(tickGeo, tickMat))

  scene.add(compassGroup)
}

function buildChinaGeometry() {
  mapGroup = new THREE.Group()
  provinceRecords = []

  const dashPositions = []

  for (const feature of chinaGeo.features || []) {
    const name = feature.properties?.name || ''
    const isDash = Boolean(feature.properties?.isDash)
    const geom = feature.geometry
    const polygons =
      geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []

    if (isDash) {
      for (const poly of polygons) {
        for (const ring of poly) {
          for (let i = 0; i < ring.length - 1; i++) {
            const a = projectLonLat(ring[i][0], ring[i][1])
            const b = projectLonLat(ring[i + 1][0], ring[i + 1][1])
            dashPositions.push(a.x, 0.14, a.z, b.x, 0.14, b.z)
          }
        }
      }
      continue
    }

    const shapes = []
    const provBorderPts = []

    for (const poly of polygons) {
      if (!poly.length || poly[0].length < 3) continue
      const outer = poly[0]
      const shape = new THREE.Shape()
      outer.forEach((pt, idx) => {
        const { x, z } = projectLonLat(pt[0], pt[1])
        const sy = -z
        if (idx === 0) shape.moveTo(x, sy)
        else shape.lineTo(x, sy)
      })
      shape.closePath()

      for (let h = 1; h < poly.length; h++) {
        const holePts = poly[h]
        if (holePts.length < 3) continue
        const hole = new THREE.Path()
        holePts.forEach((pt, idx) => {
          const { x, z } = projectLonLat(pt[0], pt[1])
          const sy = -z
          if (idx === 0) hole.moveTo(x, sy)
          else hole.lineTo(x, sy)
        })
        hole.closePath()
        shape.holes.push(hole)
      }
      shapes.push(shape)

      for (let i = 0; i < outer.length - 1; i++) {
        const a = projectLonLat(outer[i][0], outer[i][1])
        const b = projectLonLat(outer[i + 1][0], outer[i + 1][1])
        provBorderPts.push(a.x, BASE_SURFACE_Y + 0.012, a.z, b.x, BASE_SURFACE_Y + 0.012, b.z)
      }
    }

    if (!shapes.length) continue

    const provGroup = new THREE.Group()

    const extrudeGeo = new THREE.ExtrudeGeometry(shapes, {
      depth: BASE_DEPTH,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 1,
    })
    extrudeGeo.rotateX(-Math.PI / 2)

    const topMat = new THREE.MeshStandardMaterial({
      color: PALETTE.provinceTop,
      map: topoTex,
      roughness: 0.62,
      metalness: 0.24,
      emissive: 0x000000,
    })
    const sideMat = new THREE.MeshStandardMaterial({
      color: PALETTE.provinceSide,
      roughness: 0.55,
      metalness: 0.35,
    })

    const mesh = new THREE.Mesh(extrudeGeo, [topMat, sideMat])
    provGroup.add(mesh)

    // 常规古铜省界
    let glowBorder = null
    if (provBorderPts.length) {
      const bGeo = new THREE.BufferGeometry()
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(provBorderPts, 3))
      const baseBorder = new THREE.LineSegments(
        bGeo,
        new THREE.LineBasicMaterial({
          color: PALETTE.borderBase,
          transparent: true,
          opacity: 0.82,
        }),
      )
      provGroup.add(baseBorder)

      // 点亮省份的细金发光描边（微抬 0.01 叠加在表面）
      glowBorder = new THREE.LineSegments(
        bGeo.clone(),
        new THREE.LineBasicMaterial({
          color: PALETTE.borderGlow,
          transparent: true,
          opacity: 0.96,
        }),
      )
      glowBorder.position.y = 0.015
      glowBorder.visible = false
      provGroup.add(glowBorder)
    }

    mapGroup.add(provGroup)
    provinceRecords.push({
      name,
      normName: normalizeProvince(name),
      group: provGroup,
      mesh,
      topMat,
      sideMat,
      glowBorder,
      targetLift: 0,
      curLift: 0,
    })
  }

  // 南海诸岛金色虚线
  if (dashPositions.length) {
    const dGeo = new THREE.BufferGeometry()
    dGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashPositions, 3))
    const dashLines = new THREE.LineSegments(
      dGeo,
      new THREE.LineBasicMaterial({
        color: PALETTE.dashGold,
        transparent: true,
        opacity: 0.82,
      }),
    )
    mapGroup.add(dashLines)
  }

  scene.add(mapGroup)
}

function disposeGroup(group) {
  if (!group) return
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose()
    if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose())
    else if (obj.material) obj.material.dispose()
  })
  scene.remove(group)
}

function rebuildMarkersAndArcs() {
  if (!scene) return
  disposeGroup(markersGroup)
  disposeGroup(arcsGroup)
  markersGroup = new THREE.Group()
  arcsGroup = new THREE.Group()
  beaconRecords = []
  cometRecords = []

  const list = validPlaces.value
  const surfaceY = BASE_SURFACE_Y + VISITED_LIFT

  list.forEach((place, idx) => {
    const { x, z } = projectLonLat(place.lon, place.lat)

    // 1) 克制的贴地暖金光晕（像夜航俯瞰城市灯光，不泛滥）
    const haloGeo = new THREE.PlaneGeometry(0.68, 0.68)
    haloGeo.rotateX(-Math.PI / 2)
    const haloMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const halo = new THREE.Mesh(haloGeo, haloMat)
    halo.position.set(x, surfaceY + 0.015, z)
    markersGroup.add(halo)

    // 2) 单圈柔和扩散的细金呼吸环（贴地稳重，取代双层大波纹）
    const rGeo = new THREE.RingGeometry(0.13, 0.165, 32)
    rGeo.rotateX(-Math.PI / 2)
    const rMat = new THREE.MeshBasicMaterial({
      color: PALETTE.ringGold,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const ring = new THREE.Mesh(rGeo, rMat)
    ring.position.set(x, surfaceY + 0.022, z)
    markersGroup.add(ring)

    // 3) 紧贴地图表面的金属底座环（像真正铆在立体沙盘里的坐标钉）
    const bezelGeo = new THREE.CylinderGeometry(0.15, 0.18, 0.036, 24)
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x3b2618,
      metalness: 0.72,
      roughness: 0.35,
    })
    const bezel = new THREE.Mesh(bezelGeo, bezelMat)
    bezel.position.set(x, surfaceY + 0.02, z)
    bezel.userData = { place }
    markersGroup.add(bezel)

    // 4) 底座中央的贴地暖金亮星圆顶（高德点亮城市同款克制亮点）
    const coreGeo = new THREE.SphereGeometry(0.095, 18, 12)
    coreGeo.scale(1, 0.52, 1)
    const coreMat = new THREE.MeshStandardMaterial({
      color: PALETTE.diamondColor,
      emissive: PALETTE.diamondEmissive,
      emissiveIntensity: 1.05,
      roughness: 0.2,
      metalness: 0.35,
    })
    const core = new THREE.Mesh(coreGeo, coreMat)
    core.position.set(x, surfaceY + 0.042, z)
    core.userData = { place }
    markersGroup.add(core)

    // 隐藏放大点击热区，方便直接在 3D 地图上点中城市点
    const hitGeo = new THREE.SphereGeometry(0.32, 8, 8)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false })
    const hit = new THREE.Mesh(hitGeo, hitMat)
    hit.position.set(x, surfaceY + 0.06, z)
    hit.userData = { place }
    markersGroup.add(hit)

    beaconRecords.push({
      place,
      worldAnchor: new THREE.Vector3(x, surfaceY + 0.045, z),
      core,
      ring,
      phase: idx * 0.7,
    })
  })

  // 按时间串联的金色 3D 抛物线航线 + 动态流星光点
  const chrono = chronoPlaces.value
  for (let i = 0; i < chrono.length - 1; i++) {
    const a = projectLonLat(chrono[i].lon, chrono[i].lat)
    const b = projectLonLat(chrono[i + 1].lon, chrono[i + 1].lat)
    const p0 = new THREE.Vector3(a.x, surfaceY + 0.08, a.z)
    const p2 = new THREE.Vector3(b.x, surfaceY + 0.08, b.z)
    const dist = p0.distanceTo(p2)
    const mid = new THREE.Vector3(
      (a.x + b.x) / 2,
      surfaceY + Math.min(3.1, Math.max(0.95, dist * 0.34)),
      (a.z + b.z) / 2,
    )
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2)

    // 主航线细金丝带
    const tubeGeo = new THREE.TubeGeometry(curve, 44, 0.02, 6, false)
    const tubeMat = new THREE.MeshBasicMaterial({
      color: PALETTE.arcGold,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    arcsGroup.add(new THREE.Mesh(tubeGeo, tubeMat))

    // 流星光头 + 4 颗渐变尾迹光珠
    const headGeo = new THREE.SphereGeometry(0.075, 12, 12)
    const headMat = new THREE.MeshBasicMaterial({
      color: PALETTE.cometHead,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const head = new THREE.Mesh(headGeo, headMat)
    arcsGroup.add(head)

    const trails = []
    for (let k = 1; k <= 4; k++) {
      const tGeo = new THREE.SphereGeometry(0.06 - k * 0.01, 8, 8)
      const tMat = new THREE.MeshBasicMaterial({
        color: PALETTE.ringGold,
        transparent: true,
        opacity: 0.72 - k * 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
      const bead = new THREE.Mesh(tGeo, tMat)
      arcsGroup.add(bead)
      trails.push(bead)
    }

    cometRecords.push({
      curve,
      head,
      trails,
      speed: 0.24 + (i % 3) * 0.04,
      offset: (i * 0.31) % 1,
    })
  }

  arcsGroup.visible = showArcs.value
  scene.add(markersGroup)
  scene.add(arcsGroup)
  updateProvinceStates()
}

// 丝滑 3D 镜头飞越（用于「重走旅途」和点击城市俯冲动画）
function flyCameraTo(endPos, endTarget, durationMs = 1100, onComplete = null) {
  if (!camera || !controls) {
    if (onComplete) onComplete()
    return
  }
  camTween = {
    startPos: camera.position.clone(),
    endPos: endPos.clone(),
    startTarget: controls.target.clone(),
    endTarget: endTarget.clone(),
    startTime: performance.now(),
    duration: durationMs,
    onComplete,
  }
}

function focusCityCamera(place, closeRatio = 1, durationMs = 1100, onComplete = null) {
  if (!place) return
  const { x, z } = projectLonLat(place.lon, place.lat)
  const target = new THREE.Vector3(x, BASE_SURFACE_Y + VISITED_LIFT + 0.2, z)
  const endPos = new THREE.Vector3(
    x + 1.6 * closeRatio,
    BASE_SURFACE_Y + 5.8 * closeRatio,
    z + 6.4 * closeRatio,
  )
  flyCameraTo(endPos, target, durationMs, onComplete)
}

function updateProjectedPins() {
  if (!camera || !canvasHostRef.value) return
  const w = canvasHostRef.value.clientWidth
  const h = canvasHostRef.value.clientHeight
  if (!w || !h) return

  const next = []
  const tmp = new THREE.Vector3()
  const baseLiftPx = photoPinsMode.value ? 26 : 11

  for (const rec of beaconRecords) {
    tmp.copy(rec.worldAnchor).project(camera)
    const visible = tmp.z >= -1 && tmp.z <= 1
    const ax = (tmp.x * 0.5 + 0.5) * w
    const ay = (-tmp.y * 0.5 + 0.5) * h
    next.push({
      place: rec.place,
      ax: Math.round(ax),
      ay: Math.round(ay),
      x: ax,
      y: ay - baseLiftPx,
      visible: visible && ax >= -60 && ax <= w + 60 && ay >= 12 && ay <= h + 24,
    })
  }

  // 对邻近城市（如上海/杭州）做轻度防遮挡错位，地表锚点 (ax, ay) 始终锁定城市真实位置
  if (next.length > 1) {
    const minDx = isMobile.value
      ? (photoPinsMode.value ? 64 : 22)
      : (photoPinsMode.value ? 76 : 82)
    const minDy = isMobile.value
      ? (photoPinsMode.value ? 64 : 22)
      : (photoPinsMode.value ? 74 : 32)
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < next.length; i++) {
        for (let j = i + 1; j < next.length; j++) {
          const a = next[i]
          const b = next[j]
          if (!a.visible || !b.visible) continue
          const dx = b.x - a.x
          const dy = b.y - a.y
          if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
            const pushX = (minDx - Math.abs(dx)) * 0.35 * (dx >= 0 ? 1 : -1)
            const pushY = (minDy - Math.abs(dy)) * 0.42 * (dy >= 0 ? 1 : -1)
            a.x -= pushX
            b.x += pushX
            a.y -= pushY
            b.y += pushY
          }
        }
      }
    }
  }

  if (isMobile.value) {
    const halfPinWidth = photoPinsMode.value ? 38 : 34
    const topSafe = 64
    const bottomSafe = mobileSelected.value ? 268 : 154
    for (const item of next) {
      item.x = Math.min(w - halfPinWidth - 6, Math.max(halfPinWidth + 6, item.x))
      item.y = Math.min(h - bottomSafe, Math.max(topSafe, item.y))
    }
  }

  for (const item of next) {
    item.x = Math.round(item.x)
    item.y = Math.round(item.y)
    item.nudged = Math.hypot(item.x - item.ax, item.y - (item.ay - baseLiftPx)) > 6
  }

  projectedPins.value = next
}

function animate() {
  rafId = requestAnimationFrame(animate)
  if (!renderer || !scene || !camera) return
  const t = (performance.now() - startTime) / 1000

  // 1) 省份浮起平滑插值
  for (const rec of provinceRecords) {
    if (Math.abs(rec.curLift - rec.targetLift) > 0.001) {
      rec.curLift += (rec.targetLift - rec.curLift) * 0.12
      rec.group.position.y = rec.curLift
    }
  }

  // 2) 贴地鎏金坐标星点轻柔呼吸 + 单圈细金涟漪
  for (const rec of beaconRecords) {
    const isSelected = activeKey.value === rec.place.key
    const targetScale = isSelected ? 1.35 : 1 + Math.sin(t * 2.0 + rec.phase) * 0.06
    rec.core.scale.set(targetScale, targetScale * 0.52, targetScale)

    const cycle = (t * 0.38 + rec.phase) % 1
    const s = 1 + cycle * (isSelected ? 2.4 : 1.75)
    rec.ring.scale.set(s, 1, s)
    rec.ring.material.opacity = (1 - cycle) * (isSelected ? 0.78 : 0.48)
  }

  // 3) 航线流星光点飞驰
  if (arcsGroup?.visible) {
    for (const c of cometRecords) {
      const u = (t * c.speed + c.offset) % 1
      c.curve.getPointAt(u, c.head.position)
      c.trails.forEach((bead, idx) => {
        const tu = Math.max(0, u - (idx + 1) * 0.022)
        c.curve.getPointAt(tu, bead.position)
        bead.visible = u > (idx + 1) * 0.022
      })
    }
  }

  // 4) 底部罗盘 & 星尘极轻缓旋转
  if (compassGroup) compassGroup.rotation.y = t * 0.03
  if (starField) starField.rotation.y = -t * 0.012

  // 5) 镜头飞越补间
  if (camTween) {
    const raw = Math.min(1, (performance.now() - camTween.startTime) / camTween.duration)
    // cubic ease-in-out
    const k = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2
    camera.position.lerpVectors(camTween.startPos, camTween.endPos, k)
    controls.target.lerpVectors(camTween.startTarget, camTween.endTarget, k)
    if (raw >= 1) {
      const done = camTween.onComplete
      camTween = null
      if (done) done()
    }
  }

  if (controls) {
    controls.autoRotate = autoRotate.value && !tourActive.value && !camTween
    controls.update()
  }

  renderer.render(scene, camera)
  updateProjectedPins()
}

// ===== 交互处理 =====
function handleCanvasPointerDown(e) {
  pointerDownPos = { x: e.clientX, y: e.clientY }
  // 手动拖拽时打断自动补间，确保操控顺手
  if (camTween) camTween = null
}

function handleCanvasPointerUp(e) {
  const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y)
  if (moved > 6 || !renderer || !camera || !markersGroup) return

  const rect = renderer.domElement.getBoundingClientRect()
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObjects(markersGroup.children, false)
  const hitPlace = hits.find((h) => h.object.userData?.place)?.object.userData.place
  if (hitPlace) {
    handleCityClick(hitPlace)
  }
}

function onHoverCity(place) {
  if (tourActive.value) return
  keepHover.value = false
  hoveredPlace.value = place
  emit('hover', place?.key || '')
  updateProvinceStates()
}

function onLeaveCity() {
  if (tourActive.value) return
  setTimeout(() => {
    if (!keepHover.value) {
      hoveredPlace.value = null
      emit('hover', '')
      updateProvinceStates()
    }
  }, 120)
}

function clearHoverCard() {
  keepHover.value = false
  hoveredPlace.value = null
  emit('hover', '')
  updateProvinceStates()
}

// 点击城市：桌面端俯冲后直接跳转；手机端先弹出底部卡片，保留地图空间上下文
function handleCityClick(place) {
  if (!place) return
  stopTour(false)
  hoveredPlace.value = null

  if (isMobile.value && !tourActive.value) {
    mobileSelected.value = place
    focusCityCamera(place, 0.82, 360)
    return
  }

  focusCityCamera(place, 0.72, 360, () => {
    emit('select', place)
  })
}

function closeMobileCitySheet() {
  mobileSelected.value = null
}

function enterMobileCity() {
  const place = mobileSelected.value
  if (!place) return
  mobileSelected.value = null
  emit('select', place)
}

function openMobileGallery(place) {
  if (!place?.label) return
  mobileSelected.value = null
  router.push({ path: '/gallery', query: { place: place.label } })
}

// ===== 「重走旅途」自动飞行回放 =====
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
  emit('hover', place.key)
  focusCityCamera(place, 1.0, 1250, () => {
    if (tourActive.value) scheduleTourNext()
  })
}

function startTour() {
  if (chronoPlaces.value.length < 2) return
  hoveredPlace.value = null
  mobileSelected.value = null
  autoRotate.value = false
  tourActive.value = true
  tourIndex.value = 0
  flyToTourStop()
}

function stopTour(resetView = true) {
  clearTimeout(tourTimer)
  tourTimer = null
  const wasActive = tourActive.value
  tourActive.value = false
  emit('hover', '')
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

function toggleArcs() {
  showArcs.value = !showArcs.value
  if (arcsGroup) arcsGroup.visible = showArcs.value
}

function toggleAutoRotate() {
  if (tourActive.value) stopTour(false)
  autoRotate.value = !autoRotate.value
}

function resetCamera() {
  flyCameraTo(DEFAULT_CAM_POS, DEFAULT_CAM_TARGET, 850)
}

function initThree() {
  const host = canvasHostRef.value
  if (!host) return

  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
  } catch {
    webglFailed.value = true
    return
  }

  const w = host.clientWidth || 960
  const h = host.clientHeight || 560
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(w, h)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.18
  host.innerHTML = ''
  host.appendChild(renderer.domElement)

  scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x130f0c, 0.016)

  camera = new THREE.PerspectiveCamera(39, w / h, 0.1, 140)
  camera.position.copy(DEFAULT_CAM_POS)

  controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.065
  controls.enablePan = true
  controls.minDistance = 5.5
  controls.maxDistance = 26
  controls.minPolarAngle = 0.25
  controls.maxPolarAngle = Math.PI / 2.2
  controls.autoRotateSpeed = 0.55
  controls.target.copy(DEFAULT_CAM_TARGET)
  controls.update()

  // 黑金影院级三点打光
  scene.add(new THREE.AmbientLight(0xffe9d0, 0.85))

  const keyLight = new THREE.DirectionalLight(0xffcf99, 1.85)
  keyLight.position.set(10, 18, 12)
  scene.add(keyLight)

  const rimLight = new THREE.DirectionalLight(0xe08d58, 0.9)
  rimLight.position.set(-14, 9, -10)
  scene.add(rimLight)

  const centerSpot = new THREE.PointLight(0xffb86b, 2.2, 26)
  centerSpot.position.set(0.5, 6.5, 1.5)
  scene.add(centerSpot)

  topoTex = createTopographyTexture()
  glowTex = createGlowTexture()
  startTime = performance.now()

  buildAtmosphereAndCompass()
  buildChinaGeometry()
  rebuildMarkersAndArcs()

  renderer.domElement.addEventListener('pointerdown', handleCanvasPointerDown)
  renderer.domElement.addEventListener('pointerup', handleCanvasPointerUp)

  resizeObserver = new ResizeObserver(() => {
    if (!renderer || !camera || !canvasHostRef.value) return
    const nw = canvasHostRef.value.clientWidth
    const nh = canvasHostRef.value.clientHeight
    if (!nw || !nh) return
    camera.aspect = nw / nh
    camera.updateProjectionMatrix()
    renderer.setSize(nw, nh)
  })
  resizeObserver.observe(host)

  animate()
}

watch(
  () => props.places,
  () => {
    if (tourActive.value) stopTour()
    hoveredPlace.value = null
    rebuildMarkersAndArcs()
  },
  { deep: true },
)

watch(
  () => props.highlightKey,
  () => {
    updateProvinceStates()
  },
)

function handleViewportChange(event) {
  isMobile.value = event.matches
  if (!event.matches) mobileSelected.value = null
}

onMounted(() => {
  window.matchMedia('(max-width: 640px)').addEventListener('change', handleViewportChange)
  initThree()
})

onBeforeUnmount(() => {
  window.matchMedia('(max-width: 640px)').removeEventListener('change', handleViewportChange)
  clearTimeout(tourTimer)
  if (rafId) cancelAnimationFrame(rafId)
  if (resizeObserver) resizeObserver.disconnect()
  if (renderer?.domElement) {
    renderer.domElement.removeEventListener('pointerdown', handleCanvasPointerDown)
    renderer.domElement.removeEventListener('pointerup', handleCanvasPointerUp)
  }
  if (controls) controls.dispose()
  disposeGroup(mapGroup)
  disposeGroup(compassGroup)
  disposeGroup(markersGroup)
  disposeGroup(arcsGroup)
  if (starField) {
    starField.geometry.dispose()
    starField.material.dispose()
    scene?.remove(starField)
  }
  topoTex?.dispose()
  glowTex?.dispose()
  if (renderer) {
    renderer.dispose()
    renderer = null
  }
})
</script>

<style scoped lang="scss">
.china-map-3d {
  position: relative;
  width: 100%;
  height: clamp(480px, 66vh, 660px);
  border-radius: $radius-lg;
  overflow: hidden;
  border: 1px solid rgba(226, 179, 118, 0.24);
  background: radial-gradient(ellipse at 50% 42%, #251e17 0%, #15110d 58%, #0b0907 100%);
  box-shadow: 0 22px 54px rgba(15, 10, 6, 0.34), inset 0 1px 0 rgba(255, 224, 180, 0.08);
  user-select: none;
  color: #f5ece0;
}

.canvas-host {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
}

.webgl-fallback {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #e6d8c5;
  padding: $space-5;
  text-align: center;

  .fallback-sub {
    font-size: $text-xs;
    color: rgba(230, 216, 197, 0.68);
  }
}

.leader-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 8;

  g {
    transition: opacity 0.25s ease;
  }

  .leader-line {
    stroke: rgba(244, 199, 124, 0.72);
    stroke-width: 1.25;
    stroke-linecap: round;
  }

  .leader-halo {
    fill: rgba(244, 190, 116, 0.22);
    stroke: rgba(244, 199, 124, 0.65);
    stroke-width: 1;
  }

  .leader-dot {
    fill: #ffe8bc;
  }

  g.active {
    .leader-line {
      stroke: #ffe0a3;
      stroke-width: 1.8;
    }

    .leader-halo {
      fill: rgba(255, 212, 138, 0.35);
      stroke: #ffe0a3;
    }
  }
}

.pins-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 10;
}

.map-pin-anchor {
  position: absolute;
  top: 0;
  left: 0;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  transition: opacity 0.25s ease;

  &.mode-polaroid {
    .polaroid-frame {
      width: 68px;
      padding: 3px 3px 4px;
      border-radius: 7px;
      background: linear-gradient(180deg, #fffdf9 0%, #f5ede1 100%);
      border: 1px solid rgba(244, 199, 124, 0.72);
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.55), 0 0 14px rgba(232, 152, 82, 0.25);
      transition: transform 0.2s $ease-out, box-shadow 0.2s $ease-out, border-color 0.2s ease;
    }

    &:hover .polaroid-frame,
    &.active .polaroid-frame {
      transform: translateY(-4px) scale(1.12);
      border-color: #ffd996;
      box-shadow: 0 14px 32px rgba(0, 0, 0, 0.65), 0 0 22px rgba(244, 184, 96, 0.52);
    }
  }
}

.polaroid-photo {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 4px;
  overflow: hidden;
  background: #2b231c;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.polaroid-empty {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: #c8a274;
}

.polaroid-vid-dot {
  position: absolute;
  right: 3px;
  top: 3px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: rgba(184, 90, 54, 0.92);
  color: #fff;
  display: grid;
  place-items: center;
}

.polaroid-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 2px;
  margin-top: 3px;
  padding: 0 2px;
  line-height: 1.1;
}

.polaroid-city {
  font-size: 10.5px;
  font-weight: 600;
  color: #241b15;
  white-space: nowrap;
}

.polaroid-num {
  padding: 0 4px;
  border-radius: $radius-full;
  background: rgba(184, 90, 54, 0.14);
  color: #9c4724;
  font-size: 9.5px;
  font-weight: 700;
}

// 高德风贴地指针胶囊（底部尖角正指地表发光星点，无浮空脱节感）
.gold-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px 4px 8px;
  border-radius: $radius-full;
  border: 1px solid rgba(242, 194, 120, 0.56);
  background: rgba(22, 17, 13, 0.88);
  backdrop-filter: blur(10px);
  color: #f9eedf;
  font-size: 12px;
  font-weight: 500;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.48);
  white-space: nowrap;
  transition: all 0.18s ease;

  &::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: -6px;
    transform: translateX(-50%);
    width: 0;
    height: 0;
    border-left: 5px solid transparent;
    border-right: 5px solid transparent;
    border-top: 6px solid rgba(242, 194, 120, 0.72);
  }
  &.is-nudged::after {
    display: none;
  }
}

.map-pin-anchor.mode-gold:hover .gold-pill,
.map-pin-anchor.mode-gold.active .gold-pill {
  background: linear-gradient(135deg, #d8834c 0%, #b55a30 100%);
  border-color: #ffe3ad;
  color: #fff;
  transform: translateY(-2px);
  box-shadow: 0 10px 22px rgba(0, 0, 0, 0.55), 0 0 16px rgba(245, 190, 107, 0.45);

  &::after {
    border-top-color: #d8834c;
  }
}

.gold-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #ffd996;
  box-shadow: 0 0 6px #f5b963;
}

.gold-num {
  padding: 0 5px;
  border-radius: $radius-full;
  background: rgba(245, 190, 107, 0.22);
  color: #ffe0a6;
  font-size: 10.5px;
  font-weight: 600;
}

// 悬停预览浮卡（黑金毛玻璃）
.hover-card {
  position: absolute;
  z-index: 42;
  width: 248px;
  border-radius: $radius-md;
  overflow: hidden;
  border: 1px solid rgba(242, 194, 120, 0.42);
  background: rgba(23, 18, 14, 0.92);
  backdrop-filter: blur(14px);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.65), 0 0 24px rgba(232, 152, 82, 0.16);
  cursor: pointer;
}

.hover-thumb {
  position: relative;
  aspect-ratio: 16 / 10;
  background: #1f1914;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.hover-thumb-empty {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: rgba(242, 194, 120, 0.55);
}

.hover-province {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 2px 8px;
  border-radius: $radius-full;
  background: rgba(15, 12, 9, 0.72);
  border: 1px solid rgba(242, 194, 120, 0.35);
  color: #f6d59d;
  font-size: 11px;
}

.hover-body {
  padding: 10px 12px 12px;
}

.hover-title-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;

  strong {
    font-size: $text-base;
    color: #fff6ea;
  }
}

.hover-go {
  font-size: 11px;
  color: #f4be74;
  font-weight: 500;
}

.hover-stats {
  margin-top: 4px;
  font-size: $text-xs;
  color: #d7c7b4;
}

.hover-span {
  margin-top: 2px;
  font-size: 11px;
  color: rgba(215, 199, 180, 0.68);
}

.hover-districts {
  margin-top: 8px;
  padding-top: 7px;
  border-top: 1px solid rgba(255, 224, 178, 0.14);
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.hover-district-chip {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255, 216, 156, 0.14);
  border: 1px solid rgba(255, 216, 156, 0.24);
  color: #fce8c9;
  font-size: 11px;
  line-height: 1.35;
}

.hover-district-more {
  padding: 2px 6px;
  font-size: 11px;
  color: rgba(215, 199, 180, 0.72);
}

// 右上角黑金操控条
.map-toolbar {
  position: absolute;
  top: 14px;
  right: 14px;
  z-index: 28;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.tool-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border-radius: $radius-full;
  border: 1px solid rgba(242, 194, 120, 0.28);
  background: rgba(20, 16, 13, 0.76);
  backdrop-filter: blur(10px);
  color: #e4d5c1;
  font-size: $text-xs;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    border-color: rgba(242, 194, 120, 0.68);
    color: #fff6ea;
  }

  &.active {
    background: rgba(201, 111, 74, 0.28);
    border-color: rgba(244, 190, 116, 0.72);
    color: #ffe3b5;
  }

  &.tour-cta {
    background: linear-gradient(135deg, #d8834c 0%, #b55930 100%);
    border-color: rgba(255, 218, 158, 0.72);
    color: #fff;
    box-shadow: 0 4px 16px rgba(201, 111, 74, 0.38);

    &:hover {
      filter: brightness(1.08);
    }

    &.playing {
      background: linear-gradient(135deg, #c2553a 0%, #8f3522 100%);
    }
  }
}

// 左下角黑金足迹数据卡
.stats-hud {
  position: absolute;
  left: 16px;
  bottom: 16px;
  z-index: 24;
  width: 244px;
  padding: 13px 15px;
  border-radius: $radius-md;
  border: 1px solid rgba(242, 194, 120, 0.28);
  background: rgba(18, 14, 11, 0.8);
  backdrop-filter: blur(14px);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
  transition: opacity 0.25s ease, transform 0.25s ease;

  &.hud-compact {
    opacity: 0;
    pointer-events: none;
    transform: translateY(10px);
  }
}

.stats-ring-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(242, 194, 120, 0.16);
}

.ring-wrap {
  position: relative;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
}

.ring-svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}

.ring-bg {
  fill: none;
  stroke: rgba(242, 194, 120, 0.18);
  stroke-width: 3.5;
}

.ring-val {
  fill: none;
  stroke: #f2be74;
  stroke-width: 3.5;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.6s ease;
}

.ring-pct {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 10.5px;
  font-weight: 600;
  color: #ffe2b3;
}

.hud-eyebrow {
  font-size: 9.5px;
  letter-spacing: 0.14em;
  color: rgba(242, 194, 120, 0.72);
}

.hud-main {
  margin-top: 2px;
  font-size: 13.5px;
  color: #e6d7c4;

  strong {
    font-size: 17px;
    color: #ffd898;
  }
}

.stats-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  padding-top: 10px;
}

.metric-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.metric-label {
  font-size: 10px;
  color: rgba(226, 210, 190, 0.62);
}

.metric-val {
  font-size: 12.5px;
  color: #fff3e2;
  white-space: nowrap;
}

// 底部「重走旅途」电影回放栏
.tour-bar {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  z-index: 36;
  width: min(640px, calc(100% - 32px));
  padding: 10px 14px;
  border-radius: $radius-md;
  border: 1px solid rgba(244, 196, 122, 0.45);
  background: rgba(18, 14, 11, 0.9);
  backdrop-filter: blur(16px);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.65);
  display: flex;
  align-items: center;
  gap: 12px;
}

.tour-cover {
  width: 72px;
  height: 52px;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid rgba(244, 196, 122, 0.42);
  background: #251d17;
  flex-shrink: 0;
  cursor: pointer;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.tour-cover-empty {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: #d4a36a;
}

.tour-info {
  min-width: 0;
  flex: 1;
}

.tour-meta-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
  color: rgba(236, 217, 192, 0.72);
}

.tour-step {
  color: #f4be74;
  font-weight: 600;
}

.tour-title-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-top: 2px;

  h3 {
    font-size: $text-lg;
    color: #fff7ec;
    font-weight: 600;
  }
}

.tour-count {
  font-size: $text-xs;
  color: rgba(236, 217, 192, 0.78);
}

.tour-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.tour-icon-btn {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid rgba(242, 194, 120, 0.3);
  background: rgba(255, 255, 255, 0.06);
  color: #f3e4d0;
  display: grid;
  place-items: center;

  &:hover {
    border-color: #f4be74;
    background: rgba(244, 190, 116, 0.18);
  }
}

.tour-enter-btn {
  padding: 6px 12px;
  border-radius: $radius-full;
  background: linear-gradient(135deg, #d8834c 0%, #b55930 100%);
  color: #fff;
  font-size: $text-xs;
  font-weight: 500;
  white-space: nowrap;

  &:hover {
    filter: brightness(1.08);
  }
}

.map-footnote {
  position: absolute;
  right: 16px;
  bottom: 14px;
  z-index: 20;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-radius: $radius-full;
  border: 1px solid rgba(242, 194, 120, 0.2);
  background: rgba(18, 14, 11, 0.72);
  backdrop-filter: blur(8px);
  font-size: 11px;
  color: rgba(230, 214, 192, 0.74);
}

.year-badge {
  color: #f4be74;
  font-weight: 600;
  padding-right: 8px;
  border-right: 1px solid rgba(242, 194, 120, 0.25);
}

.card-pop-enter-active,
.card-pop-leave-active,
.tour-slide-enter-active,
.tour-slide-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.card-pop-enter-from,
.card-pop-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.97);
}

.tour-slide-enter-from,
.tour-slide-leave-to {
  opacity: 0;
  transform: translate(-50%, 14px);
}

.mobile-map-dock,
.mobile-city-sheet {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: calc(10px + env(safe-area-inset-bottom));
  z-index: 45;
  border: 1px solid rgba(229, 221, 210, 0.95);
  background: rgba(255, 253, 249, 0.97);
  color: var(--text-primary, #2e2924);
  border-radius: 22px;
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.34);
  backdrop-filter: blur(14px);
}

.mobile-map-dock {
  padding: 8px 12px 12px;
}

.mobile-sheet-handle {
  width: 36px;
  height: 4px;
  border-radius: 999px;
  background: #d8cbbE;
  margin: 0 auto 9px;
}

.dock-stats {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 9px;
}

.dock-ring {
  position: relative;
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: conic-gradient(#c96f4a 9%, #ece2d7 0);
  color: #a85635;
  font-size: 9px;
  font-weight: 800;

  &::after {
    content: '';
    position: absolute;
    width: 27px;
    height: 27px;
    border-radius: 50%;
    background: #fff;
  }
}

.dock-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;

  strong {
    font-size: 12px;
    line-height: 1.25;
  }

  span {
    font-size: 10px;
    color: #8a7e72;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.dock-year {
  margin-left: auto;
  flex: none;
  padding: 4px 8px;
  border-radius: 999px;
  background: #f1e7dd;
  color: #a85635;
  font-size: 9px;
  font-weight: 700;
}

.dock-primary {
  width: 100%;
  min-height: 38px;
  border: none;
  border-radius: 13px;
  background: #c96f4a;
  color: #fff;
  font-size: 12px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.dock-actions {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-top: 7px;

  button {
    min-height: 32px;
    border: 1px solid #e5ddd2;
    border-radius: 10px;
    background: #fff;
    color: #66584e;
    font-size: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 0 4px;

    &.active {
      border-color: rgba(201, 111, 74, 0.45);
      background: #f7e7dc;
      color: #a85635;
      font-weight: 700;
    }
  }
}

.mobile-city-sheet {
  padding: 9px 14px calc(14px + env(safe-area-inset-bottom));
  max-height: min(62%, 360px);
  overflow-y: auto;
}

.sheet-close {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 50%;
  background: #f1eae2;
  color: #75685d;
  display: grid;
  place-items: center;
}

.sheet-head {
  display: flex;
  align-items: center;
  gap: 11px;
  padding-right: 34px;
}

.sheet-cover {
  width: 68px;
  height: 68px;
  flex: none;
  border-radius: 15px;
  overflow: hidden;
  background: linear-gradient(145deg, #8b8f8c, #4d5352);
  color: rgba(255, 255, 255, 0.72);
  display: grid;
  place-items: center;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.sheet-title-copy {
  min-width: 0;
}

.sheet-province {
  margin: 0 0 2px;
  font-size: 10px;
  color: #9a887a;
}

.sheet-title-copy h3 {
  margin: 0;
  font-size: 23px;
  line-height: 1.1;
}

.sheet-count {
  margin: 5px 0 0;
  font-size: 11px;
  color: #75685d;
}

.sheet-date {
  margin: 10px 0 0;
  font-size: 10px;
  color: #8a7e72;
}

.sheet-districts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 9px;
}

.sheet-district {
  padding: 5px 9px;
  border-radius: 999px;
  background: #f1eae2;
  color: #66584e;
  font-size: 10px;
}

.sheet-actions {
  display: flex;
  gap: 8px;
  margin-top: 13px;
}

.sheet-primary,
.sheet-secondary {
  min-height: 39px;
  border-radius: 13px;
  font-size: 11px;
  font-weight: 800;
}

.sheet-primary {
  flex: 1.45;
  border: none;
  background: #c96f4a;
  color: #fff;
}

.sheet-secondary {
  flex: 1;
  border: 1px solid #e5ddd2;
  background: #fff;
  color: #a85635;
}

.mobile-dock-slide-enter-active,
.mobile-dock-slide-leave-active,
.mobile-sheet-slide-enter-active,
.mobile-sheet-slide-leave-active {
  transition: opacity 0.22s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.mobile-dock-slide-enter-from,
.mobile-dock-slide-leave-to,
.mobile-sheet-slide-enter-from,
.mobile-sheet-slide-leave-to {
  opacity: 0;
  transform: translateY(18px);
}

@media (max-width: $bp-mobile) {
  .china-map-3d {
    height: clamp(500px, 62svh, 600px);
    border-radius: 20px;
  }

  .map-toolbar,
  .stats-hud,
  .hover-card,
  .map-footnote {
    display: none;
  }

  .tour-bar {
    flex-wrap: wrap;
    padding: 10px;
  }

  /* 城市密集时默认只保留发光圆点，选中后再显示完整胶囊，避免标签互相压住 */
  .map-pin-anchor.mode-gold:not(.active) .gold-pill {
    width: 15px;
    height: 15px;
    padding: 0;
    justify-content: center;
    gap: 0;

    .gold-city,
    .gold-num {
      display: none;
    }

    &::after {
      display: none;
    }
  }
}
</style>
