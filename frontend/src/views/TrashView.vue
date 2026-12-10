<template>
  <div class="trash-page">
    <header class="page-head">
      <div>
        <p class="eyebrow">Trash · 30 Days Retention</p>
        <h1 class="page-title serif">回收站</h1>
        <p class="page-sub">删除的回忆会在此安静保留 30 天，到期后由系统自动彻底清理</p>
      </div>
      <button
        v-if="items.length"
        type="button"
        class="btn btn-secondary danger-outline"
        :disabled="emptying"
        @click="emptyConfirmOpen = true"
      >
        <AppIcon name="trash" :size="15" />
        {{ emptying ? '清空中…' : '清空回收站' }}
      </button>
    </header>

    <div v-if="loading" class="trash-grid">
      <SkeletonCard v-for="n in 8" :key="n" variant="media" />
    </div>

    <div v-else-if="items.length" class="trash-grid">
      <article v-for="item in items" :key="item.id" class="trash-card">
        <div class="trash-media">
          <img
            :src="mediaStore.thumbUrl(item, 's400')"
            :alt="item.filename"
            decoding="async"
            @error="onImgError"
          />
          <span class="trash-days" :class="{ urgent: item.daysLeft <= 3 }">
            剩余 {{ item.daysLeft }} 天
          </span>
        </div>
        <div class="trash-info">
          <p class="trash-name" :title="item.filename">{{ item.filename }}</p>
          <p class="trash-date">{{ formatDate(item.takenAt) }}</p>
          <div class="trash-actions">
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              :disabled="busyId === item.id"
              @click="restoreItem(item)"
            >
              恢复
            </button>
            <button
              type="button"
              class="btn btn-ghost btn-sm danger"
              :disabled="busyId === item.id"
              @click="askPermanentDelete(item)"
            >
              彻底删除
            </button>
          </div>
        </div>
      </article>
    </div>

    <div v-else class="empty-state">
      <EmptyMascot pose="heart" color="mint"><AppIcon name="trash" :size="18" /></EmptyMascot>
      <p>回收站是空的，所有珍贵回忆都安然无恙</p>
      <router-link to="/gallery" class="btn btn-secondary">返回回忆画廊</router-link>
    </div>

    <ConfirmDialog
      v-model="permConfirmOpen"
      title="彻底删除回忆"
      message="彻底删除后将立即清理原图与缩略图，无法再恢复。确定继续吗？"
      confirm-text="彻底删除"
      @confirm="executePermanentDelete"
    />

    <ConfirmDialog
      v-model="emptyConfirmOpen"
      title="清空回收站"
      :message="`确定彻底删除回收站里的全部 ${items.length} 条回忆吗？此操作不可撤销。`"
      confirm-text="全部清空"
      @confirm="executeEmptyTrash"
    />
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { mediaApi } from '@/api'
import { useMediaStore, PLACEHOLDER } from '@/stores/media'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const mediaStore = useMediaStore()
const toast = useToast()

const items = ref([])
const loading = ref(true)
const busyId = ref('')
const emptying = ref(false)
const permConfirmOpen = ref(false)
const permTarget = ref(null)
const emptyConfirmOpen = ref(false)

async function loadTrash() {
  loading.value = true
  try {
    const data = await mediaApi.getTrash({ page: 1, limit: 100 })
    items.value = data?.items || []
    const extraPaths = items.value.map((x) => x.thumbnails?.s400).filter(Boolean)
    if (extraPaths.length) await prefetchSignedUrls(extraPaths)
    await mediaStore.prefetchUrls(items.value, ['thumbnailPath', 'originalPath'])
  } catch {
    toast.error('加载回收站失败')
  } finally {
    loading.value = false
  }
}

async function restoreItem(item) {
  busyId.value = item.id
  try {
    await mediaApi.restore(item.id)
    items.value = items.value.filter((x) => x.id !== item.id)
    toast.success('已恢复到回忆画廊')
  } catch {
    toast.error('恢复失败')
  } finally {
    busyId.value = ''
  }
}

function askPermanentDelete(item) {
  permTarget.value = item
  permConfirmOpen.value = true
}

async function executePermanentDelete() {
  const target = permTarget.value
  if (!target) return
  busyId.value = target.id
  try {
    await mediaApi.removePermanent(target.id)
    items.value = items.value.filter((x) => x.id !== target.id)
    toast.success('已彻底删除')
  } catch {
    toast.error('彻底删除失败')
  } finally {
    busyId.value = ''
    permTarget.value = null
  }
}

async function executeEmptyTrash() {
  emptying.value = true
  try {
    const res = await mediaApi.emptyTrash()
    items.value = []
    toast.success(`已清空 ${res?.deleted || 0} 条回忆`)
  } catch {
    toast.error('清空失败')
  } finally {
    emptying.value = false
  }
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

function onImgError(e) {
  if (e?.target && e.target.src !== PLACEHOLDER) e.target.src = PLACEHOLDER
}

onMounted(loadTrash)
</script>

<style scoped lang="scss">
.trash-page {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0 0 $space-8;
}

.page-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: $space-4;
  flex-wrap: wrap;
  margin-bottom: $space-6;
  padding: $space-1 0 $space-5;
  border-bottom: 1px solid var(--border);
}

.page-title {
  font-size: $text-3xl;
  font-weight: 600;
  margin-top: $space-1;
}

.page-sub {
  margin-top: $space-1;
  font-size: $text-sm;
  color: var(--text-secondary);
}

.danger-outline {
  color: var(--error);
  border-color: rgba(var(--error-rgb), 0.35);

  &:hover {
    border-color: var(--error);
    background: rgba(var(--error-rgb), 0.08);
    color: var(--error);
  }
}

.trash-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: $space-4;
}

.trash-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: $radius-md;
  overflow: hidden;
  box-shadow: $shadow-sm;
  display: flex;
  flex-direction: column;
}

.trash-media {
  position: relative;
  aspect-ratio: 4 / 3;
  background: var(--bg-light);
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    filter: saturate(0.75);
  }
}

.trash-days {
  position: absolute;
  top: 8px;
  right: 8px;
  padding: 2px 9px;
  border-radius: $radius-full;
  background: rgba(28, 25, 22, 0.72);
  color: #fff;
  font-size: 11px;
  backdrop-filter: blur(4px);

  &.urgent {
    background: var(--error);
  }
}

.trash-info {
  padding: $space-3;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.trash-name {
  font-size: $text-sm;
  font-weight: 500;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.trash-date {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-bottom: $space-2;
}

.trash-actions {
  display: flex;
  gap: $space-2;
  margin-top: auto;

  .btn-sm {
    flex: 1;
    padding: 6px 10px;
    font-size: $text-xs;
  }

  .danger {
    color: var(--error);

    &:hover {
      background: rgba(var(--error-rgb), 0.1);
      color: var(--error);
    }
  }
}

@media (max-width: $bp-mobile) {
  .trash-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: $space-3;
  }
}
</style>
