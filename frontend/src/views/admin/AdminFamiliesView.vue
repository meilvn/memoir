<template>
  <div class="admin-page">
    <header class="page-head">
      <p class="eyebrow">Families</p>
      <h1 class="page-title serif">家庭组管理</h1>
      <p class="page-desc">成员仅能看到同组上传的照片；未入组的用户只能看到自己上传的内容。</p>
    </header>

    <div class="admin-card card">
      <div class="table-header">
        <h2>家庭组</h2>
        <button class="btn btn-primary" @click="openCreate">
          <AppIcon name="plus" :size="15" />
          新建家庭组
        </button>
      </div>

      <div v-if="loading" class="empty-row">加载中...</div>
      <div v-else-if="!families.length" class="empty-row">还没有家庭组</div>

      <div v-else class="family-list">
        <article v-for="f in families" :key="f.id" class="family-item">
          <div class="family-head">
            <div class="family-meta">
              <strong class="family-name">{{ f.name }}</strong>
              <span class="family-count">{{ f.memberCount }} 名成员</span>
            </div>
            <div class="family-actions">
              <button class="action-btn" @click="toggleExpand(f)">
                <AppIcon name="chevronDown" :size="14" :class="{ rotated: expanded === f.id }" />
                <span>{{ expanded === f.id ? '收起' : '成员' }}</span>
              </button>
              <button class="action-btn" @click="openAddMember(f)">
                <AppIcon name="plus" :size="14" />
                <span>加人</span>
              </button>
              <button class="action-btn danger" @click="askDelete(f)">
                <AppIcon name="trash" :size="14" />
                <span>解散</span>
              </button>
            </div>
          </div>

          <div v-if="expanded === f.id" class="member-panel">
            <div v-if="membersLoading" class="empty-row">加载成员中...</div>
            <div v-else-if="!members.length" class="empty-row">该组还没有成员</div>
            <ul v-else class="member-list">
              <li v-for="m in members" :key="m.userId" class="member-row">
                <span class="member-avatar">{{ (m.nickname || m.username || 'U').charAt(0).toUpperCase() }}</span>
                <span class="member-name">{{ m.nickname || m.username }}</span>
                <span v-if="m.role === 'OWNER'" class="badge-owner">创建者</span>
                <span class="member-date">{{ formatDate(m.joinedAt) }}</span>
                <button
                  v-if="m.role !== 'OWNER'"
                  class="action-btn danger small"
                  @click="askRemoveMember(f, m)"
                >
                  移出
                </button>
              </li>
            </ul>
          </div>
        </article>
      </div>
    </div>

    <!-- 新建家庭组 -->
    <Teleport to="body">
      <transition name="fm-fade">
        <div v-if="createOpen" class="fm-overlay" @click.self="createOpen = false">
          <div class="fm-card card" role="dialog" aria-modal="true" aria-label="新建家庭组">
            <h3 class="fm-title">新建家庭组</h3>
            <label class="field">
              <span>名称</span>
              <input v-model.trim="createForm.name" maxlength="50" placeholder="例如：李家" />
            </label>
            <label class="field">
              <span>创建者</span>
              <select v-model="createForm.ownerId">
                <option value="">由我（当前管理员）创建</option>
                <option v-for="u in freeUsers" :key="u.id" :value="u.id">
                  {{ u.nickname || u.username }}
                </option>
              </select>
            </label>
            <p class="hint">创建者会被自动加入该组；未入组的用户只能看到自己上传的内容。</p>
            <div class="fm-actions">
              <button class="btn btn-secondary" @click="createOpen = false">取消</button>
              <button class="btn btn-primary" :disabled="creating" @click="handleCreate">
                {{ creating ? '创建中...' : '创建' }}
              </button>
            </div>
          </div>
        </div>
      </transition>
    </Teleport>

    <!-- 添加成员 -->
    <Teleport to="body">
      <transition name="fm-fade">
        <div v-if="addOpen" class="fm-overlay" @click.self="addOpen = false">
          <div class="fm-card card" role="dialog" aria-modal="true" aria-label="添加成员">
            <h3 class="fm-title">加入「{{ addTarget?.name }}」</h3>
            <label class="field">
              <span>选择用户</span>
              <select v-model="addUserId">
                <option value="">请选择</option>
                <option v-for="u in freeUsers" :key="u.id" :value="u.id">
                  {{ u.nickname || u.username }}
                </option>
              </select>
            </label>
            <p class="hint">
              仅列出尚未加入家庭组的用户。加入后该用户需重新登录，才能看到组内其他成员的照片。
            </p>
            <div class="fm-actions">
              <button class="btn btn-secondary" @click="addOpen = false">取消</button>
              <button class="btn btn-primary" :disabled="!addUserId || adding" @click="handleAddMember">
                {{ adding ? '添加中...' : '加入' }}
              </button>
            </div>
          </div>
        </div>
      </transition>
    </Teleport>

    <ConfirmDialog
      v-model="confirmOpen"
      :title="confirmTitle"
      :message="confirmMessage"
      confirm-text="确认"
      @confirm="executeConfirm"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { familiesApi, usersApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const toast = useToast()

const families = ref([])
const users = ref([])
const loading = ref(true)

const expanded = ref('')
const members = ref([])
const membersLoading = ref(false)

const createOpen = ref(false)
const createForm = ref({ name: '', ownerId: '' })
const creating = ref(false)

const addOpen = ref(false)
const addTarget = ref(null)
const addUserId = ref('')
const adding = ref(false)

const confirmOpen = ref(false)
const confirmTitle = ref('')
const confirmMessage = ref('')
let confirmAction = null

// 未加入任何组的用户才可被分配
const freeUsers = computed(() => users.value.filter((u) => !u.currentFamilyId))

async function load() {
  try {
    const [f, u] = await Promise.all([familiesApi.getAll(), usersApi.getAll()])
    families.value = f || []
    users.value = u || []
  } catch {
    toast.error('家庭组加载失败')
  } finally {
    loading.value = false
  }
}

onMounted(load)

async function toggleExpand(f) {
  if (expanded.value === f.id) {
    expanded.value = ''
    return
  }
  expanded.value = f.id
  membersLoading.value = true
  try {
    members.value = await familiesApi.getMembers(f.id)
  } catch {
    toast.error('成员加载失败')
    members.value = []
  } finally {
    membersLoading.value = false
  }
}

function openCreate() {
  createForm.value = { name: '', ownerId: '' }
  createOpen.value = true
}

async function handleCreate() {
  if (!createForm.value.name) {
    toast.error('请填写家庭组名称')
    return
  }
  try {
    creating.value = true
    await familiesApi.create({
      name: createForm.value.name,
      ownerId: createForm.value.ownerId || undefined,
    })
    toast.success('家庭组已创建')
    createOpen.value = false
    await load()
  } catch (e) {
    toast.error(e?.response?.data?.message || '创建失败')
  } finally {
    creating.value = false
  }
}

function openAddMember(f) {
  addTarget.value = f
  addUserId.value = ''
  addOpen.value = true
}

async function handleAddMember() {
  try {
    adding.value = true
    await familiesApi.addMember(addTarget.value.id, addUserId.value)
    toast.success('已加入家庭组')
    addOpen.value = false
    await load()
    if (expanded.value === addTarget.value.id) {
      members.value = await familiesApi.getMembers(addTarget.value.id)
    }
  } catch (e) {
    toast.error(e?.response?.data?.message || '加入失败')
  } finally {
    adding.value = false
  }
}

function askRemoveMember(f, m) {
  confirmTitle.value = '移出成员'
  confirmMessage.value = `确定将「${m.nickname || m.username}」移出「${f.name}」吗？该用户上传的照片将变为仅自己可见。`
  confirmAction = async () => {
    await familiesApi.removeMember(f.id, m.userId)
    toast.success('已移出')
    await load()
    members.value = await familiesApi.getMembers(f.id)
  }
  confirmOpen.value = true
}

function askDelete(f) {
  confirmTitle.value = '解散家庭组'
  confirmMessage.value = `确定解散「${f.name}」吗？所有成员将失去组内照片的访问权限，此操作不可撤销。`
  confirmAction = async () => {
    await familiesApi.remove(f.id)
    toast.success('已解散')
    if (expanded.value === f.id) expanded.value = ''
    await load()
  }
  confirmOpen.value = true
}

async function executeConfirm() {
  try {
    await confirmAction?.()
  } catch (e) {
    toast.error(e?.response?.data?.message || '操作失败')
  }
}

function formatDate(v) {
  if (!v) return '-'
  const d = new Date(v)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
</script>

<style scoped lang="scss">
.admin-page {
  max-width: 960px;
  margin: 0 auto;
  padding: $space-6 $space-4;
}

.page-head {
  margin-bottom: $space-5;
}

.eyebrow {
  font-size: $text-xs;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: $primary-text;
  margin: 0 0 $space-1;
}

.page-title {
  font-size: $text-2xl;
  margin: 0 0 $space-2;
  color: var(--text-primary);
}

.page-desc {
  margin: 0;
  font-size: $text-sm;
  color: var(--text-secondary);
}

.admin-card {
  padding: $space-4;
}

.table-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: $space-4;

  h2 {
    margin: 0;
    font-size: $text-lg;
  }
}

.empty-row {
  padding: $space-6;
  text-align: center;
  color: var(--text-muted);
  font-size: $text-sm;
}

.family-list {
  display: flex;
  flex-direction: column;
  gap: $space-2;
}

.family-item {
  border: 1px solid var(--border);
  border-radius: $radius-md;
  overflow: hidden;
}

.family-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  padding: $space-3;
  background: var(--bg-warm);

  @media (max-width: 640px) {
    flex-direction: column;
    align-items: flex-start;
  }
}

.family-meta {
  display: flex;
  align-items: baseline;
  gap: $space-2;
  min-width: 0;
}

.family-name {
  font-size: $text-base;
  color: var(--text-primary);
}

.family-count {
  font-size: $text-xs;
  color: var(--text-muted);
}

.family-actions {
  display: flex;
  gap: $space-2;
}

.action-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  font-size: $text-xs;
  border: 1px solid var(--border);
  border-radius: $radius-sm;
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    border-color: $primary-light;
    color: $primary-text;
  }

  &.danger:hover {
    border-color: #dcb0a8;
    color: #c25b4a;
  }

  &.small {
    padding: 3px 8px;
  }

  :deep(svg).rotated {
    transform: rotate(180deg);
  }
}

.member-panel {
  border-top: 1px solid var(--border);
  background: var(--bg-card);
}

.member-list {
  list-style: none;
  margin: 0;
  padding: $space-2 0;
}

.member-row {
  display: flex;
  align-items: center;
  gap: $space-2;
  padding: $space-2 $space-3;
  font-size: $text-sm;

  & + & {
    border-top: 1px dashed var(--border);
  }
}

.member-avatar {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: $radius-full;
  background: $primary-soft;
  color: $primary-text;
  font-size: $text-xs;
  font-weight: 600;
}

.member-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-primary);
}

.badge-owner {
  padding: 1px 6px;
  font-size: 10px;
  border-radius: $radius-full;
  background: $primary-soft;
  color: $primary-text;
}

.member-date {
  font-size: $text-xs;
  color: var(--text-muted);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: $space-3;

  span {
    font-size: $text-xs;
    color: var(--text-secondary);
  }

  input,
  select {
    height: 36px;
    padding: 0 $space-3;
    font-size: $text-sm;
    border: 1px solid var(--border);
    border-radius: $radius-sm;
    background: var(--bg-card);
    color: var(--text-primary);
  }
}

.hint {
  margin: 0;
  font-size: $text-xs;
  color: var(--text-muted);
  line-height: 1.6;
}

.fm-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: $space-5;
  background: rgba(22, 20, 18, 0.55);
  backdrop-filter: blur(6px);
}

.fm-card {
  width: 100%;
  max-width: 420px;
  padding: $space-5;
  border-radius: $radius-lg;
  border: 1px solid var(--border);
  box-shadow: $shadow-lg;
  background: var(--bg-card);
}

.fm-title {
  margin: 0 0 $space-4;
  font-family: $font-serif;
  font-size: $text-lg;
  color: var(--text-primary);
}

.fm-actions {
  display: flex;
  justify-content: flex-end;
  gap: $space-2;
  margin-top: $space-4;
}

.fm-fade-enter-active,
.fm-fade-leave-active {
  transition: opacity 0.2s $ease-out;
}
.fm-fade-enter-from,
.fm-fade-leave-to {
  opacity: 0;
}
</style>
