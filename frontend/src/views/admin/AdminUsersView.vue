<template>
  <div class="admin-page">
    <header class="page-head">
      <p class="eyebrow">Family Members</p>
      <h1 class="page-title serif">用户管理</h1>
      <p class="page-desc">管理家庭成员账号与角色，仅管理员可见。</p>
    </header>

    <div class="admin-card card">
      <div class="table-header">
        <h2>用户列表</h2>
        <button class="btn btn-primary" @click="showAddForm = !showAddForm">
          <AppIcon name="plus" :size="15" />
          {{ showAddForm ? '取消新增' : '新增用户' }}
        </button>
      </div>

      <div v-if="showAddForm" class="add-user-form">
        <div class="form-row">
          <input v-model.trim="newUser.username" placeholder="用户名" />
          <input v-model.trim="newUser.email" placeholder="邮箱" type="email" />
          <input v-model="newUser.password" placeholder="密码" type="password" />
          <select v-model="newUser.role">
            <option value="MEMBER">成员</option>
            <option value="ADMIN">管理员</option>
          </select>
          <button class="btn btn-primary" :disabled="creating" @click="handleCreate">
            {{ creating ? '创建中...' : '创建' }}
          </button>
        </div>
      </div>

      <div class="table-scroll">
        <table class="users-table">
          <thead>
            <tr>
              <th>用户名</th>
              <th>邮箱</th>
              <th>角色</th>
              <th>注册时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="5" class="empty-row">加载中...</td>
            </tr>
            <tr v-else-if="!users.length">
              <td colspan="5" class="empty-row">暂无用户</td>
            </tr>
            <template v-else>
              <tr v-for="user in users" :key="user.id">
                <td>
                  <div class="user-cell">
                    <span class="user-avatar" :class="{ admin: user.role === 'ADMIN' }">
                      {{ (user.username || 'U').charAt(0).toUpperCase() }}
                    </span>
                    <span class="user-name">{{ user.username }}</span>
                  </div>
                </td>
                <td class="user-email">{{ user.email }}</td>
                <td>
                  <select
                    class="role-select"
                    :value="user.role"
                    @change="handleRoleChange(user, $event.target.value)"
                  >
                    <option value="MEMBER">成员</option>
                    <option value="ADMIN">管理员</option>
                  </select>
                </td>
                <td class="user-date">{{ formatDate(user.createdAt) }}</td>
                <td class="user-actions">
                  <button class="action-btn" title="删除该用户" @click="handleDelete(user)">
                    <AppIcon name="trash" :size="15" />
                    <span>删除</span>
                  </button>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>

    <ConfirmDialog
      v-model="deleteOpen"
      title="删除用户"
      :message="deleteMessage"
      confirm-text="删除"
      @confirm="executeDelete"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { usersApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const toast = useToast()

const users = ref([])
const loading = ref(true)
const showAddForm = ref(false)
const creating = ref(false)
const newUser = ref({ username: '', email: '', password: '', role: 'MEMBER' })

const deleteOpen = ref(false)
const deleteTarget = ref(null)
const deleteMessage = computed(
  () => `确定删除用户「${deleteTarget.value?.username || ''}」吗？此操作不可撤销。`,
)

async function loadUsers() {
  try {
    users.value = await usersApi.getAll()
  } catch {
    toast.error('用户列表加载失败')
  } finally {
    loading.value = false
  }
}

onMounted(loadUsers)

async function handleCreate() {
  if (!newUser.value.username || !newUser.value.email || !newUser.value.password) {
    toast.error('请填写完整信息')
    return
  }
  try {
    creating.value = true
    await usersApi.create(newUser.value)
    toast.success('用户创建成功')
    newUser.value = { username: '', email: '', password: '', role: 'MEMBER' }
    showAddForm.value = false
    await loadUsers()
  } catch {
    toast.error('创建失败')
  } finally {
    creating.value = false
  }
}

async function handleRoleChange(user, role) {
  if (role === user.role) return
  try {
    await usersApi.updateRole(user.id, role)
    user.role = role
    toast.success('角色已更新')
  } catch {
    toast.error('角色更新失败')
    await loadUsers()
  }
}

function handleDelete(user) {
  deleteTarget.value = user
  deleteOpen.value = true
}

async function executeDelete() {
  const target = deleteTarget.value
  if (!target) return
  try {
    await usersApi.remove(target.id)
    users.value = users.value.filter((u) => u.id !== target.id)
    toast.success('用户已删除')
  } catch {
    toast.error('删除失败')
  } finally {
    deleteTarget.value = null
  }
}

function formatDate(dateStr) {
  if (!dateStr) return '—'
  return new Date(dateStr).toLocaleDateString('zh-CN')
}
</script>

<style scoped lang="scss">
.admin-page {
  max-width: 1000px;
  margin: 0 auto;
}

.page-head {
  margin-bottom: $space-5;
}

.page-title {
  font-size: $text-2xl;
  font-weight: 600;
  margin: 4px 0 6px;
}

.page-desc {
  color: var(--text-secondary);
  font-size: $text-sm;
}

.admin-card {
  cursor: default;
}

.table-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $space-3;
  flex-wrap: wrap;
  margin-bottom: $space-4;

  h2 {
    font-family: $font-serif;
    font-size: $text-xl;
    font-weight: 600;
  }

  .btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
}

.add-user-form {
  background: var(--bg-light);
  border-radius: $radius-sm;
  padding: $space-4;
  margin-bottom: $space-4;
}

.form-row {
  display: flex;
  gap: $space-3;
  flex-wrap: wrap;

  input,
  select {
    flex: 1;
    min-width: 160px;
    padding: 9px 12px;
    border: 1px solid var(--border-strong);
    border-radius: $radius-sm;
    background: var(--bg-card);
    color: var(--text-primary);
    font-size: $text-sm;

    &:focus {
      border-color: var(--primary);
    }
  }
}

.table-scroll {
  overflow-x: auto;
}

.users-table {
  width: 100%;
  min-width: 620px;
  border-collapse: collapse;

  th,
  td {
    padding: 14px 12px;
    text-align: left;
    font-size: $text-sm;
    vertical-align: middle;
  }

  th {
    color: var(--text-muted);
    font-weight: 500;
    font-size: $text-xs;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    border-bottom: 1px solid var(--border);
    padding-bottom: 10px;
  }

  tbody tr {
    border-bottom: 1px solid color-mix(in srgb, var(--border) 55%, transparent);
    transition: background 0.15s $ease-out;

    &:hover {
      background: color-mix(in srgb, var(--bg-light) 45%, transparent);
    }

    &:last-child {
      border-bottom: none;
    }
  }

  .empty-row {
    text-align: center;
    color: var(--text-muted);
    padding: $space-6 0;
  }
}

/* ===== 用户名：首字母头像 + 名字 ===== */
.user-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.user-avatar {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: $radius-full;
  display: grid;
  place-items: center;
  font-family: $font-serif;
  font-size: $text-sm;
  font-weight: 600;
  color: var(--text-secondary);
  background: var(--bg-light);

  &.admin {
    color: var(--primary-text);
    background: $primary-soft;
  }
}

.user-name {
  font-weight: 600;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-email,
.user-date {
  color: var(--text-muted);
  font-size: $text-xs;
  letter-spacing: 0.02em;
}

.role-select {
  appearance: none;
  padding: 5px 26px 5px 10px;
  border: 1px solid var(--border);
  border-radius: $radius-full;
  background-color: var(--bg-card);
  // 自定义下拉箭头，避免原生箭头在不同平台风格不一
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%236B665F' stroke-width='1.5' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 10px center;
  color: var(--text-secondary);
  font-size: $text-xs;
  font-weight: 500;
  cursor: pointer;
  transition: $transition-fast;

  &:hover,
  &:focus-visible {
    border-color: var(--primary-light);
    color: var(--text-primary);
    outline: none;
  }
}

/* ===== 操作列：文字 + 图标，默认低调，悬停变红 ===== */
.user-actions {
  text-align: right;
  white-space: nowrap;
}

.action-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border: none;
  border-radius: $radius-full;
  background: transparent;
  color: var(--text-muted);
  font-size: $text-xs;
  font-family: inherit;
  cursor: pointer;
  transition: $transition-fast;

  &:hover {
    color: var(--error);
    background: rgba(var(--error-rgb), 0.08);
  }
}

/* ===== 移动端适配：表格卡片化，彻底去掉横向滚动 ===== */
@media (max-width: 640px) {
  .admin-page {
    padding: $space-4 $space-3 $space-6;
  }

  .table-scroll {
    overflow-x: visible;
  }

  .users-table {
    min-width: 0;
    display: block;

    thead {
      display: none;
    }

    tbody {
      display: block;
    }

    /* 每个用户一张白卡片，仅靠细边框和留白分层 */
    tbody tr {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        'name  del'
        'email email'
        'role  date';
      align-items: center;
      gap: 6px $space-3;
      padding: $space-3;
      margin-bottom: $space-2;
      border: 1px solid var(--border);
      border-radius: $radius-md;
      background: var(--bg-card);

      &:hover {
        background: var(--bg-card);
      }

      &:last-child {
        margin-bottom: 0;
      }
    }

    td {
      display: block;
      padding: 0;
      border-bottom: none;

      &:nth-child(1) {
        grid-area: name;
        min-width: 0;
      }

      /* 邮箱独占一行，与头像文字对齐缩进 */
      &:nth-child(2) {
        grid-area: email;
        min-width: 0;
        margin-bottom: $space-1;
        padding-left: 42px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      &:nth-child(3) {
        grid-area: role;
        min-width: 0;
      }

      &:nth-child(4) {
        grid-area: date;
        text-align: right;
        white-space: nowrap;
      }

      &:nth-child(5) {
        grid-area: del;
        align-self: start;
      }
    }

    .empty-row {
      grid-column: 1 / -1;
      padding: $space-5 0;
    }
  }

  .user-email {
    font-size: $text-xs;
  }

  /* 触屏没有 hover，删除按钮常驻可见 */
  .action-btn {
    color: var(--text-secondary);
  }

  .form-row input,
  .form-row select {
    min-width: 0;
    flex: 1 1 45%;
  }
}
</style>
