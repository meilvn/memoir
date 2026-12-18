<template>
  <div class="media-detail-page">
    <!-- 首屏加载骨架，避免白屏闪烁 -->
    <div v-if="loading && !media" class="detail-layout" aria-busy="true" aria-label="加载回忆详情">
      <div class="skeleton detail-stage-skeleton" />
      <div class="detail-panel detail-panel-skeleton">
        <div class="skeleton sk-line sk-xs" />
        <div class="skeleton sk-line sk-lg" />
        <div class="skeleton sk-line sk-sm" />
        <div class="sk-pills">
          <div class="skeleton sk-pill" />
          <div class="skeleton sk-pill" />
          <div class="skeleton sk-pill" />
        </div>
        <div class="skeleton sk-block" />
      </div>
    </div>

    <!-- 加载失败兜底 -->
    <div v-else-if="loadError && !media" class="empty-state">
      <div class="empty-icon"><AppIcon name="image" :size="26" /></div>
      <p>回忆加载失败，可能已被删除或网络异常</p>
      <div class="error-actions">
        <button class="btn btn-primary" @click="loadMedia">重新加载</button>
        <router-link to="/gallery" class="btn btn-secondary">返回画廊</router-link>
      </div>
    </div>

    <div v-else-if="media" class="detail-layout" :class="{ 'is-switching': loading }">
      <!-- 左：大图沉浸区（大屏分栏；窄屏回退堆叠） -->
      <section class="detail-stage" :class="{ 'is-video': media.mediaType === 'VIDEO' }">
        <img
          v-if="media.mediaType === 'PHOTO'"
          :src="mediaStore.bestThumbUrl(media) || undefined"
          :alt="media.filename"
          @click="openLightbox"
        />
        <video
          v-else
          :src="mediaStore.getMediaUrl(media.originalPath)"
          controls
          autoplay
        ></video>

        <button class="stage-nav prev" :disabled="!hasPrev" title="上一张 (←)" aria-label="上一张" @click="goPrev">‹</button>
        <button class="stage-nav next" :disabled="!hasNext" title="下一张 (→)" aria-label="下一张" @click="goNext">›</button>

        <div class="stage-footer">
          <span v-if="media.mediaType === 'PHOTO'" class="stage-meta">{{ media.filename }}</span>
          <button class="stage-zoom" title="灯箱全屏查看" aria-label="灯箱全屏查看" @click="openLightbox">⤢</button>
        </div>
      </section>

      <!-- 右：信息固定栏 -->
      <aside class="detail-panel">
        <div class="info-header">
          <div>
            <p class="eyebrow">
              <AppIcon :name="media.mediaType === 'VIDEO' ? 'film' : 'image'" :size="13" />
              {{ media.mediaType === 'VIDEO' ? '视频' : '照片' }}
            </p>
            <h1 class="serif">{{ formatDate(media.takenAt) }}</h1>
            <div class="media-sub-row">
              <span v-if="uploader" class="author-pill" :title="`由 ${uploader.name} 记录`">
                <span class="author-avatar">
                  <img v-if="uploader.avatarUrl" :src="uploader.avatarUrl" :alt="uploader.name" />
                  <template v-else>{{ uploader.initial }}</template>
                </span>
                <span>{{ uploader.name }}</span>
              </span>
              <span class="media-date">{{ media.filename }}</span>
            </div>
            <div class="meta-bar">
              <router-link
                v-if="media.location?.city"
                :to="{
                  name: 'TravelCity',
                  params: { city: media.location.city },
                  query: media.location?.district ? { district: media.location.district } : undefined,
                }"
                class="location-pill"
              >
                <AppIcon name="pin" :size="12" />
                <span>
                  {{ media.location.city }}<template v-if="media.location?.district"> · {{ media.location.district }}</template>
                </span>
              </router-link>
              <button
                v-if="canEditMetadata"
                type="button"
                class="meta-edit-link"
                @click="editMetaOpen = true"
              >
                <AppIcon name="calendar" :size="12" />
                <span>{{ media.location?.city ? '修正时间/地点' : '补录时间/地点' }}</span>
              </button>
            </div>
          </div>
          <div class="info-side">
            <button class="btn btn-ghost download-btn" title="下载原图" @click="downloadMedia">
              <AppIcon name="download" :size="15" />
            </button>
            <button class="btn btn-ghost copy-btn" title="复制链接" @click="copyLink">
              <AppIcon name="copy" :size="15" />
            </button>
            <button class="btn btn-ghost danger" title="删除" @click="confirmDelete">
              <AppIcon name="trash" :size="15" />
            </button>
            <FavoriteButton v-model="media.isFavorite" :media-id="media.id" variant="bar" />
          </div>
        </div>

        <!-- 本地 AI 识别结果（图片不进远程 LLM） -->
        <div class="ai-section">
          <div class="ai-header">
            <h3 class="section-title">AI 识别</h3>
            <button
              v-if="tagStatus === 'FAILED'"
              class="btn btn-ghost"
              :disabled="retagging"
              @click="retryTag"
            >
              {{ retagging ? '提交中…' : '重试识别' }}
            </button>
          </div>

          <p v-if="tagStatus === 'PENDING'" class="ai-hint">正在本地识别中…</p>
          <p v-else-if="tagStatus === 'FAILED'" class="ai-hint">识别失败，可点击重试。</p>

          <template v-else-if="tagStatus === 'DONE'">
            <div v-if="media.aiTags?.length" class="ai-tags">
              <span v-for="t in media.aiTags" :key="t" class="ai-tag">{{ t }}</span>
            </div>
            <div v-if="aiFields.length" class="ai-grid">
              <div v-for="f in aiFields" :key="f.label" class="ai-item">
                <span class="ai-label">{{ f.label }}</span>
                <span class="ai-value">{{ f.value }}</span>
              </div>
            </div>
            <p v-if="!media.aiTags?.length && !aiFields.length" class="ai-hint">未提取到有效信息。</p>
          </template>
        </div>

        <!-- 出镜家人（自动识别 + 手动补标兜底） -->
        <MediaPeopleSection :media-id="media.id" />

        <MediaNoteSection
          :media-id="media.id"
          :note="note"
          @update:note="note = $event"
          @go-media="goMedia"
        />

        <!-- 家人补充记忆（故事接龙） -->
        <MediaCommentsSection :media-id="media.id" />
      </aside>
    </div>

    <Lightbox
      v-model="lightboxOpen"
      v-model:index="lightboxIndex"
      :items="lightboxItems"
      @close="lightboxOpen = false"
      @favorite-change="onFavChange"
    />

    <ConfirmDialog
      v-model="deleteOpen"
      title="移入回收站"
      message="确定将这条回忆移入回收站吗？30 天内可随时恢复。"
      confirm-text="移入回收站"
      @confirm="executeDelete"
    />

    <MediaMetadataModal
      v-model="editMetaOpen"
      :count="1"
      :initial-date="media?.takenAt"
      :initial-city="media?.location?.city || ''"
      :initial-district="media?.location?.district || ''"
      :initial-country="media?.location?.country || ''"
      :initial-description="note?.content || ''"
      show-description
      :saving="savingMeta"
      @save="handleSaveMetadata"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useMediaStore } from '@/stores/media'
import { useAuthStore } from '@/stores/auth'
import { notesApi, mediaApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import { useBreadcrumb } from '@/composables/useBreadcrumb'
import { useFamilyMembers } from '@/composables/useFamilyMembers'
import { saveRemoteFile } from '@/composables/useFileDownload'
import FavoriteButton from '@/components/FavoriteButton.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import Lightbox from '@/components/Lightbox.vue'
import MediaMetadataModal from '@/components/MediaMetadataModal.vue'
import MediaPeopleSection from '@/components/MediaPeopleSection.vue'
import MediaNoteSection from '@/components/MediaNoteSection.vue'
import MediaCommentsSection from '@/components/MediaCommentsSection.vue'

const route = useRoute()
const router = useRouter()
const mediaStore = useMediaStore()
const authStore = useAuthStore()
const toast = useToast()
const { setCrumbTitle } = useBreadcrumb()
const { ensureLoaded: ensureFamilyMembers, getAuthor } = useFamilyMembers()

const uploader = computed(() => getAuthor(media.value?.uploadedBy, media.value?.uploader))

const media = ref(null)
const loading = ref(true)
const loadError = ref(false)
const note = ref(null)
const deleteOpen = ref(false)
const editMetaOpen = ref(false)
const savingMeta = ref(false)
const lightboxOpen = ref(false)
const lightboxIndex = ref(0)

const canEditMetadata = computed(() => {
  if (!media.value || !authStore.user) return false
  return authStore.isAdmin || media.value.uploadedBy === authStore.user.id
})

async function handleSaveMetadata(payload) {
  if (!media.value || savingMeta.value) return
  savingMeta.value = true
  try {
    const { description, ...metaPayload } = payload
    const updated = await mediaApi.updateMetadata(media.value.id, metaPayload)
    if (updated) {
      media.value = { ...media.value, ...updated }
    }
    // 描述同步到回忆备注，原有心情/标签/同故事照片保持不变
    if (description !== undefined && description !== (note.value?.content || '').trim()) {
      const saved = await notesApi.upsert({
        mediaId: media.value.id,
        content: description,
        mood: note.value?.mood || null,
        tags: note.value?.tags || [],
        extraMediaIds: note.value?.extraMediaIds || [],
      })
      note.value = saved ? { ...saved, extraMedias: note.value?.extraMedias || [] } : note.value
    }
    editMetaOpen.value = false
    toast.success('已保存修改')
  } catch (err) {
    toast.error(err?.message || '更新失败')
  } finally {
    savingMeta.value = false
  }
}

// 场景分类 / 情绪：兼容 pyimgtag 英文枚举与 Ollama 中文输出
const CAT_LABELS = {
  indoor_home: '居家室内',
  indoor_work: '居家工作',
  outdoor_leisure: '户外休闲',
  outdoor_travel: '户外旅行',
  transport: '交通',
  other: '其他',
}
const TONE_LABELS = {
  positive: '积极',
  neutral: '平和',
  negative: '低落',
  mixed: '复杂',
}

const retagging = ref(false)

// 历史媒体可能没有 tag_status，空值按可重试处理
const tagStatus = computed(() => media.value?.tagStatus || 'FAILED')

const aiFields = computed(() => {
  const m = media.value
  if (!m) return []
  const loc = m.location || {}
  const fields = []
  if (m.sceneSummary) fields.push({ label: '场景', value: m.sceneSummary })
  if (m.sceneCategory) fields.push({ label: '分类', value: CAT_LABELS[m.sceneCategory] || m.sceneCategory })
  if (m.emotionalTone) fields.push({ label: '情绪', value: TONE_LABELS[m.emotionalTone] || m.emotionalTone })
  if (loc.city || loc.country) fields.push({ label: '地点', value: [loc.country, loc.city].filter(Boolean).join(' ') })
  return fields
})

async function retryTag() {
  if (!media.value) return
  retagging.value = true
  try {
    await mediaApi.retag(media.value.id)
    toast.success('已重新提交识别')
    await loadMedia()
  } catch {
    toast.error('重试失败')
  } finally {
    retagging.value = false
  }
}

function onKeydown(e) {
  if (lightboxOpen.value || deleteOpen.value) return
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'VIDEO' || e.target?.isContentEditable) return
  if (e.key === 'ArrowLeft' && hasPrev.value) {
    e.preventDefault()
    goPrev()
  } else if (e.key === 'ArrowRight' && hasNext.value) {
    e.preventDefault()
    goNext()
  }
}

onMounted(() => {
  ensureFamilyMembers()
  loadMedia()
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})

// 同故事照片在详情页内部切换：不整页跳转、不滚顶，原地换图
watch(() => route.params.id, (id, oldId) => {
  if (id && id !== oldId) {
    loadMedia()
  }
})

async function loadMedia() {
  loading.value = true
  loadError.value = false
  try {
    media.value = await mediaApi.getOne(route.params.id)
    setCrumbTitle(formatDate(media.value?.takenAt) || media.value?.filename || '')
    await loadNote()
  } catch {
    loadError.value = true
    if (!media.value) toast.error('加载回忆详情失败')
  } finally {
    loading.value = false
  }
}

async function loadNote() {
  try {
    note.value = await notesApi.findByMedia(route.params.id)
  } catch {
    note.value = null
  }
}

function goMedia(id) {
  router.push(`/media/${id}`)
}

// 灯箱列表：复用画廊已加载列表（可左右浏览）；直接进详情时退化为单张
const lightboxItems = computed(() => {
  const list = mediaStore.items
  if (media.value && list.some((m) => m.id === media.value.id)) return list
  return media.value ? [media.value] : []
})
const currentIndex = computed(() => lightboxItems.value.findIndex((m) => m.id === media.value?.id))
const hasPrev = computed(() => currentIndex.value > 0)
const hasNext = computed(() => currentIndex.value >= 0 && currentIndex.value < lightboxItems.value.length - 1)

function openLightbox() {
  lightboxIndex.value = Math.max(0, currentIndex.value)
  lightboxOpen.value = true
}

function goPrev() {
  if (hasPrev.value) router.push(`/media/${lightboxItems.value[currentIndex.value - 1].id}`)
}

function goNext() {
  if (hasNext.value) router.push(`/media/${lightboxItems.value[currentIndex.value + 1].id}`)
}

function onFavChange({ isFavorite }) {
  if (media.value) media.value.isFavorite = isFavorite
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

async function downloadMedia() {
  if (!media.value) return
  let url = mediaStore.getMediaUrl(media.value.originalPath)
  if (!url) {
    await mediaStore.prefetchUrls([media.value], ['originalPath'])
    url = mediaStore.getMediaUrl(media.value.originalPath)
  }
  if (!url) {
    toast.error('原图地址还没准备好，请稍后重试')
    return
  }
  await saveRemoteFile(url, media.value.filename)
}

function copyLink() {
  if (!media.value) return
  const url = `${window.location.origin}/media/${media.value.id}`
  navigator.clipboard.writeText(url).then(() => {
    toast.success('链接已复制到剪贴板')
  }).catch(() => {
    toast.error('复制失败，请手动复制地址栏链接')
  })
}

function confirmDelete() {
  deleteOpen.value = true
}

async function executeDelete() {
  if (!media.value) return
  try {
    await mediaStore.removeMedia(media.value.id)
    toast.success('已移入回收站（30 天内可恢复）')
    router.push('/gallery')
  } catch {
    toast.error('删除失败')
  }
}
</script>

<style scoped lang="scss">
.media-detail-page {
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 0 $space-8;
}

.detail-layout {
  display: grid;
  grid-template-columns: 1fr 380px;
  gap: $space-5;
  align-items: start;
  transition: opacity 0.18s $ease-out;

  &.is-switching {
    opacity: 0.72;
  }
}

.detail-stage-skeleton {
  min-height: 460px;
  border-radius: $radius-lg;
}

.detail-panel-skeleton {
  min-height: 360px;
  gap: $space-3;
}

.sk-line {
  height: 16px;
  border-radius: $radius-sm;
  &.sk-xs { width: 64px; height: 12px; }
  &.sk-lg { width: 68%; height: 28px; }
  &.sk-sm { width: 48%; height: 14px; }
}

.sk-pills {
  display: flex;
  gap: 8px;
  margin: $space-2 0;
}

.sk-pill {
  width: 62px;
  height: 24px;
  border-radius: $radius-full;
}

.sk-block {
  height: 120px;
  border-radius: $radius-md;
  margin-top: $space-2;
}

.error-actions {
  display: flex;
  justify-content: center;
  gap: $space-3;
}

/* 左：大图沉浸区 */
.detail-stage {
  position: relative;
  border-radius: $radius-lg;
  overflow: hidden;
  background: #181512;
  box-shadow: $shadow-lg;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 420px;

  img, video {
    width: 100%;
    max-height: 72vh;
    object-fit: contain;
    display: block;
  }
}

.stage-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 42px;
  height: 42px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(0, 0, 0, 0.35);
  color: #fff;
  font-size: 22px;
  display: grid;
  place-items: center;
  cursor: pointer;
  z-index: 2;

  &:disabled { opacity: 0.3; cursor: default; }
  &.prev { left: 18px; }
  &.next { right: 18px; }
}

.stage-footer {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  padding: $space-4 $space-5;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.55));
  color: #fff;
  pointer-events: none;

  /* 视频模式下把放大按钮移到右上角，避免遮挡原生播放控制条 */
  .is-video & {
    top: 0;
    bottom: auto;
    justify-content: flex-end;
    background: none;
    padding: $space-3 $space-4;
  }
}

.stage-meta {
  font-size: $text-xs;
  opacity: 0.9;
  word-break: break-all;
}

.stage-zoom {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.3);
  background: rgba(0, 0, 0, 0.3);
  color: #fff;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  pointer-events: auto;
}

/* 右：信息固定栏 */
.detail-panel {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: $radius-lg;
  padding: $space-5;
  box-shadow: $shadow-sm;
  display: flex;
  flex-direction: column;
  gap: $space-5;
  max-height: 72vh;
  overflow-y: auto;
}

.info-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $space-3;

  h1 {
    font-size: $text-xl;
    font-weight: 600;
    line-height: 1.3;
    white-space: nowrap;
  }

  .media-sub-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 6px;
  }

  .author-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 8px 2px 3px;
    border-radius: $radius-full;
    background: var(--bg-light);
    color: var(--text-secondary);
    font-size: $text-xs;
    font-weight: 500;
  }

  .author-avatar {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--primary);
    color: #fff;
    font-size: 10px;
    font-weight: 600;
    display: grid;
    place-items: center;
    overflow: hidden;
    flex-shrink: 0;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
  }

  .media-date {
    display: block;
    color: var(--text-muted);
    font-size: $text-xs;
    letter-spacing: 0.04em;
    word-break: break-all;
  }
}

.info-side {
  display: flex;
  align-items: center;
  gap: $space-1;
  flex-shrink: 0;

  .btn-ghost {
    padding: 7px 8px;
  }

  .download-btn {
    color: var(--text-muted);

    &:hover {
      color: var(--primary);
      background: $primary-soft;
    }
  }

  .copy-btn {
    color: var(--text-muted);

    &:hover {
      color: var(--primary);
      background: $primary-soft;
    }
  }

  .danger {
    color: var(--text-muted);

    &:hover {
      color: var(--error);
      background: rgba(var(--error-rgb), 0.08);
    }
  }
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: $text-xs;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--primary);
  margin-bottom: $space-2;
}

/* ===== AI 识别区块 ===== */
.ai-section {
  .ai-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: $space-3;

    .section-title {
      font-size: $text-sm;
      font-weight: 600;
      color: var(--text-secondary);
      letter-spacing: 0.04em;
    }
  }

  .ai-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: $space-3;
  }

  .ai-tag {
    display: inline-flex;
    align-items: center;
    padding: 3px 10px;
    background: $primary-soft;
    color: var(--primary);
    border-radius: $radius-full;
    font-size: $text-xs;
  }

  .ai-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: $space-3;
  }

  .ai-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .ai-label {
    font-size: $text-xs;
    color: var(--text-muted);
    letter-spacing: 0.04em;
  }

  .ai-value {
    font-size: $text-sm;
    color: var(--text-primary);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .ai-hint {
    color: var(--text-muted);
    font-size: $text-sm;
  }
}

/* ===== 一屏模式：整页不滚，只有右侧信息栏内滚 ===== */
/* 媒体条件需与 global.scss 中 .app-wrapper.is-fit-viewport 保持一致；
   宽或高不够时两边都不生效，自动回退到下面的常规整页滚动 */
@media (min-width: 1025px) and (min-height: 640px) {
  .media-detail-page {
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    display: flex;
    flex-direction: column;
    padding-bottom: 0;
  }

  .detail-layout {
    flex: 1 1 auto;
    min-height: 0;
    align-items: stretch;
    /* 唯一的行撑满可用高度，子项才有确定高度可分 */
    grid-template-rows: minmax(0, 1fr);
  }

  .detail-stage {
    height: 100%;
    min-height: 0;

    img,
    video {
      max-height: 100%;
    }
  }

  .detail-stage-skeleton {
    height: 100%;
    min-height: 0;
  }

  .detail-panel {
    /* 内容短时按内容高度收着，长了才在卡片内部滚动 */
    align-self: start;
    max-height: 100%;
    min-height: 0;
  }
}

/* 宽度够但高度太矮（如 1024×600 小窗）：一屏模式不生效，
   此时也取消右栏的独立滚动，统一交给整页滚动，仍然只有一个滚动条 */
@media (min-width: 1025px) and (max-height: 639px) {
  .detail-panel {
    max-height: none;
    overflow-y: visible;
  }
}

/* ===== 平板及以下：回退上下堆叠 ===== */
@media (max-width: 1024px) {
  .detail-layout {
    grid-template-columns: 1fr;
    gap: $space-4;
  }

  .detail-panel {
    max-height: none;
    overflow-y: visible;
  }
}

/* ===== 移动端适配 ===== */
@media (max-width: 640px) {
  .media-detail-page {
    padding: $space-4 $space-3 $space-6;
  }

  .detail-stage {
    min-height: 260px;
    border-radius: $radius-md;

    img,
    video {
      max-height: 45vh;
    }
  }

  .detail-panel {
    padding: $space-4;
  }

  /* 日期标题与操作按钮上下排布 */
  .info-header {
    flex-direction: column;
    gap: $space-3;

    h1 {
      font-size: $text-xl;
    }
  }

  .info-side {
    flex-wrap: wrap;
    gap: $space-2;
  }

}

.meta-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.location-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: $radius-full;
  background: $primary-soft;
  color: var(--primary-text);
  font-size: $text-xs;
  font-weight: 500;
  border: 1px solid rgba(var(--primary-rgb), 0.2);

  &:hover {
    background: var(--primary);
    color: #fff;
  }
}

.meta-edit-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: $radius-full;
  border: 1px dashed var(--border-strong);
  background: transparent;
  color: var(--text-secondary);
  font-size: $text-xs;

  &:hover {
    border-color: var(--primary);
    color: var(--primary-text);
  }
}
</style>
