<template>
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
</template>

<script setup>
import { ref, watch } from 'vue'
import { notesApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import { useMediaStore } from '@/stores/media'
import { celebrateMascot } from '@/composables/useMascot'

const props = defineProps({
  mediaId: { type: [String, Number], required: true },
  note: { type: Object, default: null },
})
const emit = defineEmits(['update:note', 'go-media'])
const toast = useToast()
const mediaStore = useMediaStore()

const editingNote = ref(false)
const noteContent = ref('')
const selectedMood = ref('')
const noteTags = ref([])
const tagInput = ref('')
const saving = ref(false)
const moods = ['😊', '😂', '❤️', '🤔', '😮', '🎉']

function syncFromNote(target) {
  noteContent.value = target?.content || ''
  selectedMood.value = target?.mood || ''
  noteTags.value = [...(target?.tags || [])]
}

watch(() => props.note, (val) => syncFromNote(val), { immediate: true })

watch(() => props.mediaId, (id, oldId) => {
  if (id !== oldId) {
    editingNote.value = false
    tagInput.value = ''
  }
})

function cancelEditNote() {
  editingNote.value = false
  tagInput.value = ''
  syncFromNote(props.note)
}

// 添加标签：去空白、去重、限长
function addTag() {
  const t = tagInput.value.trim().replace(/^#/, '')
  if (t && !noteTags.value.includes(t) && noteTags.value.length < 10) {
    noteTags.value.push(t.slice(0, 20))
  }
  tagInput.value = ''
}

async function loadNote() {
  try {
    const fetched = await notesApi.findByMedia(props.mediaId)
    if (fetched) {
      emit('update:note', fetched)
      syncFromNote(fetched)
      return
    }
  } catch {
    /* 拉取失败按无备注重置 */
  }
  emit('update:note', null)
  syncFromNote(null)
}

async function saveNote() {
  try {
    saving.value = true
    await notesApi.upsert({
      mediaId: props.mediaId,
      content: noteContent.value,
      mood: selectedMood.value || null,
      tags: noteTags.value,
      // 保留已绑定的附加照片
      extraMediaIds: props.note?.extraMediaIds || [],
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
  emit('go-media', id)
}
</script>

<style scoped lang="scss">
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

@media (max-width: 640px) {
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
</style>
