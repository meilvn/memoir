<template>
  <section class="settings-section">
    <h2 class="section-title"><AppIcon name="check" :size="16" />数据健康与本地快照</h2>
    <div class="settings-card card health-card">
      <div class="health-head">
        <div class="health-status">
          <span class="health-dot" :class="`status-${healthStatus}`"></span>
          <div>
            <p class="health-title">{{ healthLabel }}</p>
            <p class="health-sub">{{ healthCheckedAt }}</p>
          </div>
        </div>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          :disabled="healthLoading"
          @click="loadHealth"
        >
          {{ healthLoading ? '体检中…' : '重新体检' }}
        </button>
      </div>

      <ul v-if="health?.messages?.length" class="health-messages">
        <li v-for="(msg, i) in health.messages" :key="i">{{ msg }}</li>
      </ul>
      <p v-else class="health-sub">点击「重新体检」查看数据库与文件的健康状况</p>

      <div v-if="health" class="health-metrics">
        <div class="metric">
          <span class="metric-label">数据库完整性</span>
          <span class="metric-value" :class="{ bad: health.database.integrity !== 'ok' }">
            {{ health.database.integrity === 'ok' ? '完好' : health.database.integrity }}
          </span>
        </div>
        <div class="metric">
          <span class="metric-label">缺失文件</span>
          <span class="metric-value" :class="{ bad: missingTotal > 0 }">{{ missingTotal }}</span>
        </div>
        <div class="metric">
          <span class="metric-label">照片 / 视频</span>
          <span class="metric-value">{{ health.database.counts.media ?? '—' }}</span>
        </div>
        <div class="metric">
          <span class="metric-label">故事</span>
          <span class="metric-value">{{ health.database.counts.notes ?? '—' }}</span>
        </div>
      </div>

      <div v-if="health" class="storage-grid">
        <div v-for="s in storageItems" :key="s.key" class="storage-item">
          <span>{{ s.label }}</span>
          <strong>{{ s.value }}</strong>
        </div>
      </div>

      <div class="setting-item">
        <div class="setting-info">
          <p class="setting-label">本地快照</p>
          <p class="setting-desc">定时热备自动保留最近 7 份，可随时下载 .db 做异地冷备</p>
        </div>
        <button
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="backingUp"
          @click="doBackup"
        >
          {{ backingUp ? '备份中…' : '立即热备' }}
        </button>
      </div>

      <div v-if="backups.length" class="backup-list">
        <div v-for="b in backups" :key="b.filename" class="backup-row">
          <div class="backup-info">
            <span class="backup-name">{{ formatBackupTime(b.createdAt) }}</span>
            <span class="backup-tag" :class="`tag-${b.source}`">{{ backupSourceLabel(b.source) }}</span>
            <span class="backup-size">{{ formatBytes(b.sizeBytes) }}</span>
          </div>
          <div class="backup-actions">
            <button
              class="btn btn-ghost btn-sm"
              :disabled="downloading === b.filename"
              @click="downloadBackup(b)"
            >
              {{ downloading === b.filename ? '下载中…' : '下载' }}
            </button>
            <button
              class="btn btn-ghost btn-sm danger"
              :disabled="deleting === b.filename"
              @click="deleteBackup(b)"
            >
              {{ deleting === b.filename ? '删除中…' : '删除' }}
            </button>
          </div>
        </div>
      </div>
      <p v-else class="backup-empty">还没有本地快照，点击「立即热备」生成第一份。</p>

      <div class="setting-item">
        <div class="setting-info">
          <p class="setting-label">空间整理（孤儿文件清扫）</p>
          <p class="setting-desc">清理数据库已无引用的残留原图与缩略图，先预检再确认</p>
        </div>
        <button
          v-if="!cleanupPreview"
          type="button"
          class="btn btn-ghost btn-sm"
          :disabled="cleanupBusy"
          @click="precheckCleanup"
        >
          {{ cleanupBusy ? '扫描中…' : '预检看看' }}
        </button>
        <div v-else class="cleanup-actions">
          <button class="btn btn-ghost btn-sm" :disabled="cleanupBusy" @click="cleanupPreview = null">取消</button>
          <button class="btn btn-secondary btn-sm" :disabled="cleanupBusy" @click="confirmCleanup">
            {{ cleanupBusy ? '清理中…' : `确认清理 ${cleanupPreview.orphans.length} 个` }}
          </button>
        </div>
      </div>
      <p v-if="cleanupResult" class="cleanup-result">{{ cleanupResult }}</p>

      <div v-if="isElectron" class="setting-item">
        <div class="setting-info">
          <p class="setting-label">数据保存目录</p>
          <p class="setting-desc">{{ dataDir || '正在读取…' }}</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" @click="openDataFolder">打开文件夹</button>
      </div>
    </div>

    <ConfirmDialog
      v-model="backupDeleteOpen"
      title="删除本地快照"
      :message="backupDeleteTarget ? `确定删除 ${formatBackupTime(backupDeleteTarget.createdAt)} 的快照吗？此操作不可恢复。` : ''"
      confirm-text="确认删除"
      @confirm="executeDeleteBackup"
    />
  </section>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useToast } from 'vue-toastification'
import { maintenanceApi } from '@/api'
import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const toast = useToast()

const isElectron = Boolean(typeof window !== 'undefined' && window.electronAPI?.isElectron)
const dataDir = ref(typeof window !== 'undefined' ? window.electronAPI?.dataDir || '' : '')
const health = ref(null)
const healthLoading = ref(false)
const backups = ref([])
const backingUp = ref(false)
const downloading = ref('')
const deleting = ref('')
const backupDeleteOpen = ref(false)
const backupDeleteTarget = ref(null)
const cleanupPreview = ref(null)
const cleanupBusy = ref(false)
const cleanupResult = ref('')

const healthStatus = computed(() => health.value?.status || 'unknown')
const healthLabel = computed(
  () => ({ healthy: '健康', warning: '需留意', error: '异常' }[healthStatus.value] || '未体检'),
)
const healthCheckedAt = computed(() =>
  health.value?.checkedAt
    ? `体检于 ${new Date(health.value.checkedAt).toLocaleString('zh-CN', { hour12: false })}`
    : '',
)
const missingTotal = computed(
  () =>
    (health.value?.files?.missingOriginals || 0) + (health.value?.files?.missingThumbnails || 0),
)
const storageItems = computed(() => {
  const s = health.value?.storage
  if (!s) return []
  return [
    { key: 'uploads', label: '原图', value: formatBytes(s.uploadsBytes) },
    { key: 'thumbnails', label: '缩略图', value: formatBytes(s.thumbnailsBytes) },
    { key: 'database', label: '数据库', value: formatBytes(s.databaseBytes) },
    { key: 'backups', label: '快照', value: formatBytes(s.backupsBytes) },
  ]
})

function formatBytes(n) {
  const v = Number(n) || 0
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
  if (v < 1024 * 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)} MB`
  return `${(v / 1024 / 1024 / 1024).toFixed(2)} GB`
}
function formatBackupTime(iso) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false })
}
function backupSourceLabel(source) {
  return { auto: '自动', manual: '手动', 'pre-migrate': '升级保底' }[source] || source
}

async function loadHealth() {
  if (healthLoading.value) return
  healthLoading.value = true
  try {
    const data = await maintenanceApi.health()
    health.value = data
    backups.value = data.backups || []
  } catch (err) {
    toast.error(err?.message || '健康体检失败，请稍后重试')
  } finally {
    healthLoading.value = false
  }
}

async function doBackup() {
  if (backingUp.value) return
  backingUp.value = true
  try {
    await maintenanceApi.backup()
    toast.success('本地快照已生成')
    await loadHealth()
  } catch (err) {
    toast.error(err?.message || '热备失败，请稍后重试')
  } finally {
    backingUp.value = false
  }
}

async function downloadBackup(b) {
  downloading.value = b.filename
  try {
    await maintenanceApi.download(b.filename)
    toast.success('快照已开始下载')
  } catch (err) {
    toast.error(err?.message || '下载失败')
  } finally {
    downloading.value = ''
  }
}

function deleteBackup(b) {
  backupDeleteTarget.value = b
  backupDeleteOpen.value = true
}

async function executeDeleteBackup() {
  const b = backupDeleteTarget.value
  if (!b) return
  deleting.value = b.filename
  try {
    await maintenanceApi.remove(b.filename)
    toast.success('快照已删除')
    await loadHealth()
  } catch (err) {
    toast.error(err?.message || '删除失败')
  } finally {
    deleting.value = ''
    backupDeleteTarget.value = null
  }
}

async function precheckCleanup() {
  cleanupBusy.value = true
  cleanupResult.value = ''
  try {
    cleanupPreview.value = await maintenanceApi.cleanupOrphans(true)
  } catch (err) {
    toast.error(err?.message || '预检失败')
  } finally {
    cleanupBusy.value = false
  }
}

async function confirmCleanup() {
  cleanupBusy.value = true
  try {
    const report = await maintenanceApi.cleanupOrphans(false)
    cleanupResult.value = `已清理 ${report.deleted} 个残留文件，释放 ${formatBytes(report.reclaimedBytes)}`
    cleanupPreview.value = null
    await loadHealth()
  } catch (err) {
    toast.error(err?.message || '清理失败')
  } finally {
    cleanupBusy.value = false
  }
}

async function openDataFolder() {
  if (!isElectron || !window.electronAPI?.openDataFolder) return
  const res = await window.electronAPI.openDataFolder()
  if (!res?.opened) toast.error(res?.error || '打开文件夹失败')
}

onMounted(() => {
  loadHealth()
})
</script>

<style scoped lang="scss">
.settings-section {
  margin-bottom: $space-6;
}

.section-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: $text-sm;
  font-weight: 600;
  color: var(--text-secondary);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  margin-bottom: $space-3;
}

.settings-card {
  padding: $space-1;
}

.setting-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-4;
  padding: $space-4 $space-5;

  &:not(:last-child) {
    border-bottom: 1px solid var(--border);
  }
}

.setting-info {
  flex: 1;
  min-width: 0;
}

.setting-label {
  font-weight: 500;
  font-size: $text-base;
  margin-bottom: 2px;
}

.setting-desc {
  font-size: $text-sm;
  color: var(--text-muted);
}

.btn-sm {
  padding: 5px 10px;
  font-size: $text-xs;
}

.btn.danger {
  color: var(--error);

  &:hover {
    background: rgba(var(--error-rgb), 0.08);
  }
}

/* ===== 数据健康与本地快照 ===== */
.health-card {
  padding: $space-2 $space-1;
}

.health-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  padding: $space-3 $space-5;
}

.health-status {
  display: flex;
  align-items: center;
  gap: 12px;
}

.health-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--text-muted);

  &.status-healthy {
    background: var(--success);
    box-shadow: 0 0 0 4px rgba(var(--success-rgb), 0.14);
  }
  &.status-warning {
    background: var(--warning);
    box-shadow: 0 0 0 4px rgba(var(--warning-rgb), 0.14);
  }
  &.status-error,
  &.status-unknown {
    background: var(--error);
    box-shadow: 0 0 0 4px rgba(var(--error-rgb), 0.12);
  }
}

.health-title {
  font-size: $text-base;
  font-weight: 600;
}

.health-sub {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-top: 2px;
}

.health-messages {
  list-style: none;
  margin: 0 $space-5 $space-3;
  padding: $space-3;
  border-radius: $radius-md;
  background: var(--bg-warm);
  font-size: $text-sm;
  color: var(--text-secondary);
  line-height: 1.7;

  li {
    position: relative;
    padding-left: 12px;
    &::before {
      content: '·';
      position: absolute;
      left: 2px;
      color: var(--primary);
      font-weight: 700;
    }
  }
}

.health-metrics,
.storage-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin: 0 $space-5 $space-3;
}

.metric {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: $space-3;
  border-radius: $radius-md;
  background: var(--bg-warm);
}

.metric-label {
  font-size: $text-xs;
  color: var(--text-muted);
}

.metric-value {
  font-size: $text-base;
  font-weight: 600;
  overflow-wrap: anywhere;

  &.bad {
    color: var(--error);
  }
}

.storage-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: $text-xs;
  color: var(--text-muted);
  padding: 6px 8px;
  border-radius: $radius-md;
  background: var(--bg-warm);

  strong {
    color: var(--text-secondary);
    font-weight: 600;
  }
}

.backup-list {
  padding: 0 $space-5;
}

.backup-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  padding: $space-3 0;
  border-top: 1px solid var(--border);
}

.backup-info {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.backup-name {
  font-size: $text-sm;
}

.backup-tag {
  font-size: $text-xs;
  padding: 1px 8px;
  border-radius: $radius-full;
  background: var(--bg-light);
  color: var(--text-secondary);

  &.tag-manual {
    background: $primary-soft;
    color: var(--primary);
  }
  &.tag-pre-migrate {
    background: rgba(var(--warning-rgb), 0.14);
    color: var(--warning);
  }
}

.backup-size {
  font-size: $text-xs;
  color: var(--text-muted);
}

.backup-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.backup-empty {
  padding: $space-3 $space-5;
  font-size: $text-sm;
  color: var(--text-muted);
}

.cleanup-actions {
  display: flex;
  gap: 8px;
}

.cleanup-result {
  padding: 0 $space-5 $space-3;
  font-size: $text-sm;
  color: var(--success);
}

@media (max-width: $bp-mobile) {
  .setting-item {
    padding: $space-3 $space-4;
  }

  .health-head,
  .backup-row {
    flex-wrap: wrap;
  }

  .health-metrics,
  .storage-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 0 $space-4 $space-3;
  }

  .health-messages {
    margin: 0 $space-4 $space-3;
  }
}
</style>
