<template>
  <div class="albums-page">
    <header class="page-head">
      <div>
        <p class="eyebrow">Albums</p>
        <h1 class="page-title serif">我的相册</h1>
      </div>
      <button class="btn btn-primary" @click="openCreate">
        <AppIcon name="plus" :size="15" />新建相册
      </button>
    </header>

    <!-- 相册网格 -->
    <div v-if="loading" class="albums-grid">
      <div v-for="n in 6" :key="n" class="skeleton skeleton-album" />
    </div>

    <div v-else-if="albums.length" class="albums-grid">
      <div v-for="album in albums" :key="album.id" class="album-card card" v-focusable @click="goDetail(album.id)">
        <div class="album-cover">
          <img v-if="album.coverPath" :src="mediaStore.getMediaUrl(album.coverPath)" :alt="album.name" />
          <div v-else class="album-placeholder">
            <AppIcon name="image" :size="32" />
          </div>
          <div class="album-overlay">
            <span class="album-count">{{ albumCountText(album) }}</span>
          </div>
        </div>
        <div class="album-info">
          <h3 class="album-name">{{ album.name }}</h3>
          <p v-if="album.description" class="album-desc">{{ album.description }}</p>
          <div class="album-actions" @click.stop>
            <button class="btn btn-ghost" title="编辑" @click="editAlbum(album)">
              <AppIcon name="edit" :size="13" />
            </button>
            <button class="btn btn-ghost danger" title="删除" @click="deleteAlbum(album)">
              <AppIcon name="trash" :size="13" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="empty-state">
      <div class="empty-icon"><AppIcon name="image" :size="28" /></div>
      <p>还没有相册，创建第一个吧！</p>
    </div>

    <!-- 新建 / 编辑相册弹窗（含名称、描述、是否公开） -->
    <AlbumFormModal v-model="showForm" :album="editingAlbum" :saving="saving" @save="handleSave" />

    <ConfirmDialog
      v-model="deleteOpen"
      title="删除相册"
      :message="`确定删除相册「${deleteTarget?.name || ''}」吗？`"
      @confirm="executeDelete"
    />
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useMediaStore } from '@/stores/media'
import { albumsApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import AlbumFormModal from '@/components/AlbumFormModal.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const router = useRouter()
const mediaStore = useMediaStore()
const toast = useToast()

const albums = ref([])
const loading = ref(false)
const showForm = ref(false)
const editingAlbum = ref(null)
const saving = ref(false)
const deleteOpen = ref(false)
const deleteTarget = ref(null)

onMounted(async () => {
  loading.value = true
  try {
    albums.value = await albumsApi.findAll()
  } catch {
    toast.error('加载相册失败')
  } finally {
    loading.value = false
  }
})

function openCreate() {
  editingAlbum.value = null
  showForm.value = true
}

function editAlbum(album) {
  editingAlbum.value = album
  showForm.value = true
}

async function handleSave(payload) {
  saving.value = true
  const isEdit = !!editingAlbum.value
  try {
    if (isEdit) {
      const updated = await albumsApi.update(editingAlbum.value.id, payload)
      Object.assign(editingAlbum.value, updated)
      toast.success('已更新')
    } else {
      const album = await albumsApi.create(payload)
      albums.value.unshift(album)
      toast.success('相册创建成功')
    }
    showForm.value = false
  } catch {
    toast.error(isEdit ? '更新失败' : '创建失败')
  } finally {
    saving.value = false
  }
}

function deleteAlbum(album) {
  deleteTarget.value = album
  deleteOpen.value = true
}

async function executeDelete() {
  const target = deleteTarget.value
  if (!target) return
  try {
    await albumsApi.remove(target.id)
    albums.value = albums.value.filter((a) => a.id !== target.id)
    toast.success('已删除')
  } catch {
    toast.error('删除失败')
  } finally {
    deleteTarget.value = null
  }
}

function goDetail(id) {
  router.push(`/albums/${id}`)
}

// 相册里可能既有照片也有视频，统一叫"项"，不再一律写"张"
function albumCountText(album) {
  const total = album?._count || 0
  if (!total) return '暂无回忆'
  const videos = album?._countVideo
  const photos = album?._countPhoto
  if (typeof videos === 'number' && typeof photos === 'number' && videos > 0 && photos > 0) {
    return `${total} 项（${photos} 图 · ${videos} 视频）`
  }
  if (typeof videos === 'number' && videos === total) return `${total} 段视频`
  return `${total} 项`
}
</script>

<style scoped lang="scss">
.albums-page {
  max-width: 1100px;
  margin: 0 auto;
  padding: 0 0 $space-8;
}

.page-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: $space-4;
  margin-bottom: $space-6;
  padding: $space-1 0 $space-5;
  border-bottom: 1px solid var(--border);
}

.page-title {
  font-size: $text-3xl;
  font-weight: 600;
  margin: $space-2 0 $space-1;
}

/* ===== 相册网格 ===== */
.albums-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: $space-5;

  @media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-tablet) {
    grid-template-columns: repeat(3, 1fr);
  }

  @media (max-width: $bp-mobile) {
    grid-template-columns: repeat(2, 1fr);
    gap: $space-3;
  }
}

.album-card {
  cursor: pointer;
  padding: 0;
  overflow: hidden;
  transition: transform 0.35s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.35s cubic-bezier(0.4, 0, 0.2, 1);

  &:hover {
    transform: translateY(-4px);
    box-shadow: $shadow-lg;
  }
}

.album-cover {
  position: relative;
  aspect-ratio: 16 / 10;
  background: var(--bg-light);
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.6s cubic-bezier(0.4, 0, 0.2, 1);
  }

  .album-placeholder {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    color: var(--text-muted);
    background: var(--bg-light);
  }

  &:hover img {
    transform: scale(1.05);
  }
}

.album-overlay {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: $space-2 $space-3;
  background: linear-gradient(transparent, rgba(28, 25, 22, 0.7));
  display: flex;
  justify-content: flex-end;
}

.album-count {
  padding: 3px 10px;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  font-size: $text-xs;
  border-radius: $radius-full;
  backdrop-filter: blur(4px);
}

.album-info {
  padding: $space-4;
}

.album-name {
  font-size: $text-base;
  font-weight: 600;
  margin-bottom: 4px;
}

.album-desc {
  font-size: $text-sm;
  color: var(--text-muted);
  margin-bottom: $space-2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.album-actions {
  display: flex;
  gap: $space-1;
  justify-content: flex-end;
}

/* ===== 骨架 ===== */
.skeleton-album {
  aspect-ratio: 16 / 10;
  border-radius: $radius-md;
  background: linear-gradient(90deg, var(--bg-light) 25%, color-mix(in srgb, var(--bg-light) 84%, var(--text-muted)) 50%, var(--bg-light) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

</style>
