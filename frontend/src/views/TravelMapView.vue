<template>
  <div class="travel-map-page">
    <header class="page-head">
      <div class="head-copy">
        <p class="eyebrow">Travel Atlas · 3D 旅行地图</p>
        <h1 class="page-title serif">中国旅行足迹</h1>
        <p class="page-sub">
          <template v-if="chinaPlaces.length">
            <template v-if="selectedYear"><strong>{{ selectedYear }} 年</strong>共</template><template v-else>已</template>点亮 <strong>{{ chinaPlaces.length }}</strong> 座城市、<strong>{{ visitedProvinceCount }}</strong> 个省级行政区，共记录 <strong>{{ totalChinaMedia }}</strong> 份旅行照片与视频
          </template>
          <template v-else-if="selectedYear && !loading">
            {{ selectedYear }} 年暂无已点亮的中国旅行城市
          </template>
          <template v-else>
            在 3D 中国地图上点亮走过的城市，点击城市标点即可重温旅途中的照片与视频
          </template>
        </p>
      </div>

      <div class="head-actions">
        <router-link to="/gallery" class="btn btn-secondary head-btn">
          <AppIcon name="edit" :size="14" />
          <span>去画廊补录地点</span>
        </router-link>
        <router-link to="/year-review" class="btn btn-secondary head-btn">
          <AppIcon name="sparkle" :size="14" />
          <span>年度回忆报告</span>
        </router-link>
      </div>
    </header>

    <!-- 按年份筛选旅游轨迹 -->
    <div v-if="availableYears.length" class="year-filter-bar" role="tablist" aria-label="按年份筛选旅行轨迹">
      <span class="year-filter-label">
        <AppIcon name="calendar" :size="13" />
        <span>轨迹年份</span>
      </span>
      <div class="year-pills">
        <button
          type="button"
          class="year-pill"
          :class="{ active: selectedYear === null }"
          :disabled="switchingYear"
          @click="selectYear(null)"
        >
          全部年份
        </button>
        <button
          v-for="y in availableYears"
          :key="y"
          type="button"
          class="year-pill"
          :class="{ active: selectedYear === y }"
          :disabled="switchingYear"
          @click="selectYear(y)"
        >
          {{ y }} 年
        </button>
      </div>
    </div>

    <!-- 核心 3D 中国地图 -->
    <section class="map-stage-section">
      <div v-if="loading" class="map-skeleton skeleton" />
      <ChinaMap3D
        v-else
        :places="chinaPlaces"
        :highlight-key="hoveredKey"
        @hover="hoveredKey = $event"
        @select="openCity"
      />
    </section>

    <!-- 已点亮城市卡片墙 -->
    <section v-if="!loading && chinaPlaces.length" class="city-section">
      <div class="section-head">
        <h2 class="serif">已点亮的旅行城市</h2>
        <span class="section-meta">点击任意城市查看旅行照片与视频</span>
      </div>

      <div class="city-grid">
        <button
          v-for="p in chinaPlaces"
          :key="p.key"
          type="button"
          class="city-card card"
          :class="{ active: hoveredKey === p.key }"
          @mouseenter="hoveredKey = p.key"
          @mouseleave="hoveredKey = ''"
          @click="openCity(p)"
        >
          <div class="city-cover">
            <img
              v-if="p.coverPath"
              :src="mediaStore.getMediaUrl(p.coverPath)"
              :alt="p.label"
              loading="lazy"
            />
            <div v-else class="cover-empty">
              <AppIcon name="pin" :size="24" />
            </div>
            <span v-if="p.province" class="province-chip">{{ p.province }}</span>
            <div class="media-badges">
              <span v-if="p.photoCount" class="m-badge">
                <AppIcon name="image" :size="11" />{{ p.photoCount }}
              </span>
              <span v-if="p.videoCount" class="m-badge video">
                <AppIcon name="film" :size="11" />{{ p.videoCount }}
              </span>
            </div>
          </div>

          <div class="city-body">
            <div class="city-row">
              <strong class="city-name serif">{{ p.label }}</strong>
              <span class="city-enter">进入 →</span>
            </div>
            <p class="city-span">{{ formatSpan(p.earliestAt, p.latestAt) }}</p>
            <div v-if="p.districts?.length" class="city-districts">
              <span v-for="d in p.districts.slice(0, 3)" :key="d.name" class="city-district-tag">
                {{ d.name }} ({{ d.count }})
              </span>
              <span v-if="p.districts.length > 3" class="city-district-more">+{{ p.districts.length - 3 }}</span>
            </div>
          </div>
        </button>
      </div>
    </section>

    <!-- 空态引导 -->
    <section v-else-if="!loading && !data.places.length" class="empty-wrap card">
      <EmptyMascot pose="camera" color="peach"><AppIcon name="pin" :size="18" /></EmptyMascot>
      <p class="empty-title serif">地图上还没有点亮任何城市</p>
      <p class="empty-desc">
        上传带定位的照片，或在画廊中批量选中旅行照片补录「拍摄城市」，即可立刻点亮 3D 中国地图。
      </p>
      <div class="empty-actions">
        <router-link to="/gallery" class="btn btn-primary">去画廊补录城市</router-link>
        <router-link to="/upload" class="btn btn-secondary">上传旅行照片</router-link>
      </div>
    </section>

    <!-- 海外及其他足迹 -->
    <section v-if="!loading && overseasPlaces.length" class="city-section">
      <div class="section-head">
        <h2 class="serif">海外及其他足迹</h2>
        <span class="section-meta">{{ overseasPlaces.length }} 个目的地</span>
      </div>
      <div class="overseas-list">
        <button
          v-for="p in overseasPlaces"
          :key="p.key"
          type="button"
          class="overseas-chip"
          @click="openCity(p)"
        >
          <AppIcon name="pin" :size="13" />
          <span>{{ p.label }}</span>
          <span v-if="p.country && p.country !== p.label" class="chip-country">{{ p.country }}</span>
          <span class="chip-num">{{ p.count }}</span>
        </button>
      </div>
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
import ChinaMap3D from '@/components/ChinaMap3D.vue'
import AppIcon from '@/components/AppIcon.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'

const router = useRouter()
const mediaStore = useMediaStore()
const toast = useToast()

const loading = ref(true)
const switchingYear = ref(false)
const hoveredKey = ref('')
const selectedYear = ref(null)
const availableYears = ref([])
const data = ref({ totalLocations: 0, totalTaggedMedia: 0, availableYears: [], places: [] })

const chinaPlaces = computed(() =>
  (data.value.places || []).filter(
    (p) => p.isChina !== false && typeof p.lat === 'number' && typeof p.lon === 'number',
  ),
)

const overseasPlaces = computed(() =>
  (data.value.places || []).filter(
    (p) => p.isChina === false || typeof p.lat !== 'number' || typeof p.lon !== 'number',
  ),
)

const visitedProvinceCount = computed(() => {
  const set = new Set(chinaPlaces.value.map((p) => p.province || p.city).filter(Boolean))
  return set.size
})

const totalChinaMedia = computed(() =>
  chinaPlaces.value.reduce((sum, p) => sum + (p.count || 0), 0),
)

function formatSpan(earliest, latest) {
  if (!latest) return ''
  const y1 = earliest ? new Date(earliest).getFullYear() : null
  const y2 = new Date(latest).getFullYear()
  if (y1 && y1 !== y2) return `${y1} – ${y2} 年`
  const d = new Date(latest)
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`
}

function openCity(place) {
  if (!place?.label) return
  const query = {}
  if (place.province) query.province = place.province
  if (selectedYear.value) query.year = String(selectedYear.value)
  router.push({
    name: 'TravelCity',
    params: { city: place.label },
    query: Object.keys(query).length ? query : undefined,
  })
}

async function fetchPlaces(year = null, isInitial = false) {
  if (isInitial) loading.value = true
  else switchingYear.value = true
  try {
    const res = await mediaApi.getPlaces(year || undefined)
    data.value = res || { totalLocations: 0, totalTaggedMedia: 0, availableYears: [], places: [] }
    if (Array.isArray(res?.availableYears) && res.availableYears.length) {
      availableYears.value = res.availableYears
    }
    const covers = (data.value.places || []).map((p) => p.coverPath).filter(Boolean)
    if (covers.length) {
      await prefetchSignedUrls([...new Set(covers)])
      mediaStore.signedVersion++
    }
  } catch {
    toast.error('加载旅行地图数据失败')
  } finally {
    loading.value = false
    switchingYear.value = false
  }
}

function selectYear(year) {
  if (selectedYear.value === year || switchingYear.value) return
  selectedYear.value = year
  hoveredKey.value = ''
  fetchPlaces(year, false)
}

onMounted(() => {
  fetchPlaces(null, true)
})
</script>

<style scoped lang="scss">
.travel-map-page {
  max-width: 1160px;
  margin: 0 auto;
  padding-bottom: $space-8;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: $space-4;
  flex-wrap: wrap;
  margin-bottom: $space-5;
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
  line-height: 1.2;
}

.page-sub {
  margin-top: 6px;
  font-size: $text-sm;
  color: var(--text-secondary);

  strong {
    color: var(--primary-text);
    font-weight: 600;
  }
}

.head-actions {
  display: inline-flex;
  align-items: center;
  gap: $space-2;
  flex-wrap: wrap;
}

.head-btn {
  min-height: 38px;
  padding: 8px 14px;
  line-height: 1.2;
  white-space: nowrap;
}

.map-stage-section {
  margin-bottom: $space-6;
}

.map-skeleton {
  width: 100%;
  height: clamp(480px, 66vh, 660px);
  border-radius: $radius-lg;
}

.city-section {
  margin-top: $space-6;
}

.section-meta {
  font-size: $text-xs;
  color: var(--text-muted);
}

.city-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(248px, 1fr));
  gap: $space-4;
}

.city-card {
  padding: 0;
  overflow: hidden;
  text-align: left;
  display: flex;
  flex-direction: column;
  transition: transform 0.2s $ease-out, border-color 0.2s $ease-out, box-shadow 0.2s $ease-out;

  &:hover,
  &.active {
    transform: translateY(-3px);
    border-color: var(--primary);
    box-shadow: $shadow-md;

    .city-cover img {
      transform: scale(1.04);
    }

    .city-enter {
      color: var(--primary);
      transform: translateX(2px);
    }
  }
}

.city-cover {
  position: relative;
  aspect-ratio: 16 / 10;
  background: var(--bg-light);
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.35s $ease-out;
  }
}

.cover-empty {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: var(--text-muted);
}

.province-chip {
  position: absolute;
  top: 10px;
  left: 10px;
  padding: 2px 9px;
  border-radius: $radius-full;
  background: rgba(24, 18, 15, 0.56);
  color: #fff;
  font-size: 11px;
  backdrop-filter: blur(4px);
}

.media-badges {
  position: absolute;
  right: 10px;
  bottom: 10px;
  display: inline-flex;
  gap: 5px;
}

.m-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: $radius-full;
  background: rgba(24, 18, 15, 0.65);
  color: #fff;
  font-size: 11px;

  &.video {
    background: rgba(var(--primary-rgb), 0.88);
  }
}

.city-body {
  padding: $space-3 $space-4 $space-4;
}

.city-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.city-name {
  font-size: $text-lg;
  font-weight: 600;
  color: var(--text-primary);
}

.city-enter {
  font-size: $text-xs;
  color: var(--text-muted);
  transition: color 0.16s ease, transform 0.16s ease;
}

.city-span {
  margin-top: 4px;
  font-size: $text-xs;
  color: var(--text-muted);
}

.empty-wrap {
  padding: $space-7 $space-5;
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
  max-width: 440px;
  font-size: $text-sm;
  color: var(--text-muted);
}

.empty-actions {
  display: flex;
  gap: $space-3;
  flex-wrap: wrap;
  justify-content: center;
}

.overseas-list {
  display: flex;
  flex-wrap: wrap;
  gap: $space-2;
}

.overseas-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: $radius-full;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: $text-sm;

  &:hover {
    border-color: var(--primary);
    color: var(--primary-text);
  }

  .chip-country {
    font-size: $text-xs;
    color: var(--text-muted);
  }

  .chip-num {
    padding: 0 7px;
    border-radius: $radius-full;
    background: $primary-soft;
    color: var(--primary-text);
    font-size: 11px;
    font-weight: 600;
  }
}

.year-filter-bar {
  display: flex;
  align-items: center;
  gap: $space-3;
  flex-wrap: wrap;
  margin-bottom: $space-4;
  padding: 10px 14px;
  border-radius: $radius-md;
  background: var(--bg-card);
  border: 1px solid var(--border);
}

.year-filter-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: $text-xs;
  color: var(--text-muted);
  white-space: nowrap;
}

.year-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.year-pill {
  padding: 4px 12px;
  border-radius: $radius-full;
  border: 1px solid var(--border);
  background: var(--bg-light);
  color: var(--text-secondary);
  font-size: $text-xs;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: $transition-fast;

  &:hover:not(:disabled) {
    border-color: var(--primary);
    color: var(--primary-text);
  }

  &.active {
    background: var(--primary);
    border-color: var(--primary);
    color: #fff;
    font-weight: 500;
  }

  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
}

.city-districts {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 8px;
}

.city-district-tag {
  padding: 2px 7px;
  border-radius: $radius-full;
  background: var(--bg-light);
  border: 1px solid var(--border);
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1.3;
}

.city-district-more {
  padding: 2px 5px;
  font-size: 11px;
  color: var(--text-muted);
}

@media (max-width: $bp-mobile) {
  .travel-map-page {
    padding-bottom: calc(#{$space-6} + env(safe-area-inset-bottom));
  }

  .page-head {
    align-items: stretch;
    gap: $space-3;
    margin-bottom: $space-4;
  }

  .page-title {
    font-size: 30px;
  }

  .head-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 100%;
  }

  .head-btn {
    width: 100%;
    justify-content: center;
    padding: 8px 10px;
    font-size: 12px;
  }

  .year-filter-bar {
    display: block;
    padding: 10px 12px;
  }

  .year-filter-label {
    margin-bottom: 8px;
  }

  .year-pills {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 2px;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  .year-pill {
    flex: none;
    min-height: 32px;
    display: inline-flex;
    align-items: center;
  }

  .map-stage-section {
    margin-bottom: $space-5;
  }

  /* 手机端标题与说明改为上下两行，避免 390px 下互相挤压 */
  .section-head {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    margin-bottom: $space-4;

    h2 {
      font-size: 22px;
      line-height: 1.35;
      letter-spacing: 0;
    }
  }

  .section-meta {
    font-size: 12px;
    line-height: 1.55;
  }
}
</style>
