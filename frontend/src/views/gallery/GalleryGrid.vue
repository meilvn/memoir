<template>
  <div v-if="viewMode === 'grid'" class="masonry-gallery grid">
    <MediaCard
      v-for="(media, i) in items"
      :key="media.id"
      :media="media"
      :index="i"
      :batch-mode="batchMode"
      :selected="selectedIds.has(media.id)"
      :view-mode="viewMode"
      @open="emit('open', $event)"
      @toggle-select="(media, e) => emit('toggle-select', media, e)"
      @delete="emit('delete', $event)"
      @long-press="emit('long-press', $event)"
    />
  </div>

  <!-- 瀑布流：JS 分栏，避免 CSS columns 整墙重排跳动 -->
  <div v-else class="masonry-gallery masonry">
    <div v-for="(col, ci) in columns" :key="ci" class="masonry-col">
      <MediaCard
        v-for="cell in col"
        :key="cell.media.id"
        :media="cell.media"
        :index="cell.index"
        :batch-mode="batchMode"
        :selected="selectedIds.has(cell.media.id)"
        :view-mode="viewMode"
        @open="emit('open', $event)"
        @toggle-select="(media, e) => emit('toggle-select', media, e)"
        @delete="emit('delete', $event)"
        @long-press="emit('long-press', $event)"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import MediaCard from './MediaCard.vue'

const props = defineProps({
  items: { type: Array, required: true },
  viewMode: { type: String, default: 'masonry' },
  batchMode: Boolean,
  selectedIds: { type: Object, required: true },
})
const emit = defineEmits(['open', 'toggle-select', 'delete', 'long-press'])

// 响应式列数：手机 2 / 平板 3 / 桌面 4
function resolveColumnCount() {
  const w = window.innerWidth
  if (w <= 640) return 2
  if (w <= 1024) return 3
  return 4
}

const columnCount = ref(4)

// 贪心分栏：按宽高比估算高度，依次放入当前最矮的列，避免 CSS columns 整墙重排
const columns = computed(() => {
  const n = columnCount.value
  const cols = Array.from({ length: n }, () => ({ items: [], height: 0 }))
  props.items.forEach((media, index) => {
    const ratio = media.width && media.height ? media.height / media.width : 0.75
    let shortest = 0
    for (let i = 1; i < n; i++) {
      if (cols[i].height < cols[shortest].height) shortest = i
    }
    cols[shortest].items.push({ media, index })
    cols[shortest].height += ratio
  })
  return cols.map((c) => c.items)
})

let resizeTimer = null
function onResize() {
  if (resizeTimer) clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    columnCount.value = resolveColumnCount()
  }, 120)
}

onMounted(() => {
  columnCount.value = resolveColumnCount()
  window.addEventListener('resize', onResize)
})

onBeforeUnmount(() => {
  if (resizeTimer) clearTimeout(resizeTimer)
  window.removeEventListener('resize', onResize)
})
</script>

<style scoped lang="scss">
.masonry-gallery {
  display: flex;
  align-items: flex-start;
  gap: $space-4;

  &.masonry {
    .masonry-col {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: $space-4;
    }
  }

  &.grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: $space-4;

    @media (max-width: $bp-tablet) {
      grid-template-columns: repeat(3, 1fr);
    }
    @media (max-width: $bp-mobile) {
      grid-template-columns: repeat(2, 1fr);
    }
  }
}
</style>
