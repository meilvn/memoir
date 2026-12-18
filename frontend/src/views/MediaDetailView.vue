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
        <div class="people-section">
          <div class="people-header">
            <h3>出镜家人</h3>
            <button type="button" class="btn-link" @click="toggleAddPerson">
              {{ addingPerson ? '收起' : '+ 补标家人' }}
            </button>
          </div>
          <div v-if="mediaPeople.length" class="people-chips">
            <span v-for="p in mediaPeople" :key="p.id" class="person-chip">
              <router-link :to="`/people/${p.id}`" class="person-chip-link">
                <AppIcon name="user" :size="12" />
                {{ p.name || '未命名家人' }}
              </router-link>
              <button
                type="button"
                class="person-chip-x"
                title="移除此标记"
                @click="removeMediaPerson(p.id)"
              >
                ×
              </button>
            </span>
          </div>
          <p v-else class="people-empty">
            暂无出镜记录，可前往 <router-link to="/people">出镜家人</router-link> 自动识别或点击右上角补标
          </p>

          <form v-if="addingPerson" class="person-add-form" @submit.prevent="submitAssignPerson">
            <div v-if="knownPeople.length" class="known-suggestions">
              <button
                v-for="kp in knownPeople"
                :key="kp.id"
                type="button"
                class="suggest-pill"
                @click="assignExistingPerson(kp.id)"
              >
                + {{ kp.name }}
              </button>
            </div>
            <div class="person-input-row">
              <input
                v-model="personNameDraft"
                type="text"
                maxlength="32"
                placeholder="输入家人称呼（如：妈妈、宝宝）"
              />
              <button type="submit" class="btn btn-primary btn-xs" :disabled="!personNameDraft.trim() || assigningPerson">
                添加
              </button>
            </div>
          </form>
        </div>

        <div class="note-section">
          <div class="note-header">
            <h3>回忆备注</h3>
            <button v-if="!editingNote" class="btn btn-secondary" @click="editingNote = true">
              <AppIcon name="edit" :size="14" />
              {{ note ? '编辑备注' : '添加备注' }}
            </button>
            <button v-else class="btn btn-ghost" @click="cancelEditNote">取消</button>
          </div>

          <div v-if="editingNote" class="note-editor">
            <textarea v-model="noteContent" placeholder="写下你的感想..." rows="4"></textarea>

            <!-- 标签输入：回车/逗号添加，点 × 移除 -->
            <div class="tag-editor">
              <span v-for="(t, i) in noteTags" :key="t" class="tag-pill">
                #{{ t }}
                <button class="tag-pill-x" @click="noteTags.splice(i, 1)">×</button>
              </span>
              <input
                v-model="tagInput"
                class="tag-input"
                placeholder="添加标签后回车（如：春节、旅行）"
                @keydown.enter.prevent="addTag"
                @keydown.189.prevent="addTag"
                @keydown.,.prevent="addTag"
                @blur="addTag"
              />
            </div>

            <div class="note-meta">
              <div class="mood-selector">
                <span v-for="mood in moods" :key="mood" class="mood-option" :class="{ selected: selectedMood === mood }" @click="selectedMood = mood">
                  {{ mood }}
                </span>
              </div>
              <button class="btn btn-primary" @click="saveNote" :disabled="saving">
                {{ saving ? '保存中...' : '保存' }}
              </button>
            </div>
          </div>

          <div v-else-if="note" class="note-display">
            <p class="note-content">{{ note.content }}</p>
            <div class="note-tags" v-if="note.mood || note.tags?.length">
              <span v-if="note.mood" class="mood-tag">{{ note.mood }}</span>
              <span v-for="tag in note.tags" :key="tag" class="custom-tag">
                <AppIcon name="tag" :size="11" />{{ tag }}
              </span>
            </div>
            <div v-if="note.extraMedias?.length" class="story-extras">
              <p class="story-extras-title">同故事照片（共 {{ note.extraMedias.length + 1 }} 张）</p>
              <div class="story-extras-grid">
                <button
                  v-for="m in note.extraMedias"
                  :key="m.id"
                  class="story-extra"
                  @click="goMedia(m.id)"
                >
                  <img :src="mediaStore.getMediaUrl(m.thumbnailPath) || undefined" :alt="m.filename" />
                </button>
              </div>
            </div>
          </div>
          <div v-else class="no-note">
            <p>还没有备注，点击上方按钮添加吧~</p>
          </div>
        </div>

        <!-- 家人补充记忆（故事接龙） -->
        <div class="comments-section">
          <div class="comments-header">
            <h3>
              家人补充记忆
              <span v-if="comments.length" class="comments-count">{{ comments.length }}</span>
            </h3>
          </div>

          <div v-if="comments.length" class="comment-list">
            <article v-for="c in comments" :key="c.id" class="comment-item">
              <div class="comment-avatar" aria-hidden="true">
                {{ (c.author?.nickname || '家')[0] }}
              </div>
              <div class="comment-body">
                <div class="comment-meta">
                  <span class="comment-author">{{ c.author?.nickname || '家人' }}</span>
                  <span class="comment-time">{{ formatCommentTime(c.createdAt) }}</span>
                  <button
                    v-if="canDeleteComment(c)"
                    type="button"
                    class="comment-del"
                    title="删除留言"
                    @click="deleteComment(c.id)"
                  >
                    <AppIcon name="trash" :size="12" />
                  </button>
                </div>
                <p class="comment-text">{{ c.content }}</p>
              </div>
            </article>
          </div>
          <p v-else class="comments-empty">还没有家人补充，来写下你对这一刻的记忆吧~</p>

          <form class="comment-form" @submit.prevent="submitComment">
            <input
              v-model="commentDraft"
              type="text"
              maxlength="500"
              class="comment-input"
              placeholder="补充一句当天的趣事或回忆…"
              :disabled="commentSubmitting"
            />
            <button
              type="submit"
              class="btn btn-primary comment-submit"
              :disabled="!commentDraft.trim() || commentSubmitting"
            >
              {{ commentSubmitting ? '发送中' : '补充' }}
            </button>
          </form>
        </div>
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
import { notesApi, mediaApi, peopleApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import { useBreadcrumb } from '@/composables/useBreadcrumb'
import { celebrateMascot } from '@/composables/useMascot'
import { useFamilyMembers } from '@/composables/useFamilyMembers'
import FavoriteButton from '@/components/FavoriteButton.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import Lightbox from '@/components/Lightbox.vue'
import MediaMetadataModal from '@/components/MediaMetadataModal.vue'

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
const editingNote = ref(false)
const noteContent = ref('')
const selectedMood = ref('')
const noteTags = ref([])
const tagInput = ref('')
const saving = ref(false)
const comments = ref([])
const commentDraft = ref('')
const commentSubmitting = ref(false)
const mediaPeople = ref([])
const knownPeople = ref([])
const addingPerson = ref(false)
const personNameDraft = ref('')
const assigningPerson = ref(false)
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
      noteContent.value = description
    }
    editMetaOpen.value = false
    toast.success('已保存修改')
  } catch (err) {
    toast.error(err?.message || '更新失败')
  } finally {
    savingMeta.value = false
  }
}

const moods = ['😊', '😂', '❤️', '🤔', '😮', '🎉']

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
    editingNote.value = false
    loadMedia()
  }
})

async function loadMedia() {
  loading.value = true
  loadError.value = false
  try {
    media.value = await mediaApi.getOne(route.params.id)
    setCrumbTitle(formatDate(media.value?.takenAt) || media.value?.filename || '')
    await Promise.all([loadNote(), loadComments(), loadMediaPeople()])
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
    noteContent.value = note.value.content || ''
    selectedMood.value = note.value.mood || ''
    noteTags.value = [...(note.value.tags || [])]
  } catch {
    note.value = null
    noteContent.value = ''
    selectedMood.value = ''
    noteTags.value = []
  }
}

async function loadComments() {
  try {
    comments.value = (await notesApi.getComments(route.params.id)) || []
  } catch {
    comments.value = []
  }
}

async function loadMediaPeople() {
  try {
    mediaPeople.value = (await peopleApi.getMediaPeople(route.params.id)) || []
  } catch {
    mediaPeople.value = []
  }
}

async function toggleAddPerson() {
  addingPerson.value = !addingPerson.value
  if (addingPerson.value && !knownPeople.value.length) {
    try {
      const res = await peopleApi.list(false)
      knownPeople.value = (res?.people || []).filter((p) => p.name?.trim()).slice(0, 10)
    } catch {
      knownPeople.value = []
    }
  }
}

async function assignExistingPerson(personId) {
  if (!media.value || assigningPerson.value) return
  assigningPerson.value = true
  try {
    mediaPeople.value = await peopleApi.assignToMedia(media.value.id, { personId })
    toast.success('已标记出镜家人')
  } catch (err) {
    toast.error(err?.message || '标记失败')
  } finally {
    assigningPerson.value = false
  }
}

async function submitAssignPerson() {
  const clean = personNameDraft.value.trim()
  if (!clean || !media.value || assigningPerson.value) return
  assigningPerson.value = true
  try {
    mediaPeople.value = await peopleApi.assignToMedia(media.value.id, { name: clean })
    personNameDraft.value = ''
    toast.success(`已标记「${clean}」`)
  } catch (err) {
    toast.error(err?.message || '标记失败')
  } finally {
    assigningPerson.value = false
  }
}

async function removeMediaPerson(personId) {
  if (!media.value) return
  try {
    mediaPeople.value = await peopleApi.removeFromMedia(media.value.id, personId)
    toast.success('已移除人物标记')
  } catch {
    toast.error('移除失败')
  }
}

function canDeleteComment(c) {
  return authStore.user?.role === 'ADMIN' || c.userId === authStore.user?.id
}

function formatCommentTime(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
}

async function submitComment() {
  const text = commentDraft.value.trim()
  if (!text || commentSubmitting.value || !media.value) return
  commentSubmitting.value = true
  try {
    const created = await notesApi.addComment(media.value.id, text)
    comments.value.push(created)
    commentDraft.value = ''
    celebrateMascot('story')
    toast.success('已补充这条记忆')
  } catch (err) {
    toast.error(err?.message || '留言失败')
  } finally {
    commentSubmitting.value = false
  }
}

async function deleteComment(commentId) {
  try {
    await notesApi.removeComment(commentId)
    comments.value = comments.value.filter((c) => c.id !== commentId)
    toast.success('留言已删除')
  } catch (err) {
    toast.error(err?.message || '删除失败')
  }
}

function cancelEditNote() {
  editingNote.value = false
  tagInput.value = ''
  noteContent.value = note.value?.content || ''
  selectedMood.value = note.value?.mood || ''
  noteTags.value = [...(note.value?.tags || [])]
}

// 添加标签：去空白、去重、限长
function addTag() {
  const t = tagInput.value.trim().replace(/^#/, '')
  if (t && !noteTags.value.includes(t) && noteTags.value.length < 10) {
    noteTags.value.push(t.slice(0, 20))
  }
  tagInput.value = ''
}

async function saveNote() {
  try {
    saving.value = true
    await notesApi.upsert({
      mediaId: route.params.id,
      content: noteContent.value,
      mood: selectedMood.value || null,
      tags: noteTags.value,
      // 保留已绑定的附加照片
      extraMediaIds: note.value?.extraMediaIds || [],
    })
    toast.success('备注已保存')
    celebrateMascot('story')
    editingNote.value = false
    await loadNote()
  } catch (err) {
    toast.error('保存失败')
  } finally {
    saving.value = false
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

// 通过 fetch 取 blob 后用同源 blob URL 下载；fetch 失败时给出提示并兜底新开原图
async function saveRemoteFile(url, filename) {
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = resolveDownloadName(filename, url, blob.type)
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(blobUrl)
  } catch {
    toast.error('下载失败，已在新标签页打开原图')
    window.open(url, '_blank', 'noopener')
  }
}

// 优先用 media.filename，否则从签名地址路径推导，并在缺少扩展名时按 MIME 补上
function resolveDownloadName(filename, url, mimeType) {
  const name = String(filename || '').trim()
  if (name) return name
  let base = ''
  try {
    const u = new URL(url, window.location.href)
    const seg = u.pathname.split('/').filter(Boolean).pop() || ''
    base = decodeURIComponent(seg)
  } catch {
    base = 'download'
  }
  if (!base) base = 'download'
  if (!/\.[a-z0-9]{2,8}$/i.test(base)) {
    const extByMime = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'image/heic': '.heic',
      'video/mp4': '.mp4',
      'video/quicktime': '.mov',
      'video/webm': '.webm',
    }
    const ext = extByMime[(mimeType || '').toLowerCase().split(';')[0].trim()] || ''
    if (ext) base += ext
  }
  return base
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

.note-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: $space-3;

  h3 {
    font-size: $text-lg;
    font-weight: 600;
  }
}

.note-editor {
  textarea {
    width: 100%;
    padding: $space-3;
    border: 1px solid var(--border);
    border-radius: $radius-sm;
    resize: vertical;
    margin-bottom: $space-3;
    font-family: inherit;
    font-size: $text-base;
    line-height: 1.7;
    color: var(--text-primary);
    background: var(--bg-warm);

    &:focus {
      outline: none;
      border-color: var(--primary);
    }
  }
}

/* ===== 标签编辑器 ===== */
.tag-editor {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  padding: $space-2 $space-3;
  border: 1px dashed var(--border-strong);
  border-radius: $radius-sm;
  margin-bottom: $space-3;
  background: var(--bg-warm);
}

.tag-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px 3px 10px;
  background: $primary-soft;
  color: var(--primary);
  border-radius: $radius-full;
  font-size: $text-xs;
}

.tag-pill-x {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  border: none;
  border-radius: $radius-full;
  background: rgba(var(--primary-rgb), 0.16);
  color: var(--primary);
  font-size: 11px;
  line-height: 1;
  cursor: pointer;

  &:hover {
    background: var(--primary);
    color: #fff;
  }
}

.tag-input {
  flex: 1;
  min-width: 180px;
  border: none;
  background: none;
  outline: none;
  font-size: $text-sm;
  font-family: inherit;
  color: var(--text-primary);

  &::placeholder {
    color: var(--text-muted);
  }
}

.note-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.mood-selector {
  display: flex;
  gap: 8px;

  .mood-option {
    font-size: 1.5rem;
    cursor: pointer;
    opacity: 0.5;
    transition: $transition;

    &:hover, &.selected {
      opacity: 1;
      transform: scale(1.2);
    }
  }
}

.note-display {
  .note-content {
    font-size: 1rem;
    line-height: 1.8;
    color: var(--text-primary);
    white-space: pre-wrap;
    margin-bottom: 12px;
  }
}

.note-tags {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;

  .mood-tag {
    font-size: 1.2rem;
  }

  .custom-tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: $primary-soft;
    color: var(--primary);
    padding: 4px 12px;
    border-radius: $radius-full;
    font-size: $text-xs;
  }
}

.no-note {
  color: var(--text-muted);
  text-align: center;
  padding: 24px;
}

.story-extras {
  margin-top: $space-4;
  padding-top: $space-4;
  border-top: 1px solid var(--border);
}

.story-extras-title {
  margin: 0 0 $space-3;
  font-size: $text-sm;
  color: var(--text-muted);
}

.story-extras-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: $space-2;
}

.story-extra {
  padding: 0;
  border: 2px solid var(--border);
  border-radius: $radius-md;
  overflow: hidden;
  cursor: pointer;
  aspect-ratio: 1;
  background: var(--bg-light);
  transition: border-color 0.12s cubic-bezier(0.22, 1, 0.36, 1), transform 0.12s cubic-bezier(0.22, 1, 0.36, 1);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  &:hover {
    border-color: var(--primary);
    transform: scale(1.03);
  }
}

.comments-section {
  margin-top: $space-5;
  padding-top: $space-4;
  border-top: 1px solid var(--border);
}

.people-section {
  margin-top: $space-4;
  padding-top: $space-4;
  border-top: 1px solid var(--border);
}

.people-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: $space-2;

  h3 {
    font-size: $text-base;
    font-weight: 600;
  }

  .btn-link {
    background: transparent;
    color: var(--primary-text);
    font-size: $text-xs;
    font-weight: 500;
  }
}

.people-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.person-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: $radius-full;
  background: $primary-soft;
  color: var(--primary-text);
  font-size: $text-xs;
}

.person-chip-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: inherit;
  font-weight: 500;
}

.person-chip-x {
  background: transparent;
  color: inherit;
  opacity: 0.65;
  font-size: 14px;
  line-height: 1;
  padding: 0 2px;

  &:hover {
    opacity: 1;
  }
}

.people-empty {
  font-size: $text-xs;
  color: var(--text-muted);
}

.person-add-form {
  margin-top: $space-3;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.known-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.suggest-pill {
  padding: 3px 9px;
  border-radius: $radius-full;
  border: 1px solid var(--border);
  background: var(--bg-light);
  color: var(--text-secondary);
  font-size: 11px;

  &:hover {
    border-color: var(--primary);
    color: var(--primary-text);
  }
}

.person-input-row {
  display: flex;
  gap: 8px;

  input {
    flex: 1;
    min-width: 0;
    padding: 7px 10px;
    border-radius: $radius-sm;
    border: 1px solid var(--border);
    background: var(--bg-light);
    color: var(--text-primary);
    font-size: $text-xs;
  }

  .btn-xs {
    padding: 6px 12px;
    font-size: $text-xs;
  }
}

.comments-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: $space-3;

  h3 {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: $text-base;
    font-weight: 600;
  }
}

.comments-count {
  font-size: $text-xs;
  font-weight: 500;
  padding: 1px 7px;
  border-radius: $radius-full;
  background: $primary-soft;
  color: var(--primary-text);
}

.comment-list {
  display: flex;
  flex-direction: column;
  gap: $space-3;
  margin-bottom: $space-3;
}

.comment-item {
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  border-radius: $radius-md;
  background: var(--bg-light);
}

.comment-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--primary) 16%, var(--bg-card));
  color: var(--primary);
  font-size: $text-xs;
  font-weight: 600;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.comment-body {
  flex: 1;
  min-width: 0;
}

.comment-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: $text-xs;
  margin-bottom: 3px;
}

.comment-author {
  font-weight: 600;
  color: var(--text-primary);
}

.comment-time {
  color: var(--text-muted);
  margin-right: auto;
}

.comment-del {
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  padding: 2px;
  border-radius: 4px;

  &:hover {
    color: var(--danger);
    background: rgba(180, 50, 40, 0.08);
  }
}

.comment-text {
  font-size: $text-sm;
  line-height: 1.6;
  color: var(--text-primary);
  word-break: break-word;
}

.comments-empty {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-bottom: $space-3;
}

.comment-form {
  display: flex;
  gap: 8px;
}

.comment-input {
  flex: 1;
  min-width: 0;
  padding: 8px 12px;
  border-radius: $radius-md;
  border: 1px solid var(--border);
  background: var(--bg-light);
  color: var(--text-primary);
  font-size: $text-sm;

  &:focus {
    outline: none;
    border-color: var(--primary);
  }
}

.comment-submit {
  padding: 8px 14px;
  font-size: $text-sm;
  flex-shrink: 0;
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

  .note-meta {
    flex-direction: column;
    align-items: stretch;
    gap: $space-3;
  }

  .mood-selector {
    flex-wrap: wrap;
  }

  .note-editor .btn,
  .note-meta .btn {
    width: 100%;
    justify-content: center;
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
