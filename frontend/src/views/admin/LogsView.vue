<template>
  <div class="logs-page">
    <header class="page-head">
      <p class="eyebrow">Audit Trail</p>
      <h1 class="page-title serif">操作日志</h1>
      <p class="page-desc">记录所有写操作（查看不计），仅管理员可见。可按模块、动作、用户、结果与时间筛选。</p>
    </header>

    <div class="filter-card card">
      <div class="filter-row">
        <select v-model="query.module">
          <option value="">全部模块</option>
          <option v-for="label in MODULE_OPTIONS" :key="label.value" :value="label.value">
            {{ label.label }}
          </option>
        </select>
        <input v-model.trim="query.action" placeholder="动作（如 login / delete）" />
        <input v-model.trim="query.username" placeholder="用户名" />
        <select v-model="query.success">
          <option value="">全部结果</option>
          <option value="true">成功</option>
          <option value="false">失败</option>
        </select>
        <input v-model="query.startDate" type="date" title="开始日期" />
        <input v-model="query.endDate" type="date" title="结束日期" />
        <button class="btn btn-ghost" @click="resetFilters">重置</button>
      </div>
    </div>

    <div class="logs-card card">
      <div class="table-scroll">
        <table class="logs-table">
          <thead>
            <tr>
              <th>时间</th>
              <th>用户</th>
              <th>模块</th>
              <th>动作</th>
              <th>方法</th>
              <th>路径</th>
              <th>结果</th>
              <th>IP</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="9" class="empty-row">加载中...</td>
            </tr>
            <tr v-else-if="!result.items.length">
              <td colspan="9" class="empty-row">暂无日志</td>
            </tr>
            <template v-else>
              <template v-for="log in result.items" :key="log.id">
                <tr class="log-row" @click="toggleExpand(log.id)">
                  <td class="mono">{{ formatTime(log.createdAt) }}</td>
                  <td>{{ log.username || (log.userId ? '（已删除）' : '匿名') }}</td>
                  <td>{{ moduleLabel(log.module) }}</td>
                  <td>{{ actionLabel(log.action) }}</td>
                  <td><span class="method" :class="log.method.toLowerCase()">{{ log.method }}</span></td>
                  <td class="path mono">{{ log.path }}</td>
                  <td>
                    <span class="badge" :class="log.success ? 'ok' : 'fail'">
                      {{ log.success ? '成功' : `失败 ${log.statusCode}` }}
                    </span>
                  </td>
                  <td class="mono">{{ log.ip || '—' }}</td>
                  <td class="toggle-cell">
                    <AppIcon :name="expandedId === log.id ? 'chevronUp' : 'chevronDown'" :size="16" />
                  </td>
                </tr>
                <tr v-if="expandedId === log.id" class="detail-row">
                  <td colspan="9">
                    <div class="detail-grid">
                      <div class="detail-item">
                        <span class="detail-label">目标资源</span>
                        <span class="mono">{{ log.targetId || '—' }}</span>
                      </div>
                      <div class="detail-item">
                        <span class="detail-label">Trace ID</span>
                        <span class="mono">{{ log.traceId || '—' }}</span>
                      </div>
                      <div v-if="!log.success" class="detail-item full">
                        <span class="detail-label">失败原因</span>
                        <span class="error-msg">{{ log.errorMessage || '—' }}</span>
                      </div>
                      <div v-if="log.requestBody" class="detail-item full">
                        <span class="detail-label">请求体（已脱敏）</span>
                        <pre class="body-pre">{{ formatBody(log.requestBody) }}</pre>
                      </div>
                    </div>
                  </td>
                </tr>
              </template>
            </template>
          </tbody>
        </table>
      </div>

      <div class="pagination">
        <span class="page-info">
          共 {{ result.total }} 条 · 第 {{ result.page }} / {{ totalPages }} 页
        </span>
        <div class="page-actions">
          <button class="btn btn-ghost" :disabled="result.page <= 1 || loading" @click="changePage(-1)">
            <AppIcon name="chevronLeft" :size="15" /> 上一页
          </button>
          <button
            class="btn btn-ghost"
            :disabled="result.page >= totalPages || loading"
            @click="changePage(1)"
          >
            下一页 <AppIcon name="chevronRight" :size="15" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, watch, computed, onMounted } from 'vue'
import { logsApi } from '@/api'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'

const toast = useToast()

const MODULE_OPTIONS = [
  { value: 'auth', label: '账号' },
  { value: 'user', label: '用户' },
  { value: 'admin', label: '管理' },
  { value: 'media', label: '媒体' },
  { value: 'album', label: '相册' },
  { value: 'note', label: '笔记' },
  { value: 'profile', label: '资料' },
  { value: 'avatar', label: '头像' },
]

const MODULE_LABELS = Object.fromEntries(MODULE_OPTIONS.map((o) => [o.value, o.label]))
const ACTION_LABELS = {
  register: '注册',
  login: '登录',
  forgot_password: '找回密码',
  reset_password: '重置密码',
  create: '创建',
  update: '更新',
  delete: '删除',
  upload: '上传',
  change_password: '修改密码',
  update_role: '改角色',
  create_user: '创建用户',
  delete_user: '删除用户',
  add_media: '加入媒体',
  remove_media: '移除媒体',
  upsert: '保存笔记',
  toggle_favorite: '收藏切换',
}

const query = reactive({
  module: '',
  action: '',
  username: '',
  success: '',
  startDate: '',
  endDate: '',
  page: 1,
  pageSize: 20,
})

const result = ref({ items: [], total: 0, page: 1, pageSize: 20 })
const loading = ref(false)
const expandedId = ref(null)

const totalPages = computed(() => Math.max(1, Math.ceil(result.value.total / result.value.pageSize)))

async function load() {
  loading.value = true
  try {
    const params = { ...query }
    // 转成后端能识别的参数：空值剔除，日期转 ISO
    for (const k of Object.keys(params)) {
      if (params[k] === '' || params[k] == null) delete params[k]
    }
    if (params.startDate) params.startDate = toStartOfDay(params.startDate)
    if (params.endDate) params.endDate = toEndOfDay(params.endDate)
    result.value = await logsApi.findAll(params)
  } catch {
    toast.error('日志加载失败')
  } finally {
    loading.value = false
  }
}

watch(query, load, { deep: true })
onMounted(load)

function changePage(delta) {
  query.page = Math.min(Math.max(1, query.page + delta), totalPages.value)
}

function resetFilters() {
  query.module = ''
  query.action = ''
  query.username = ''
  query.success = ''
  query.startDate = ''
  query.endDate = ''
  query.page = 1
}

function toggleExpand(id) {
  expandedId.value = expandedId.value === id ? null : id
}

function moduleLabel(m) {
  return MODULE_LABELS[m] || m
}
function actionLabel(a) {
  return ACTION_LABELS[a] || a
}
function formatTime(s) {
  return s ? new Date(s).toLocaleString('zh-CN', { hour12: false }) : '—'
}
function formatBody(body) {
  if (body == null) return ''
  if (typeof body === 'string') return body
  try {
    return JSON.stringify(body, null, 2)
  } catch {
    return String(body)
  }
}
function toStartOfDay(d) {
  return new Date(`${d}T00:00:00`).toISOString()
}
function toEndOfDay(d) {
  return new Date(`${d}T23:59:59.999`).toISOString()
}
</script>

<style scoped lang="scss">
.logs-page {
  max-width: 1180px;
  margin: 0 auto;
  padding: $space-6 $space-5 $space-8;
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

.filter-card {
  margin-bottom: $space-4;
}

.filter-row {
  display: flex;
  gap: $space-3;
  flex-wrap: wrap;
  align-items: center;

  input,
  select {
    flex: 1;
    min-width: 150px;
    padding: 9px 12px;
    border: 1px solid var(--border-strong);
    border-radius: $radius-sm;
    background: var(--bg-card);
    color: var(--text-primary);
    font-size: $text-sm;

    &:focus {
      border-color: var(--primary);
      outline: none;
    }
  }
}

.table-scroll {
  overflow-x: auto;
}

.logs-table {
  width: 100%;
  min-width: 900px;
  border-collapse: collapse;

  th,
  td {
    padding: 11px 12px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    font-size: $text-sm;
    vertical-align: middle;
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

  .empty-row {
    text-align: center;
    color: var(--text-muted);
    padding: $space-6 0;
  }
}

.log-row {
  cursor: pointer;
  transition: background $transition-fast;

  &:hover {
    background: var(--bg-light);
  }
}

.toggle-cell {
  text-align: center;
  color: var(--text-muted);
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.path {
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-secondary);
}

.method {
  display: inline-block;
  padding: 2px 8px;
  border-radius: $radius-full;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;

  &.post {
    background: rgba(var(--primary-rgb), 0.12);
    color: var(--primary-text);
  }
  &.patch {
    background: rgba(255, 165, 0, 0.14);
    color: #b8860b;
  }
  &.delete {
    background: rgba(var(--error-rgb), 0.12);
    color: var(--error);
  }
  &.get {
    background: var(--bg-light);
    color: var(--text-secondary);
  }
}

.badge {
  display: inline-block;
  padding: 3px 10px;
  border-radius: $radius-full;
  font-size: 11px;
  font-weight: 600;

  &.ok {
    background: rgba(var(--success-rgb), 0.12);
    color: var(--success);
  }
  &.fail {
    background: rgba(var(--error-rgb), 0.12);
    color: var(--error);
  }
}

.detail-row {
  background: var(--bg-light);

  td {
    padding: $space-4;
    border-bottom: 1px solid var(--border);
  }
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: $space-3 $space-5;

  .detail-item {
    display: flex;
    flex-direction: column;
    gap: 4px;

    &.full {
      grid-column: 1 / -1;
    }
  }

  .detail-label {
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .error-msg {
    color: var(--error);
    font-size: $text-sm;
  }

  .body-pre {
    margin: 0;
    padding: $space-3;
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: $radius-sm;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    white-space: pre-wrap;
    word-break: break-all;
    max-height: 280px;
    overflow: auto;
  }
}

.pagination {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: $space-4;
  gap: $space-3;
  flex-wrap: wrap;

  .page-info {
    font-size: $text-sm;
    color: var(--text-secondary);
  }

  .page-actions {
    display: flex;
    gap: $space-2;

    .btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
  }
}

/* ===== 移动端适配：收窄表格并隐藏次要列（方法 / 路径 / IP） ===== */
@media (max-width: 768px) {
  .logs-page {
    padding: $space-4 $space-3 $space-6;
  }

  .logs-table {
    min-width: 480px;
  }

  .logs-table th:nth-child(5),
  .logs-table td:nth-child(5),
  .logs-table th:nth-child(6),
  .logs-table td:nth-child(6),
  .logs-table th:nth-child(8),
  .logs-table td:nth-child(8) {
    display: none;
  }

  .filter-row input,
  .filter-row select {
    flex: 1 1 45%;
    min-width: 0;
  }

  .pagination {
    flex-direction: column;
    align-items: stretch;
    gap: $space-2;

    .page-actions {
      justify-content: space-between;
    }
  }
}
</style>
