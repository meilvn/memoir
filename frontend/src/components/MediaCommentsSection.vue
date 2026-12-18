<template>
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
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
import { notesApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import { celebrateMascot } from '@/composables/useMascot'

const props = defineProps({
  mediaId: { type: [String, Number], required: true },
})
const authStore = useAuthStore()
const toast = useToast()

const comments = ref([])
const commentDraft = ref('')
const commentSubmitting = ref(false)

async function loadComments() {
  try {
    comments.value = (await notesApi.getComments(props.mediaId)) || []
  } catch {
    comments.value = []
  }
}

onMounted(loadComments)

watch(() => props.mediaId, (id, oldId) => {
  if (id && id !== oldId) loadComments()
})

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
  if (!text || commentSubmitting.value || !props.mediaId) return
  commentSubmitting.value = true
  try {
    const created = await notesApi.addComment(props.mediaId, text)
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
</script>

<style scoped lang="scss">
.comments-section {
  margin-top: $space-5;
  padding-top: $space-4;
  border-top: 1px solid var(--border);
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
</style>
