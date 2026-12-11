<template>
  <Teleport to="body">
    <transition name="cmd-fade">
      <div
        v-if="open"
        class="cmd-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="快速搜索与命令面板"
        @mousedown.self="close"
      >
        <div class="cmd-modal" @keydown="onKeydown">
          <div class="cmd-input-row">
            <AppIcon name="search" :size="17" class="cmd-search-icon" />
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              class="cmd-input"
              placeholder="搜索照片、故事、相册、地点，或跳转功能…"
              autocomplete="off"
              spellcheck="false"
            />
            <span v-if="loading" class="cmd-spinner" aria-hidden="true" />
            <button v-else-if="query" type="button" class="cmd-clear" aria-label="清空" @click="query = ''">
              <AppIcon name="close" :size="14" />
            </button>
            <kbd class="cmd-esc">ESC</kbd>
          </div>

          <div class="cmd-body">
            <!-- 无搜索词：展示快捷操作 -->
            <template v-if="!query.trim()">
              <div class="cmd-group">
                <p class="cmd-group-title">快捷跳转</p>
                <button
                  v-for="(item, idx) in quickActions"
                  :key="item.id"
                  type="button"
                  class="cmd-item"
                  :class="{ active: activeIndex === idx }"
                  @mouseenter="activeIndex = idx"
                  @click="runItem(item)"
                >
                  <span class="cmd-item-icon"><AppIcon :name="item.icon" :size="16" /></span>
                  <span class="cmd-item-main">
                    <strong>{{ item.title }}</strong>
                    <em>{{ item.desc }}</em>
                  </span>
                  <AppIcon name="chevronRight" :size="14" class="cmd-arrow" />
                </button>
              </div>
            </template>

            <!-- 有搜索词：分组展示命中结果 -->
            <template v-else>
              <div v-if="!loading && flatItems.length === 0" class="cmd-empty">
                <p>没有找到与「{{ query.trim() }}」相关的回忆</p>
              </div>

              <template v-for="group in resultGroups" :key="group.key">
                <div v-if="group.items.length" class="cmd-group">
                  <p class="cmd-group-title">{{ group.label }}</p>
                  <button
                    v-for="item in group.items"
                    :key="item.uid"
                    type="button"
                    class="cmd-item"
                    :class="{ active: activeIndex === item.flatIndex }"
                    @mouseenter="activeIndex = item.flatIndex"
                    @click="runItem(item)"
                  >
                    <span v-if="item.thumb" class="cmd-thumb">
                      <img :src="item.thumb" :alt="item.title" />
                    </span>
                    <span v-else class="cmd-item-icon">
                      <AppIcon :name="item.icon" :size="16" />
                    </span>
                    <span class="cmd-item-main">
                      <strong>{{ item.title }}</strong>
                      <em v-if="item.desc">{{ item.desc }}</em>
                    </span>
                    <AppIcon name="chevronRight" :size="14" class="cmd-arrow" />
                  </button>
                </div>
              </template>
            </template>
          </div>

          <footer class="cmd-foot">
            <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
            <span><kbd>Enter</kbd> 打开</span>
            <span><kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd> 随时唤起</span>
          </footer>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { mediaApi } from '@/api'
import { useMediaStore } from '@/stores/media'
import { useSettingsStore } from '@/stores/settings'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const mediaStore = useMediaStore()
const settingsStore = useSettingsStore()

const open = ref(false)
const query = ref('')
const loading = ref(false)
const activeIndex = ref(0)
const inputRef = ref(null)

const results = ref({ media: [], albums: [], stories: [], places: [] })
let debounceTimer = null
let reqSeq = 0

const isDark = computed(() => {
  if (settingsStore.theme === 'dark') return true
  if (settingsStore.theme === 'light') return false
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
})

const quickActions = computed(() => [
  { id: 'act-upload', icon: 'upload', title: '上传回忆', desc: '拖拽或选择照片与视频', action: () => router.push('/upload') },
  { id: 'act-review', icon: 'sparkle', title: '年度回忆报告', desc: '按年份浏览精选画报与九宫格', action: () => router.push('/year-review') },
  { id: 'act-travel-map', icon: 'map', title: '3D 中国旅行地图', desc: '在 3D 中国地图上点击城市查看旅行照片与视频', action: () => router.push('/travel-map') },
  { id: 'act-places', icon: 'pin', title: '家庭足迹', desc: '按去过的城市与地点重温旅行', action: () => router.push('/places') },
  { id: 'act-people', icon: 'user', title: '出镜家人', desc: '本地离线认人，按家人查看全部出镜照片', action: () => router.push('/people') },
  { id: 'act-milestones', icon: 'calendar', title: '家庭纪念日', desc: '生日与周年倒计时，自动聚合历年同日回忆', action: () => router.push('/milestones') },
  { id: 'act-slideshow', icon: 'tv', title: '客厅电视放映室', desc: '全屏沉浸轮播家庭照片，支持遥控器与投屏', action: () => router.push('/slideshow') },
  { id: 'act-timeline', icon: 'clock', title: '时光时间线', desc: '按年月回溯家庭生活轨迹', action: () => router.push('/timeline') },
  { id: 'act-trash', icon: 'trash', title: '回收站', desc: '找回 30 天内误删的照片', action: () => router.push('/trash') },
  {
    id: 'act-elder',
    icon: 'eye',
    title: settingsStore.prefs.elderMode ? '关闭长辈大字版' : '开启长辈大字版（关怀模式）',
    desc: '放大字号与高对比度，更适合父母阅读',
    action: () => settingsStore.toggleElderMode(),
  },
  {
    id: 'act-theme',
    icon: isDark.value ? 'sun' : 'moon',
    title: isDark.value ? '切换到浅色暖纸模式' : '切换到深色暖墨模式',
    desc: '即时切换全局明暗外观',
    action: () => settingsStore.setTheme(isDark.value ? 'light' : 'dark'),
  },
])

const resultGroups = computed(() => {
  const q = query.value.trim()
  if (!q) return []
  const groups = []
  let idx = 0

  const addGroup = (key, label, rawItems) => {
    if (!rawItems.length) return
    groups.push({
      key,
      label,
      items: rawItems.map((it) => ({ ...it, flatIndex: idx++ })),
    })
  }

  addGroup(
    'people',
    '出镜家人',
    (results.value.people || []).map((p) => ({
      uid: `person-${p.id}`,
      icon: 'user',
      title: p.name,
      desc: '查看 TA 的全部出镜回忆',
      action: () => router.push(`/people/${p.id}`),
    })),
  )

  addGroup(
    'places',
    '足迹地点',
    (results.value.places || []).map((p) => ({
      uid: `place-${p.label}`,
      icon: 'pin',
      title: p.label,
      desc: [p.country && p.country !== p.label ? p.country : '', `${p.count} 条回忆`].filter(Boolean).join(' · '),
      action: () => router.push({ name: 'TravelCity', params: { city: p.label } }),
    })),
  )

  addGroup(
    'albums',
    '相册',
    (results.value.albums || []).map((a) => ({
      uid: `album-${a.id}`,
      icon: 'folder',
      title: a.name,
      desc: a.description || '打开相册',
      action: () => router.push(`/albums/${a.id}`),
    })),
  )

  addGroup(
    'stories',
    '故事与备注',
    (results.value.stories || []).map((s) => ({
      uid: `story-${s.id}`,
      icon: 'book',
      thumb: s.thumbnailPath ? mediaStore.getMediaUrl(s.thumbnailPath) : '',
      title: s.content.slice(0, 48),
      desc: s.tags?.length ? s.tags.map((t) => `#${t}`).join(' ') : '打开对应回忆',
      action: () => router.push(`/media/${s.mediaId}`),
    })),
  )

  addGroup(
    'media',
    '照片与视频',
    (results.value.media || []).map((m) => ({
      uid: `media-${m.id}`,
      icon: m.mediaType === 'VIDEO' ? 'film' : 'image',
      thumb: mediaStore.getMediaUrl(m.thumbnails?.s400 || m.thumbnailPath),
      title: m.sceneSummary || m.filename,
      desc: formatShortDate(m.takenAt),
      action: () => router.push(`/media/${m.id}`),
    })),
  )

  // 兜底：直接去画廊全文搜索
  addGroup('fallback', '画廊检索', [
    {
      uid: 'gallery-search',
      icon: 'search',
      title: `在画廊中搜索「${q}」`,
      desc: '查看全部匹配照片与视频',
      action: () => router.push({ path: '/gallery', query: { keyword: q } }),
    },
  ])

  return groups
})

const flatItems = computed(() => {
  if (!query.value.trim()) return quickActions.value
  return resultGroups.value.flatMap((g) => g.items)
})

function formatShortDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function openPalette() {
  open.value = true
  activeIndex.value = 0
  await nextTick()
  inputRef.value?.focus()
  inputRef.value?.select()
}

function close() {
  open.value = false
}

function runItem(item) {
  close()
  item?.action?.()
}

function onKeydown(e) {
  const list = flatItems.value
  if (e.key === 'Escape') {
    e.preventDefault()
    close()
    return
  }
  if (!list.length) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % list.length
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + list.length) % list.length
  } else if (e.key === 'Enter') {
    e.preventDefault()
    runItem(list[activeIndex.value] || list[0])
  }
}

function onGlobalKeydown(e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (open.value) close()
    else openPalette()
  }
}

function onOpenEvent() {
  openPalette()
}

watch(query, (val) => {
  activeIndex.value = 0
  if (debounceTimer) clearTimeout(debounceTimer)
  const q = val.trim()
  if (!q) {
    results.value = { media: [], albums: [], stories: [], places: [] }
    loading.value = false
    return
  }
  loading.value = true
  const seq = ++reqSeq
  debounceTimer = setTimeout(async () => {
    try {
      const data = await mediaApi.quickSearch(q)
      if (seq !== reqSeq) return
      results.value = data || { media: [], albums: [], stories: [], places: [] }
      const paths = []
      for (const m of results.value.media || []) {
        if (m.thumbnails?.s400) paths.push(m.thumbnails.s400)
        else if (m.thumbnailPath) paths.push(m.thumbnailPath)
      }
      for (const s of results.value.stories || []) {
        if (s.thumbnailPath) paths.push(s.thumbnailPath)
      }
      if (paths.length) await prefetchSignedUrls([...new Set(paths)])
    } catch {
      if (seq === reqSeq) results.value = { media: [], albums: [], stories: [], places: [] }
    } finally {
      if (seq === reqSeq) loading.value = false
    }
  }, 200)
})

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('memoir:open-search', onOpenEvent)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('memoir:open-search', onOpenEvent)
  if (debounceTimer) clearTimeout(debounceTimer)
})
</script>

<style scoped lang="scss">
.cmd-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(24, 18, 15, 0.45);
  backdrop-filter: blur(6px);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 12vh $space-4 $space-4;
}

.cmd-modal {
  width: 100%;
  max-width: 580px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: $radius-lg;
  box-shadow: $shadow-lg;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.cmd-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
}

.cmd-search-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.cmd-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--text-primary);
  font-size: $text-base;

  &:focus {
    outline: none;
  }

  &::placeholder {
    color: var(--text-muted);
  }
}

.cmd-clear {
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px;
  display: grid;
  place-items: center;

  &:hover {
    color: var(--text-primary);
  }
}

.cmd-spinner {
  width: 15px;
  height: 15px;
  border: 2px solid var(--border);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.cmd-esc,
.cmd-foot kbd {
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--border);
  background: var(--bg-light);
  color: var(--text-muted);
  font-family: inherit;
  font-size: 11px;
}

.cmd-body {
  max-height: 60vh;
  overflow-y: auto;
  padding: $space-2;
}

.cmd-group + .cmd-group {
  margin-top: $space-2;
  padding-top: $space-2;
  border-top: 1px solid var(--border);
}

.cmd-group-title {
  padding: 4px 10px 6px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.cmd-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 10px;
  border: none;
  border-radius: $radius-md;
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  transition: background-color 0.1s $ease-out;

  &.active {
    background: $primary-soft;
  }
}

.cmd-item-icon {
  width: 34px;
  height: 34px;
  border-radius: $radius-sm;
  background: var(--bg-light);
  color: var(--primary);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.cmd-thumb {
  width: 34px;
  height: 34px;
  border-radius: $radius-sm;
  overflow: hidden;
  background: var(--bg-light);
  flex-shrink: 0;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.cmd-item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;

  strong {
    font-size: $text-sm;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  em {
    font-style: normal;
    font-size: $text-xs;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.cmd-arrow {
  color: var(--text-muted);
  opacity: 0.6;
  flex-shrink: 0;
}

.cmd-empty {
  padding: $space-6 $space-4;
  text-align: center;
  font-size: $text-sm;
  color: var(--text-muted);
}

.cmd-foot {
  display: flex;
  align-items: center;
  gap: $space-4;
  padding: 9px 16px;
  border-top: 1px solid var(--border);
  background: var(--bg-light);
  font-size: 11px;
  color: var(--text-muted);

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
}

.cmd-fade-enter-active,
.cmd-fade-leave-active {
  transition: opacity 0.16s $ease-out;
}
.cmd-fade-enter-from,
.cmd-fade-leave-to {
  opacity: 0;
}
</style>
