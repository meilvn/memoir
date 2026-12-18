<template>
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
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
import { peopleApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  mediaId: { type: [String, Number], required: true },
})
const toast = useToast()

const mediaPeople = ref([])
const knownPeople = ref([])
const addingPerson = ref(false)
const personNameDraft = ref('')
const assigningPerson = ref(false)

async function loadMediaPeople() {
  try {
    mediaPeople.value = (await peopleApi.getMediaPeople(props.mediaId)) || []
  } catch {
    mediaPeople.value = []
  }
}

onMounted(loadMediaPeople)

watch(() => props.mediaId, (id, oldId) => {
  if (id && id !== oldId) loadMediaPeople()
})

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
  if (!props.mediaId || assigningPerson.value) return
  assigningPerson.value = true
  try {
    mediaPeople.value = await peopleApi.assignToMedia(props.mediaId, { personId })
    toast.success('已标记出镜家人')
  } catch (err) {
    toast.error(err?.message || '标记失败')
  } finally {
    assigningPerson.value = false
  }
}

async function submitAssignPerson() {
  const clean = personNameDraft.value.trim()
  if (!clean || !props.mediaId || assigningPerson.value) return
  assigningPerson.value = true
  try {
    mediaPeople.value = await peopleApi.assignToMedia(props.mediaId, { name: clean })
    personNameDraft.value = ''
    toast.success(`已标记「${clean}」`)
  } catch (err) {
    toast.error(err?.message || '标记失败')
  } finally {
    assigningPerson.value = false
  }
}

async function removeMediaPerson(personId) {
  if (!props.mediaId) return
  try {
    mediaPeople.value = await peopleApi.removeFromMedia(props.mediaId, personId)
    toast.success('已移除人物标记')
  } catch {
    toast.error('移除失败')
  }
}
</script>

<style scoped lang="scss">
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
</style>
