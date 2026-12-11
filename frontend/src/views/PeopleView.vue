<template>
  <div class="people-page">
    <header class="page-head">
      <div>
        <p class="eyebrow">People · 全离线人物识别</p>
        <h1 class="page-title serif">出镜家人</h1>
        <p class="page-sub">
          模型完全运行在你的本地设备，原图绝不上传外网 · 只需给每个人命名一次，新照片自动归类
        </p>
      </div>
      <div class="head-actions">
        <button
          v-if="visiblePeople.length >= 2"
          type="button"
          class="btn"
          :class="mergeMode ? 'btn-primary' : 'btn-secondary'"
          @click="toggleMergeMode"
        >
          {{ mergeMode ? '退出合并模式' : '合并同一人' }}
        </button>
        <button
          type="button"
          class="btn btn-ghost"
          @click="toggleShowHidden"
        >
          {{ showHidden ? '隐藏路人组' : '查看已隐藏' }}
        </button>
      </div>
    </header>

    <!-- 增量离线人脸扫描状态栏 -->
    <section class="scan-banner card" :class="{ active: scanner.scanning.value }">
      <div class="scan-copy">
        <div class="scan-title-row">
          <span class="privacy-chip"><AppIcon name="lock" :size="12" /> 100% 本地离线运算</span>
          <strong v-if="scanner.modelLoading.value">正在从本机加载人脸识别模型（约 12MB）…</strong>
          <strong v-else-if="scanner.scanning.value">
            {{ scanner.paused.value ? '已暂停本地识别' : '正在本机离线识别照片' }}：
            {{ scanner.processed.value }} / {{ scanner.total.value }}
            （已检出 {{ scanner.detectedFaces.value }} 张面孔）
          </strong>
          <strong v-else-if="stats.unscannedCount > 0">
            有 {{ stats.unscannedCount }} 张新照片待本地认人（已完成 {{ stats.scannedPhotos }} / {{ stats.totalPhotos }}）
          </strong>
          <strong v-else-if="stats.totalPhotos > 0">
            全部 {{ stats.totalPhotos }} 张照片已完成离线认人
          </strong>
          <strong v-else>上传家庭照片后，可在此一键离线自动认人归类</strong>
        </div>

        <p v-if="scanner.currentFilename.value && scanner.scanning.value" class="scan-file">
          当前处理：{{ scanner.currentFilename.value }}
        </p>
        <p v-if="scanner.error.value" class="scan-error">{{ scanner.error.value }}</p>

        <div v-if="scanner.scanning.value && scanner.total.value > 0" class="scan-track">
          <div class="scan-fill" :style="{ width: `${scanPercent}%` }" />
        </div>
      </div>

      <div class="scan-actions">
        <button
          v-if="!scanner.scanning.value && stats.unscannedCount > 0"
          type="button"
          class="btn btn-primary"
          @click="beginScan"
        >
          <AppIcon name="sparkle" :size="15" />
          <span>开始本地认人</span>
        </button>
        <template v-else-if="scanner.scanning.value">
          <button
            v-if="!scanner.paused.value"
            type="button"
            class="btn btn-secondary"
            @click="scanner.pauseScan()"
          >
            暂停
          </button>
          <button
            v-else
            type="button"
            class="btn btn-primary"
            @click="scanner.resumeScan()"
          >
            继续
          </button>
          <button type="button" class="btn btn-ghost" @click="stopAndRefresh">停止</button>
        </template>
      </div>
    </section>

    <!-- 合并模式操作条 -->
    <div v-if="mergeMode" class="merge-bar card">
      <span>
        已选中 <strong>{{ mergeSelection.length }}</strong> 个人物分组（第一个选中的将作为保留目标）
      </span>
      <div class="merge-actions">
        <button
          type="button"
          class="btn btn-primary"
          :disabled="mergeSelection.length < 2 || merging"
          @click="executeMerge"
        >
          {{ merging ? '合并中…' : '合并为同一人' }}
        </button>
        <button type="button" class="btn btn-ghost" @click="mergeSelection = []">清空选择</button>
      </div>
    </div>

    <div v-if="loading" class="people-grid">
      <SkeletonCard v-for="n in 6" :key="n" variant="default" height="170px" />
    </div>

    <template v-else-if="visiblePeople.length">
      <!-- 已命名的家人 -->
      <section v-if="namedPeople.length" class="people-section">
        <h2 class="section-label">已认领的家人（{{ namedPeople.length }}）</h2>
        <div class="people-grid">
          <article
            v-for="p in namedPeople"
            :key="p.id"
            class="person-card card"
            :class="{ selected: mergeSelection.includes(p.id), hidden: p.isHidden }"
            @click="onPersonClick(p)"
          >
            <span v-if="mergeMode" class="merge-check" :class="{ checked: mergeSelection.includes(p.id) }">
              {{ mergeSelection.indexOf(p.id) === 0 ? '主' : mergeSelection.includes(p.id) ? '✓' : '' }}
            </span>
            <PersonAvatar :cover-path="p.coverPath" :box="p.coverBox" :name="p.name" :size="92" />
            <h3 class="person-name serif">{{ p.name }}</h3>
            <p class="person-count">{{ p.photoCount }} 张照片</p>
            <div v-if="p.isHidden" class="person-mini-ops" @click.stop>
              <button type="button" class="mini-btn" @click="setHidden(p, false)">恢复显示</button>
            </div>
          </article>
        </div>
      </section>

      <!-- 未命名聚类：点一下起名即可记住 -->
      <section v-if="unnamedPeople.length" class="people-section">
        <h2 class="section-label">待命名的面孔（{{ unnamedPeople.length }}）· 起一次名后续自动归类</h2>
        <div class="people-grid">
          <article
            v-for="p in unnamedPeople"
            :key="p.id"
            class="person-card card unnamed"
            :class="{ selected: mergeSelection.includes(p.id), hidden: p.isHidden }"
            @click="onPersonClick(p)"
          >
            <span v-if="mergeMode" class="merge-check" :class="{ checked: mergeSelection.includes(p.id) }">
              {{ mergeSelection.indexOf(p.id) === 0 ? '主' : mergeSelection.includes(p.id) ? '✓' : '' }}
            </span>
            <PersonAvatar :cover-path="p.coverPath" :box="p.coverBox" :name="p.name" :size="92" />

            <form
              v-if="namingId === p.id && !mergeMode"
              class="inline-name-form"
              @click.stop
              @submit.prevent="saveQuickName(p)"
            >
              <input
                v-model="nameDraft"
                type="text"
                maxlength="32"
                placeholder="输入称呼（如：妈妈）"
                class="name-input"
                autofocus
              />
              <div class="name-btns">
                <button type="submit" class="btn btn-primary btn-xs">保存</button>
                <button type="button" class="btn btn-ghost btn-xs" @click="namingId = ''">取消</button>
              </div>
            </form>
            <template v-else>
              <p class="person-count">{{ p.photoCount }} 张照片</p>
              <div v-if="!mergeMode" class="person-mini-ops" @click.stop>
                <button type="button" class="mini-btn primary" @click="startQuickName(p)">起个名字</button>
                <button
                  type="button"
                  class="mini-btn"
                  @click="setHidden(p, !p.isHidden)"
                >
                  {{ p.isHidden ? '恢复' : '隐藏路人' }}
                </button>
              </div>
            </template>
          </article>
        </div>
      </section>
    </template>

    <section v-else class="empty-wrap card">
      <EmptyMascot pose="camera" color="peach"><AppIcon name="user" :size="18" /></EmptyMascot>
      <p class="empty-title serif">还没有识别到出镜人物</p>
      <p class="empty-desc">
        点击上方「开始本地认人」，浏览器会用本地离线模型悄悄找出照片里的家人并自动按长相分组，你只需要给每个人起一次名字即可。
      </p>
      <button
        v-if="stats.unscannedCount > 0 && !scanner.scanning.value"
        type="button"
        class="btn btn-primary"
        @click="beginScan"
      >
        立即开始本地认人
      </button>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { peopleApi } from '@/api'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'
import { useBatchFaceScanner } from '@/composables/useFaceScanner'
import { celebrateMascot } from '@/composables/useMascot'
import AppIcon from '@/components/AppIcon.vue'
import PersonAvatar from '@/components/PersonAvatar.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'

const router = useRouter()
const toast = useToast()
const scanner = useBatchFaceScanner()

const loading = ref(true)
const people = ref([])
const stats = ref({ totalPhotos: 0, scannedPhotos: 0, unscannedCount: 0 })
const showHidden = ref(false)

const namingId = ref('')
const nameDraft = ref('')

const mergeMode = ref(false)
const mergeSelection = ref([])
const merging = ref(false)

const visiblePeople = computed(() => people.value)
const namedPeople = computed(() => people.value.filter((p) => Boolean(p.name?.trim())))
const unnamedPeople = computed(() => people.value.filter((p) => !p.name?.trim()))

const scanPercent = computed(() => {
  if (!scanner.total.value) return 0
  return Math.min(100, Math.round((scanner.processed.value / scanner.total.value) * 100))
})

async function loadPeople() {
  loading.value = people.value.length === 0
  try {
    const res = await peopleApi.list(showHidden.value)
    people.value = res?.people || []
    stats.value = {
      totalPhotos: res?.totalPhotos || 0,
      scannedPhotos: res?.scannedPhotos || 0,
      unscannedCount: res?.unscannedCount || 0,
    }
    const covers = people.value.map((p) => p.coverPath).filter(Boolean)
    if (covers.length) await prefetchSignedUrls([...new Set(covers)])
  } catch {
    toast.error('加载人物墙失败')
  } finally {
    loading.value = false
  }
}

async function beginScan() {
  await scanner.startScan(async () => {
    await loadPeople()
  })
  await loadPeople()
  if (!scanner.error.value && scanner.processed.value > 0) {
    toast.success(`离线识别完成，共扫描 ${scanner.processed.value} 张照片`)
  }
}

async function stopAndRefresh() {
  scanner.stopScan()
  await loadPeople()
}

function toggleShowHidden() {
  showHidden.value = !showHidden.value
  loadPeople()
}

function toggleMergeMode() {
  mergeMode.value = !mergeMode.value
  mergeSelection.value = []
  namingId.value = ''
}

function onPersonClick(p) {
  if (mergeMode.value) {
    const idx = mergeSelection.value.indexOf(p.id)
    if (idx >= 0) mergeSelection.value.splice(idx, 1)
    else mergeSelection.value.push(p.id)
    return
  }
  router.push(`/people/${p.id}`)
}

function startQuickName(p) {
  namingId.value = p.id
  nameDraft.value = p.name || ''
}

async function saveQuickName(p) {
  const clean = nameDraft.value.trim()
  if (!clean) return
  try {
    await peopleApi.update(p.id, { name: clean })
    namingId.value = ''
    nameDraft.value = ''
    toast.success(`已记下「${clean}」，后续新照片会自动归类`)
    celebrateMascot('story')
    await loadPeople()
  } catch (err) {
    toast.error(err?.message || '保存名字失败')
  }
}

async function setHidden(p, hidden) {
  try {
    await peopleApi.update(p.id, { isHidden: hidden })
    toast.success(hidden ? '已隐藏该分组' : '已恢复显示')
    await loadPeople()
  } catch {
    toast.error('操作失败')
  }
}

async function executeMerge() {
  if (mergeSelection.value.length < 2 || merging.value) return
  merging.value = true
  try {
    const [targetId, ...sourceIds] = mergeSelection.value
    await peopleApi.merge(sourceIds, targetId)
    toast.success('已合并为同一位家人')
    mergeMode.value = false
    mergeSelection.value = []
    await loadPeople()
  } catch (err) {
    toast.error(err?.message || '合并失败')
  } finally {
    merging.value = false
  }
}

onMounted(loadPeople)
onBeforeUnmount(() => scanner.stopScan())
</script>

<style scoped lang="scss">
.people-page {
  max-width: 1080px;
  margin: 0 auto;
  padding-bottom: $space-8;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: $space-4;
  flex-wrap: wrap;
  margin-bottom: $space-5;
  padding-bottom: $space-4;
  border-bottom: 1px solid var(--border);
}

.page-title {
  font-size: $text-3xl;
  font-weight: 600;
  margin-top: $space-1;
}

.page-sub {
  margin-top: 6px;
  font-size: $text-sm;
  color: var(--text-secondary);
}

.head-actions {
  display: flex;
  gap: $space-2;
}

.scan-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-4;
  flex-wrap: wrap;
  padding: $space-4 $space-5;
  margin-bottom: $space-5;
  cursor: default;
  background: linear-gradient(135deg, color-mix(in srgb, var(--primary) 6%, var(--bg-card)), var(--bg-card));

  &.active {
    border-color: var(--primary);
  }
}

.scan-copy {
  flex: 1;
  min-width: 240px;
}

.scan-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  font-size: $text-sm;
}

.privacy-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 10px;
  border-radius: $radius-full;
  background: rgba(var(--success-rgb), 0.12);
  color: var(--success);
  font-size: 11px;
  font-weight: 600;
}

.scan-file {
  margin-top: 6px;
  font-size: $text-xs;
  color: var(--text-muted);
}

.scan-error {
  margin-top: 6px;
  font-size: $text-xs;
  color: var(--error);
}

.scan-track {
  margin-top: 10px;
  height: 6px;
  border-radius: $radius-full;
  background: var(--bg-light);
  overflow: hidden;
}

.scan-fill {
  height: 100%;
  background: var(--primary);
  transition: width 0.25s ease;
}

.scan-actions {
  display: flex;
  gap: $space-2;
}

.merge-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: $space-3;
  padding: $space-3 $space-4;
  margin-bottom: $space-5;
  border-color: var(--primary);
  cursor: default;
  font-size: $text-sm;
}

.merge-actions {
  display: flex;
  gap: $space-2;
}

.people-section {
  margin-bottom: $space-6;
}

.section-label {
  font-size: $text-sm;
  font-weight: 600;
  color: var(--text-secondary);
  margin-bottom: $space-3;
}

.people-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
  gap: $space-4;
}

.person-card {
  position: relative;
  padding: $space-4 $space-3;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  transition: transform 0.18s $ease-out, border-color 0.18s $ease-out;

  &:hover {
    transform: translateY(-2px);
    border-color: var(--primary);
  }

  &.selected {
    border-color: var(--primary);
    box-shadow: 0 0 0 2px $primary-soft;
  }

  &.hidden {
    opacity: 0.65;
  }
}

.merge-check {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1.5px solid var(--border-strong);
  background: var(--bg-card);
  font-size: 11px;
  font-weight: 600;
  display: grid;
  place-items: center;

  &.checked {
    background: var(--primary);
    border-color: var(--primary);
    color: #fff;
  }
}

.person-name {
  font-size: $text-base;
  font-weight: 600;
}

.person-count {
  font-size: $text-xs;
  color: var(--text-muted);
}

.person-mini-ops {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 2px;
}

.mini-btn {
  padding: 4px 9px;
  border-radius: $radius-full;
  background: var(--bg-light);
  color: var(--text-secondary);
  font-size: 11px;

  &:hover {
    color: var(--text-primary);
  }

  &.primary {
    background: $primary-soft;
    color: var(--primary-text);
    font-weight: 500;
  }
}

.inline-name-form {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.name-input {
  width: 100%;
  padding: 6px 8px;
  border-radius: $radius-sm;
  border: 1px solid var(--primary);
  background: var(--bg-light);
  color: var(--text-primary);
  font-size: $text-xs;
  text-align: center;
}

.name-btns {
  display: flex;
  justify-content: center;
  gap: 6px;
}

.btn-xs {
  padding: 4px 10px;
  font-size: 11px;
}

.empty-wrap {
  padding: $space-8 $space-5;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $space-3;
}

.empty-title {
  font-size: $text-xl;
  font-weight: 600;
}

.empty-desc {
  font-size: $text-sm;
  color: var(--text-muted);
  max-width: 440px;
  line-height: 1.65;
}
</style>
