<template>
  <div class="person-detail-page">
    <div v-if="loading" class="detail-loading">
      <SkeletonCard variant="default" height="120px" />
      <div class="photo-grid">
        <SkeletonCard v-for="n in 6" :key="n" variant="media" />
      </div>
    </div>

    <template v-else-if="person">
      <header class="person-head card">
        <PersonAvatar :cover-path="person.coverPath" :box="person.coverBox" :name="person.name" :size="88" />
        <div class="head-meta">
          <div v-if="!editingName" class="name-row">
            <h1 class="serif">{{ person.name || '未命名家人' }}</h1>
            <button type="button" class="edit-btn" title="修改称呼" @click="startRename">
              <AppIcon name="edit" :size="15" />
            </button>
          </div>
          <form v-else class="rename-form" @submit.prevent="saveRename">
            <input v-model="nameDraft" type="text" maxlength="32" placeholder="输入称呼" autofocus />
            <button type="submit" class="btn btn-primary">保存</button>
            <button type="button" class="btn btn-ghost" @click="editingName = false">取消</button>
          </form>
          <p class="head-sub">共出镜 {{ items.length }} 张家庭回忆</p>
        </div>

        <div class="head-actions">
          <router-link
            v-if="items.length"
            :to="{ path: '/slideshow', query: { source: 'person', personId: person.id } }"
            class="btn btn-primary"
          >
            <AppIcon name="tv" :size="14" />电视放映
          </router-link>
          <router-link
            v-if="items.length"
            :to="{ path: '/gallery', query: { personId: person.id, personName: person.name || '未命名家人' } }"
            class="btn btn-secondary"
          >
            在画廊查看
          </router-link>
        </div>
      </header>

      <section v-if="items.length" class="photo-grid">
        <article
          v-for="(m, idx) in items"
          :key="m.id"
          class="photo-card"
          @click="openLightbox(idx)"
        >
          <img :src="mediaStore.thumbUrl(m, 's400')" :alt="m.filename" decoding="async" />
          <div class="photo-foot">
            <span>{{ formatDate(m.takenAt) }}</span>
            <router-link :to="`/media/${m.id}`" class="detail-link" @click.stop>详情</router-link>
          </div>
        </article>
      </section>

      <div v-else class="empty-box card">
        <p>该人物名下暂时没有照片</p>
        <router-link to="/people" class="btn btn-secondary">返回人物墙</router-link>
      </div>
    </template>

    <Lightbox
      v-model="lightboxOpen"
      v-model:index="lightboxIndex"
      :items="items"
      @close="lightboxOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useToast } from 'vue-toastification'
import { peopleApi } from '@/api'
import { useMediaStore } from '@/stores/media'
import { useBreadcrumb } from '@/composables/useBreadcrumb'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'
import AppIcon from '@/components/AppIcon.vue'
import PersonAvatar from '@/components/PersonAvatar.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import Lightbox from '@/components/Lightbox.vue'

const route = useRoute()
const toast = useToast()
const mediaStore = useMediaStore()
const { setCrumbTitle } = useBreadcrumb()

const loading = ref(true)
const person = ref(null)
const items = ref([])
const editingName = ref(false)
const nameDraft = ref('')
const lightboxOpen = ref(false)
const lightboxIndex = ref(0)

function formatDate(dStr) {
  if (!dStr) return ''
  const d = new Date(dStr)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

async function loadDetail() {
  loading.value = true
  try {
    const res = await peopleApi.getOne(route.params.id)
    person.value = res?.person || null
    items.value = res?.items || []
    setCrumbTitle(person.value?.name || '未命名家人')

    const paths = []
    if (person.value?.coverPath) paths.push(person.value.coverPath)
    for (const m of items.value) {
      if (m.thumbnails?.s400) paths.push(m.thumbnails.s400)
      if (m.thumbnailPath) paths.push(m.thumbnailPath)
      if (m.originalPath) paths.push(m.originalPath)
    }
    if (paths.length) await prefetchSignedUrls([...new Set(paths)])
  } catch {
    toast.error('加载家人相册失败')
    person.value = null
  } finally {
    loading.value = false
  }
}

function startRename() {
  nameDraft.value = person.value?.name || ''
  editingName.value = true
}

async function saveRename() {
  const clean = nameDraft.value.trim()
  if (!clean || !person.value) return
  try {
    await peopleApi.update(person.value.id, { name: clean })
    person.value.name = clean
    setCrumbTitle(clean)
    editingName.value = false
    toast.success('称呼已更新')
  } catch {
    toast.error('更新失败')
  }
}

function openLightbox(idx) {
  lightboxIndex.value = idx
  lightboxOpen.value = true
}

watch(() => route.params.id, () => {
  if (route.name === 'PersonDetail') loadDetail()
})

onMounted(loadDetail)
</script>

<style scoped lang="scss">
.person-detail-page {
  max-width: 1080px;
  margin: 0 auto;
  padding-bottom: $space-8;
}

.detail-loading {
  display: flex;
  flex-direction: column;
  gap: $space-5;
}

.person-head {
  display: flex;
  align-items: center;
  gap: $space-5;
  flex-wrap: wrap;
  padding: $space-5;
  margin-bottom: $space-5;
  cursor: default;
}

.head-meta {
  flex: 1;
  min-width: 200px;
}

.name-row {
  display: flex;
  align-items: center;
  gap: 10px;

  h1 {
    font-size: $text-2xl;
    font-weight: 600;
  }
}

.edit-btn {
  width: 30px;
  height: 30px;
  border-radius: $radius-sm;
  background: var(--bg-light);
  color: var(--text-secondary);
  display: grid;
  place-items: center;

  &:hover {
    color: var(--primary);
  }
}

.rename-form {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  input {
    padding: 7px 12px;
    border-radius: $radius-sm;
    border: 1px solid var(--primary);
    background: var(--bg-light);
    color: var(--text-primary);
    font-size: $text-sm;
  }
}

.head-sub {
  margin-top: 4px;
  font-size: $text-sm;
  color: var(--text-muted);
}

.head-actions {
  display: flex;
  gap: $space-2;
  flex-wrap: wrap;
}

.photo-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: $space-4;
}

.photo-card {
  border-radius: $radius-md;
  overflow: hidden;
  border: 1px solid var(--border);
  background: var(--bg-card);
  cursor: pointer;
  transition: transform 0.2s $ease-out, border-color 0.2s $ease-out;

  &:hover {
    transform: translateY(-2px);
    border-color: var(--primary);
  }

  img {
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    display: block;
  }
}

.photo-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  font-size: $text-xs;
  color: var(--text-muted);
}

.detail-link {
  color: var(--primary-text);
  font-weight: 500;
}

.empty-box {
  padding: $space-6;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $space-3;
}
</style>
