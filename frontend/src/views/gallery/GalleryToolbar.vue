<template>
  <header class="gallery-header">
    <div>
      <p class="eyebrow">Gallery</p>
      <h1 class="page-title serif">回忆画廊</h1>
    </div>
    <div class="gallery-controls">
      <div class="search-box">
        <AppIcon name="search" :size="15" class="search-icon" />
        <input
          v-model="keyword"
          type="search"
          class="search-input"
          placeholder="搜索照片、备注、标签…"
          @input="emit('search-input')"
        />
        <button v-if="keyword" class="search-clear" title="清空" @click="emit('clear-keyword')">
          <AppIcon name="close" :size="13" />
        </button>
      </div>
      <!-- 类型分段切换：1 次点击直达，避免原生 select 跨端箭头像差 -->
      <div class="type-segment" role="radiogroup" aria-label="按类型筛选">
        <button
          v-for="opt in typeOptions"
          :key="opt.value"
          type="button"
          class="seg-btn"
          :class="{ active: filterType === opt.value }"
          role="radio"
          :aria-checked="filterType === opt.value"
          @click="filterType = opt.value"
        >
          {{ opt.label }}
        </button>
      </div>
      <!-- 排序自定义下拉：统一暖纸质感，无双箭头 -->
      <div ref="sortWrapRef" class="sort-dropdown">
        <button
          type="button"
          class="sort-trigger"
          :class="{ open: sortOpen }"
          aria-haspopup="listbox"
          :aria-expanded="sortOpen"
          @click="sortOpen = !sortOpen"
        >
          <span>{{ activeSortLabel }}</span>
          <AppIcon name="chevronDown" :size="13" class="sort-chev" />
        </button>
        <transition name="fade">
          <div v-if="sortOpen" class="sort-menu" role="listbox" aria-label="排序方式">
            <button
              v-for="opt in sortOptions"
              :key="opt.value"
              type="button"
              class="sort-option"
              :class="{ active: sortBy === opt.value }"
              role="option"
              :aria-selected="sortBy === opt.value"
              @click="pickSort(opt.value)"
            >
              <span>{{ opt.label }}</span>
              <AppIcon v-if="sortBy === opt.value" name="check" :size="13" />
            </button>
          </div>
        </transition>
      </div>
      <button
        class="fav-filter"
        :class="{ active: filterFav }"
        title="只看收藏"
        @click="filterFav = !filterFav"
      >
        <AppIcon name="heart" :size="15" />
        收藏
      </button>
      <button
        class="view-toggle"
        :class="{ active: viewMode === 'grid' }"
        :title="viewMode === 'masonry' ? '切换网格视图' : '切换瀑布流'"
        @click="viewMode = viewMode === 'masonry' ? 'grid' : 'masonry'"
      >
        <AppIcon name="grid" :size="15" />
      </button>
      <button
        class="view-toggle"
        :class="{ active: batchMode }"
        :title="batchMode ? '取消批量选择' : '批量操作'"
        @click="emit('toggle-batch')"
      >
        <AppIcon name="check" :size="15" />
      </button>
      <!-- 日期筛选：浮层承载，展开时不改变工具栏布局 -->
      <div ref="dateWrapRef" class="date-dropdown">
        <button
          type="button"
          class="view-toggle"
          :class="{ active: showDateFilter || hasDateRange }"
          :title="hasDateRange ? '已按日期筛选' : '日期筛选'"
          aria-haspopup="dialog"
          :aria-expanded="showDateFilter"
          @click="toggleDatePopover"
        >
          <AppIcon name="calendar" :size="15" />
        </button>
        <transition name="fade">
          <div v-if="showDateFilter" class="date-popover" role="dialog" aria-label="按拍摄日期筛选">
            <div class="date-popover-head">
              <span>按拍摄日期</span>
              <button type="button" class="date-popover-close" title="关闭" @click="showDateFilter = false">
                <AppIcon name="close" :size="13" />
              </button>
            </div>
            <div class="date-quick">
              <button
                v-for="q in quickRanges"
                :key="q.key"
                type="button"
                class="quick-chip"
                :class="{ active: activeQuick === q.key }"
                @click="applyQuick(q.key)"
              >
                {{ q.label }}
              </button>
            </div>
            <div class="date-inputs">
              <div class="date-field">
                <label>开始</label>
                <input
                  v-model="dateRange.start"
                  type="date"
                  class="date-input"
                  :max="todayStr"
                  @change="onDateChange"
                />
              </div>
              <span class="date-sep">—</span>
              <div class="date-field">
                <label>结束</label>
                <input
                  v-model="dateRange.end"
                  type="date"
                  class="date-input"
                  :max="todayStr"
                  @change="onDateChange"
                />
              </div>
            </div>
            <div class="date-popover-foot">
              <span class="date-hint">{{ rangeHint }}</span>
              <button type="button" class="date-clear" @click="clearDateRange">全部时间</button>
            </div>
          </div>
        </transition>
      </div>
      <!-- 合并快速上传与批量上传页为单一分段主按钮，避免双主按钮冲突 -->
      <div class="upload-split">
        <label class="upload-main" title="快速选择照片或视频上传">
          <AppIcon name="upload" :size="15" />
          <span>上传</span>
          <input type="file" accept="image/*,video/*" multiple class="sr-only-input" @change="onUpload" />
        </label>
        <span class="upload-divider" aria-hidden="true" />
        <router-link to="/upload" class="upload-batch" title="进入拖拽与批量上传页" aria-label="进入拖拽与批量上传页">
          <span>批量</span>
          <AppIcon name="chevronRight" :size="12" />
        </router-link>
      </div>
    </div>

    </header>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import AppIcon from '@/components/AppIcon.vue'

const keyword = defineModel('keyword')
const filterType = defineModel('filterType')
const sortBy = defineModel('sortBy')
const filterFav = defineModel('filterFav')
const viewMode = defineModel('viewMode')
const batchMode = defineModel('batchMode')
const showDateFilter = defineModel('showDateFilter')
const dateRange = defineModel('dateRange')

// 筛选条件不再在工具栏下方重复展示（会导致筛选区高度跳动），
// 当前状态直接由控件自身的高亮/输入值表达
const emit = defineEmits([
  'search-input', 'clear-keyword', 'toggle-batch', 'upload',
  'date-change', 'clear-date',
])

const typeOptions = [
  { value: '', label: '全部' },
  { value: 'PHOTO', label: '照片' },
  { value: 'VIDEO', label: '视频' },
]

const sortOptions = [
  { value: 'newest', label: '最新优先' },
  { value: 'oldest', label: '最早优先' },
  { value: 'name', label: '按文件名' },
]

const sortOpen = ref(false)
const sortWrapRef = ref(null)

/* ===== 日期筛选浮层 ===== */
const dateWrapRef = ref(null)
const activeQuick = ref('')
const quickRanges = [
  { key: '7d', label: '最近 7 天' },
  { key: '30d', label: '最近 30 天' },
  { key: 'thisYear', label: '今年' },
  { key: 'lastYear', label: '去年' },
  { key: 'all', label: '全部时间' },
]

function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const todayStr = computed(() => toISO(new Date()))
const hasDateRange = computed(() => Boolean(dateRange.value?.start || dateRange.value?.end))
const rangeHint = computed(() =>
  hasDateRange.value
    ? `${dateRange.value.start || '最早'} ~ ${dateRange.value.end || '今天'}`
    : '当前显示全部时间',
)

function toggleDatePopover() {
  showDateFilter.value = !showDateFilter.value
  if (showDateFilter.value) sortOpen.value = false
}

function applyQuick(key) {
  activeQuick.value = key
  if (key === 'all') {
    dateRange.value = { start: '', end: '' }
    emit('clear-date')
    return
  }
  const today = new Date()
  let start = new Date(today)
  let end = new Date(today)
  if (key === '7d') {
    start.setDate(today.getDate() - 6)
  } else if (key === '30d') {
    start.setDate(today.getDate() - 29)
  } else if (key === 'thisYear') {
    start = new Date(today.getFullYear(), 0, 1)
  } else if (key === 'lastYear') {
    start = new Date(today.getFullYear() - 1, 0, 1)
    end = new Date(today.getFullYear() - 1, 11, 31)
  }
  dateRange.value = { start: toISO(start), end: toISO(end) }
  emit('date-change')
}

function clearDateRange() {
  activeQuick.value = 'all'
  dateRange.value = { start: '', end: '' }
  emit('clear-date')
}

const activeSortLabel = computed(
  () => sortOptions.find((o) => o.value === sortBy.value)?.label || '最新优先',
)

function pickSort(val) {
  sortBy.value = val
  sortOpen.value = false
}

function onDocClick(e) {
  if (sortOpen.value && sortWrapRef.value && !sortWrapRef.value.contains(e.target)) {
    sortOpen.value = false
  }
  if (showDateFilter.value && dateWrapRef.value && !dateWrapRef.value.contains(e.target)) {
    showDateFilter.value = false
  }
}

function onDocKeydown(e) {
  if (e.key !== 'Escape') return
  if (sortOpen.value) sortOpen.value = false
  if (showDateFilter.value) showDateFilter.value = false
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  window.addEventListener('keydown', onDocKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  window.removeEventListener('keydown', onDocKeydown)
})

function onUpload(e) {
  // iOS Safari 必须先拷贝 FileList 再清空 input.value，否则会当场清空已选文件
  const picked = Array.from(e.target.files || [])
  e.target.value = ''
  if (picked.length) emit('upload', picked)
}

function onDateChange() {
  emit('date-change')
}
</script>

<style scoped lang="scss">
.gallery-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: $space-5;
  flex-wrap: wrap;
  gap: $space-4;
  padding: $space-1 0 $space-5;
  border-bottom: 1px solid var(--border);
}

.eyebrow {
  font-size: $text-xs;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: $space-1;
}

.page-title {
  font-size: $text-3xl;
  font-weight: 600;
}

.gallery-controls {
  display: flex;
  gap: $space-2;
  align-items: center;
  flex-wrap: wrap;
}

.upload-split {
  display: inline-flex;
  align-items: stretch;
  height: 38px;
  border-radius: $radius-full;
  background: var(--primary-dark);
  color: #fff;
  box-shadow: 0 2px 8px rgba(var(--primary-rgb), 0.25);
  overflow: hidden;
  transition: box-shadow 0.2s $ease-out, transform 0.15s $ease-out;

  &:hover {
    box-shadow: 0 4px 12px rgba(var(--primary-rgb), 0.34);
    transform: translateY(-1px);
  }
}

.upload-main,
.upload-batch {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #fff;
  font-size: $text-sm;
  font-weight: 500;
  cursor: pointer;
  text-decoration: none;
  transition: background-color 0.12s $ease-out;

  &:hover {
    background: rgba(255, 255, 255, 0.12);
  }
}

.upload-main {
  position: relative;
  padding: 0 12px 0 15px;
}

.sr-only-input {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.upload-batch {
  padding: 0 12px 0 10px;
  font-size: $text-xs;
  opacity: 0.94;
}

.upload-divider {
  width: 1px;
  margin: 8px 0;
  background: rgba(255, 255, 255, 0.26);
  flex-shrink: 0;
}

/* ===== 搜索框 ===== */
.search-box {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 14px;
  color: var(--text-muted);
  pointer-events: none;
}

.search-input {
  width: 196px;
  height: 38px;
  padding: 0 34px 0 36px;
  border: 1px solid var(--border);
  border-radius: $radius-full;
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: $text-sm;
  font-family: inherit;
  transition: width 0.2s $ease-out, border-color 0.12s $ease-out;
  appearance: none;

  &::placeholder {
    color: var(--text-muted);
  }

  &:hover {
    border-color: var(--border-strong);
  }

  &:focus {
    outline: none;
    border-color: var(--primary);
    width: 236px;
  }

  /* 去掉浏览器原生 search 的清除按钮（用我们自己的） */
  &::-webkit-search-cancel-button {
    display: none;
  }
}

.search-clear {
  position: absolute;
  right: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: $radius-full;
  background: var(--bg-light);
  color: var(--text-secondary);
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    background: var(--border-strong);
    color: var(--text-primary);
  }
}

/* ===== 类型分段胶囊 ===== */
.type-segment {
  display: inline-flex;
  align-items: center;
  height: 38px;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: $radius-full;
  background: var(--bg-card);
}

.seg-btn {
  height: 30px;
  padding: 0 11px;
  border: none;
  border-radius: $radius-full;
  background: transparent;
  color: var(--text-secondary);
  font-size: $text-xs;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.12s $ease-out, color 0.12s $ease-out;

  &:hover {
    color: var(--text-primary);
  }

  &.active {
    background: $primary-soft;
    color: var(--primary-text);
    font-weight: 600;
  }
}

/* ===== 排序下拉 ===== */
.sort-dropdown {
  position: relative;
}

.sort-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 12px 0 14px;
  border: 1px solid var(--border);
  border-radius: $radius-full;
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: $text-sm;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 0.12s $ease-out, background-color 0.12s $ease-out;

  &:hover,
  &.open {
    border-color: var(--primary);
  }

  .sort-chev {
    color: var(--text-muted);
    transition: transform 0.15s $ease-out;
  }

  &.open .sort-chev {
    transform: rotate(180deg);
    color: var(--primary);
  }
}

.sort-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  min-width: 132px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: $radius-md;
  background: var(--bg-card);
  box-shadow: $shadow-md;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sort-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border: none;
  border-radius: $radius-sm;
  background: transparent;
  color: var(--text-secondary);
  font-size: $text-sm;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s $ease-out, color 0.12s $ease-out;

  &:hover {
    background: var(--bg-light);
    color: var(--text-primary);
  }

  &.active {
    background: $primary-soft;
    color: var(--primary-text);
    font-weight: 500;
  }
}

/* 只看收藏筛选 */
.fav-filter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 $space-4;
  border: 1px solid var(--border);
  border-radius: $radius-full;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: $text-sm;
  font-family: inherit;
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    border-color: var(--primary);
    color: var(--primary);
  }

  &.active {
    background: var(--primary);
    border-color: var(--primary);
    color: #fff;

    :deep(.app-icon path) {
      fill: currentColor;
    }
  }
}

/* 圆形小按钮（视图切换/批量/日期） */
.view-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--border);
  border-radius: $radius-full;
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    border-color: var(--primary);
    color: var(--primary);
    background: $primary-soft;
  }

  &.active {
    background: $primary-soft;
    border-color: var(--primary);
    color: var(--primary);
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* ===== 日期筛选浮层 ===== */
.date-dropdown {
  position: relative;
}

.date-popover {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 296px;
  padding: $space-4;
  border: 1px solid var(--border);
  border-radius: $radius-md;
  background: var(--bg-card);
  box-shadow: $shadow-md;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: $space-3;
}

.date-popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: $text-sm;
  font-weight: 600;
  color: var(--text-primary);
}

.date-popover-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: $radius-full;
  background: var(--bg-light);
  color: var(--text-secondary);
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    color: var(--text-primary);
    background: var(--border);
  }
}

.date-quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.quick-chip {
  padding: 4px 10px;
  border: 1px solid var(--border);
  border-radius: $radius-full;
  background: var(--bg-warm);
  color: var(--text-secondary);
  font-size: $text-xs;
  font-family: inherit;
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    border-color: var(--primary);
    color: var(--primary);
  }

  &.active {
    background: $primary-soft;
    border-color: var(--primary);
    color: var(--primary-text);
    font-weight: 600;
  }
}

.date-inputs {
  display: flex;
  align-items: flex-end;
  gap: $space-2;
}

.date-field {
  flex: 1;
  min-width: 0;

  label {
    display: block;
    margin-bottom: 3px;
    font-size: 11px;
    color: var(--text-muted);
  }
}

.date-input {
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: $radius-sm;
  background: var(--bg-warm);
  color: var(--text-primary);
  color-scheme: light dark;
  font-family: inherit;
  font-size: $text-sm;

  &:focus {
    outline: none;
    border-color: var(--primary);
  }
}

.date-sep {
  color: var(--text-muted);
  padding-bottom: 8px;
}

.date-popover-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-2;
  padding-top: $space-2;
  border-top: 1px dashed var(--border);
}

.date-hint {
  min-width: 0;
  font-size: 11px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.date-clear {
  flex-shrink: 0;
  padding: 4px 8px;
  border: none;
  background: none;
  color: var(--primary-text);
  font-size: $text-xs;
  font-family: inherit;
  cursor: pointer;

  &:hover {
    color: var(--primary);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}

/* ===== 响应式优化 ===== */
/* 平板 641–1024：搜索框弹性收缩，控件允许换行 */
@media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-tablet) {
  .search-box {
    flex: 1 1 160px;
  }

  .search-input {
    width: 100%;
  }
}

/* 手机 ≤640：标题与控件纵向堆叠，搜索独占一行 */
@media (max-width: $bp-mobile) {
  .gallery-header {
    flex-direction: column;
    align-items: stretch;
    gap: $space-3;
  }

  .gallery-controls {
    width: 100%;
    gap: $space-2;
  }

  .search-box {
    flex: 1 1 100%;
  }

  .search-input {
    width: 100%;
    max-width: none;
    height: 42px;

    &:focus {
      width: 100%;
    }
  }

  /* 类型筛选独占一行，避免“全部/照片/视频”被挤成竖排字 */
  .type-segment {
    flex: 1 1 100%;
    width: 100%;
    height: 42px;
    justify-content: space-between;
  }

  .seg-btn {
    flex: 1;
    height: 34px;
    padding: 0 8px;
    font-size: $text-sm;
  }

  .sort-dropdown {
    flex: 1 1 calc(50% - #{$space-2});
  }

  .sort-trigger {
    width: 100%;
    height: 40px;
    justify-content: space-between;
  }

  .fav-filter {
    flex: 1 1 calc(50% - #{$space-2});
    height: 40px;
    justify-content: center;
  }

  .view-toggle {
    flex: 0 0 40px;
    width: 40px;
    height: 40px;
  }

  .upload-split {
    flex: 1 1 auto;
    height: 40px;
  }

  .upload-main,
  .upload-batch {
    min-height: 40px;
  }

  .upload-batch span {
    display: none;
  }

  .date-popover {
    width: min(300px, calc(100vw - 32px));
  }

  .date-clear {
    min-height: 32px;
    display: inline-flex;
    align-items: center;
  }
}
</style>
