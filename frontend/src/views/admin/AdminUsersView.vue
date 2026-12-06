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
                <td>{{ user.username }}</td>
                <td>{{ user.email }}</td>
                <td>
                  <select
                    :value="user.role"
                    @change="handleRoleChange(user, $event.target.value)"
                  >
                    <option value="MEMBER">成员</option>
                    <option value="ADMIN">管理员</option>
                  </select>
                </td>
                <td>{{ formatDate(user.createdAt) }}</td>
                <td>
                  <button class="btn btn-ghost danger" @click="handleDelete(user)">删除</button>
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
  min-width: 640px;
  border-collapse: collapse;

  th,
  td {
    padding: 12px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    font-size: $text-sm;
  }

  th {
    color: var(--text-secondary);
    font-weight: 600;
    font-size: $text-xs;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }

  td select {
    padding: 5px 8px;
    border: 1px solid var(--border-strong);
    border-radius: $radius-sm;
    background: var(--bg-card);
    color: var(--text-primary);
    font-size: $text-sm;
  }

  .empty-row {
    text-align: center;
    color: var(--text-muted);
    padding: $space-6 0;
  }
}

.danger {
  color: var(--error) !important;
}
</style>
