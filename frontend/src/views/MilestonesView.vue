<template>
  <div class="milestones-page">
    <header class="page-head">
      <div>
        <p class="eyebrow">Milestones · 家庭纪念日</p>
        <h1 class="page-title serif">重要的日子</h1>
        <p class="page-sub">记住家人的生日与周年纪念，自动汇集每一年这一天的珍贵照片</p>
      </div>
      <button type="button" class="btn btn-primary" @click="openCreate">
        <AppIcon name="plus" :size="15" />
        <span>新增纪念日</span>
      </button>
    </header>

    <div v-if="loading" class="ms-loading">
      <SkeletonCard v-for="n in 3" :key="n" variant="default" height="170px" />
    </div>

    <template v-else-if="milestones.length">
      <section class="ms-grid">
        <article
          v-for="ms in milestones"
          :key="ms.id"
          class="ms-card card"
          :class="{ 'is-today': ms.isToday, 'is-selected': activeMilestoneId === ms.id }"
          @click="selectMilestone(ms)"
        >
          <div class="ms-cover" v-if="ms.coverPath">
            <img :src="mediaStore.getMediaUrl(ms.coverPath)" :alt="ms.title" decoding="async" />
          </div>
          <div class="ms-body">
            <div class="ms-top">
              <span class="kind-pill" :class="`kind-${ms.kind}`">{{ kindLabel(ms.kind) }}</span>
              <div class="ms-ops" @click.stop>
                <button type="button" class="icon-btn" title="编辑" @click="openEdit(ms)">
                  <AppIcon name="edit" :size="14" />
                </button>
                <button type="button" class="icon-btn danger" title="删除" @click="askDelete(ms)">
                  <AppIcon name="trash" :size="14" />
                </button>
              </div>
            </div>

            <h2 class="ms-title serif">{{ ms.title }}</h2>
            <p class="ms-origin">{{ formatOriginDate(ms.milestoneDate) }}</p>

            <div class="ms-countdown">
              <template v-if="ms.isToday">
                <strong class="cd-today serif">就是今天 🎉</strong>
                <span v-if="ms.yearsCount > 0" class="cd-sub">{{ yearsLabel(ms) }}</span>
              </template>
              <template v-else-if="ms.daysUntilNext > 0">
                <span class="cd-prefix">还有</span>
                <strong class="cd-num serif">{{ ms.daysUntilNext }}</strong>
                <span class="cd-unit">天</span>
                <span v-if="ms.repeatYearly && ms.yearsCount > 0" class="cd-sub">· 迎来{{ yearsLabel(ms) }}</span>
              </template>
              <template v-else>
                <span class="cd-prefix">已走过</span>
                <strong class="cd-num serif">{{ Math.abs(ms.daysUntilNext) }}</strong>
                <span class="cd-unit">天</span>
              </template>
            </div>

            <p v-if="ms.note" class="ms-note">{{ ms.note }}</p>

            <div class="ms-foot">
              <span class="ms-matched">
                <AppIcon name="image" :size="13" />
                {{ ms.matchedCount ? `匹配到 ${ms.matchedCount} 张往年同日回忆` : '暂无同日照片' }}
              </span>
              <span class="ms-open-hint">查看照片 →</span>
            </div>
          </div>
        </article>
      </section>

      <!-- 展开的历年聚合照片区 -->
      <section v-if="activeMilestone" class="matched-panel card">
        <div class="matched-head">
          <div>
            <p class="eyebrow">Matched Memories</p>
            <h2 class="serif">「{{ activeMilestone.title }}」的历年回忆（{{ matchedItems.length }} 张）</h2>
            <p class="matched-sub">自动匹配 {{ activeMilestone.milestoneDate.slice(5) }} 前后 3 天的家庭照片与视频</p>
          </div>
          <div class="matched-actions">
            <router-link
              v-if="matchedItems.length"
              :to="{ path: '/slideshow', query: { source: 'milestone', milestoneId: activeMilestone.id } }"
              class="btn btn-secondary"
            >
              <AppIcon name="tv" :size="14" />电视放映
            </router-link>
            <button type="button" class="btn btn-ghost" @click="activeMilestoneId = ''">收起</button>
          </div>
        </div>

        <div v-if="matchedLoading" class="matched-grid">
          <SkeletonCard v-for="n in 4" :key="n" variant="media" />
        </div>
        <div v-else-if="matchedItems.length" class="matched-grid">
          <button
            v-for="(m, idx) in matchedItems"
            :key="m.id"
            type="button"
            class="matched-tile"
            @click="openLightbox(idx)"
          >
            <img :src="mediaStore.thumbUrl(m, 's400')" :alt="m.filename" decoding="async" />
            <span class="tile-year">{{ m.year }} 年</span>
          </button>
        </div>
        <p v-else class="matched-empty">
          还没有拍摄于 {{ activeMilestone.milestoneDate.slice(5) }} 前后的照片，上传或补录老照片拍摄日期后会自动汇聚到这里。
        </p>
      </section>
    </template>

    <section v-else class="empty-wrap card">
      <EmptyMascot pose="heart" color="peach"><AppIcon name="calendar" :size="18" /></EmptyMascot>
      <p class="empty-title serif">还没有记录家庭纪念日</p>
      <p class="empty-desc">记下爸妈结婚纪念日、宝宝生日或第一次全家旅行的日子，系统会自动帮你倒计时并整理历年这一天的照片。</p>
      <button type="button" class="btn btn-primary" @click="openCreate">添加第一个纪念日</button>
    </section>

    <!-- 新增 / 编辑弹窗 -->
    <Teleport to="body">
      <transition name="fade">
        <div v-if="modalOpen" class="modal-backdrop" @mousedown.self="modalOpen = false">
          <form class="modal-card card" @submit.prevent="submitForm">
            <div class="modal-head">
              <h3 class="serif">{{ editingId ? '编辑纪念日' : '新增家庭纪念日' }}</h3>
              <button type="button" class="icon-btn" @click="modalOpen = false">
                <AppIcon name="close" :size="16" />
              </button>
            </div>

            <div class="form-field">
              <label for="ms-title">纪念日名称</label>
              <input
                id="ms-title"
                v-model="form.title"
                type="text"
                maxlength="80"
                placeholder="例如：宝宝生日、结婚纪念日"
                required
              />
            </div>

            <div class="form-row">
              <div class="form-field">
                <label for="ms-date">日期</label>
                <input id="ms-date" v-model="form.milestoneDate" type="date" required />
              </div>
              <div class="form-field">
                <label for="ms-kind">分类</label>
                <select id="ms-kind" v-model="form.kind">
                  <option value="birthday">生日</option>
                  <option value="anniversary">周年纪念</option>
                  <option value="custom">特别日子</option>
                </select>
              </div>
            </div>

            <label class="repeat-check">
              <input v-model="form.repeatYearly" type="checkbox" />
              <span>每年循环倒计时并聚合历年同日照片</span>
            </label>

            <div class="form-field">
              <label for="ms-note">备注（可选）</label>
              <textarea
                id="ms-note"
                v-model="form.note"
                rows="3"
                maxlength="500"
                placeholder="写下关于这一天的一句话…"
              />
            </div>

            <div class="modal-actions">
              <button type="button" class="btn btn-ghost" @click="modalOpen = false">取消</button>
              <button type="submit" class="btn btn-primary" :disabled="saving">
                {{ saving ? '保存中…' : '保存' }}
              </button>
            </div>
          </form>
        </div>
      </transition>
    </Teleport>

    <ConfirmDialog
      v-model="deleteOpen"
      title="删除纪念日"
      :message="`确定删除「${deleteTarget?.title || ''}」吗？不会影响任何已上传的照片。`"
      confirm-text="确认删除"
      @confirm="executeDelete"
    />

    <Lightbox
      v-model="lightboxOpen"
      v-model:index="lightboxIndex"
      :items="matchedItems"
      @close="lightboxOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useToast } from 'vue-toastification'
import { milestonesApi } from '@/api'
import { useMediaStore } from '@/stores/media'
import { prefetchSignedUrls } from '@/composables/useSignedUrl'
import { celebrateMascot } from '@/composables/useMascot'
import AppIcon from '@/components/AppIcon.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import Lightbox from '@/components/Lightbox.vue'

const toast = useToast()
const mediaStore = useMediaStore()

const loading = ref(true)
const milestones = ref([])
const activeMilestoneId = ref('')
const matchedItems = ref([])
const matchedLoading = ref(false)

const modalOpen = ref(false)
const editingId = ref('')
const saving = ref(false)
const form = ref({
  title: '',
  milestoneDate: '',
  kind: 'birthday',
  repeatYearly: true,
  note: '',
})

const deleteOpen = ref(false)
const deleteTarget = ref(null)
const lightboxOpen = ref(false)
const lightboxIndex = ref(0)

const activeMilestone = computed(
  () => milestones.value.find((m) => m.id === activeMilestoneId.value) || null,
)

function kindLabel(kind) {
  return { birthday: '🎂 生日', anniversary: '💍 纪念日', custom: '✨ 特别日子' }[kind] || '✨ 纪念日'
}

function yearsLabel(ms) {
  if (ms.kind === 'birthday') return `${ms.yearsCount} 岁生日`
  return `第 ${ms.yearsCount} 周年`
}

function formatOriginDate(ymd) {
  if (!ymd) return ''
  const [y, m, d] = ymd.split('-')
  return `${y} 年 ${Number(m)} 月 ${Number(d)} 日`
}

async function loadMilestones() {
  loading.value = true
  try {
    const list = await milestonesApi.findAll()
    milestones.value = Array.isArray(list) ? list : []
    const covers = milestones.value.map((m) => m.coverPath).filter(Boolean)
    if (covers.length) await prefetchSignedUrls([...new Set(covers)])
  } catch {
    toast.error('加载家庭纪念日失败')
  } finally {
    loading.value = false
  }
}

async function selectMilestone(ms) {
  if (activeMilestoneId.value === ms.id) {
    activeMilestoneId.value = ''
    return
  }
  activeMilestoneId.value = ms.id
  matchedLoading.value = true
  matchedItems.value = []
  try {
    const res = await milestonesApi.findMedia(ms.id)
    matchedItems.value = res?.items || []
    const paths = []
    for (const m of matchedItems.value) {
      if (m.thumbnails?.s400) paths.push(m.thumbnails.s400)
      if (m.thumbnailPath) paths.push(m.thumbnailPath)
      if (m.originalPath) paths.push(m.originalPath)
    }
    if (paths.length) await prefetchSignedUrls([...new Set(paths)])
  } catch {
    toast.error('加载同日回忆失败')
  } finally {
    matchedLoading.value = false
  }
}

function openCreate() {
  editingId.value = ''
  form.value = {
    title: '',
    milestoneDate: new Date().toISOString().slice(0, 10),
    kind: 'birthday',
    repeatYearly: true,
    note: '',
  }
  modalOpen.value = true
}

function openEdit(ms) {
  editingId.value = ms.id
  form.value = {
    title: ms.title,
    milestoneDate: ms.milestoneDate,
    kind: ms.kind || 'anniversary',
    repeatYearly: ms.repeatYearly !== false,
    note: ms.note || '',
  }
  modalOpen.value = true
}

async function submitForm() {
  if (!form.value.title.trim() || !form.value.milestoneDate || saving.value) return
  saving.value = true
  try {
    if (editingId.value) {
      await milestonesApi.update(editingId.value, form.value)
      toast.success('纪念日已更新')
    } else {
      await milestonesApi.create(form.value)
      toast.success('已添加家庭纪念日')
      celebrateMascot('story')
    }
    modalOpen.value = false
    await loadMilestones()
  } catch (err) {
    toast.error(err?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

function askDelete(ms) {
  deleteTarget.value = ms
  deleteOpen.value = true
}

async function executeDelete() {
  if (!deleteTarget.value) return
  try {
    await milestonesApi.remove(deleteTarget.value.id)
    if (activeMilestoneId.value === deleteTarget.value.id) activeMilestoneId.value = ''
    toast.success('纪念日已删除')
    await loadMilestones()
  } catch {
    toast.error('删除失败')
  } finally {
    deleteTarget.value = null
  }
}

function openLightbox(idx) {
  lightboxIndex.value = idx
  lightboxOpen.value = true
}

onMounted(loadMilestones)
</script>

<style scoped lang="scss">
.milestones-page {
  max-width: 1040px;
  margin: 0 auto;
  padding-bottom: $space-8;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: $space-4;
  flex-wrap: wrap;
  margin-bottom: $space-6;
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

.ms-loading,
.ms-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: $space-4;
}

.ms-card {
  padding: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: transform 0.2s $ease-out, border-color 0.2s $ease-out;

  &.is-today {
    border-color: var(--primary);
    box-shadow: 0 8px 24px rgba(var(--primary-rgb), 0.16);
  }

  &.is-selected {
    border-color: var(--primary);
  }

  &:hover {
    transform: translateY(-2px);
  }
}

.ms-cover {
  aspect-ratio: 16 / 9;
  background: var(--bg-light);
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.ms-body {
  padding: $space-4 $space-5;
  display: flex;
  flex-direction: column;
  flex: 1;
}

.ms-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: $space-2;
}

.kind-pill {
  padding: 2px 10px;
  border-radius: $radius-full;
  font-size: $text-xs;
  background: $primary-soft;
  color: var(--primary-text);
  font-weight: 500;
}

.ms-ops {
  display: flex;
  gap: 4px;
}

.icon-btn {
  width: 28px;
  height: 28px;
  border-radius: $radius-sm;
  background: transparent;
  color: var(--text-muted);
  display: grid;
  place-items: center;

  &:hover {
    background: var(--bg-light);
    color: var(--text-primary);
  }

  &.danger:hover {
    color: var(--error);
    background: rgba(var(--error-rgb), 0.1);
  }
}

.ms-title {
  font-size: $text-xl;
  font-weight: 600;
}

.ms-origin {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-top: 2px;
}

.ms-countdown {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  margin: $space-3 0 $space-2;
}

.cd-prefix,
.cd-unit,
.cd-sub {
  font-size: $text-xs;
  color: var(--text-secondary);
}

.cd-num {
  font-size: $text-3xl;
  font-weight: 600;
  color: var(--primary);
  line-height: 1;
}

.cd-today {
  font-size: $text-xl;
  color: var(--primary);
}

.ms-note {
  font-size: $text-xs;
  color: var(--text-secondary);
  line-height: 1.6;
  margin-bottom: $space-3;
}

.ms-foot {
  margin-top: auto;
  padding-top: $space-3;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: $text-xs;
  color: var(--text-muted);
}

.ms-matched {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.ms-open-hint {
  color: var(--primary-text);
  font-weight: 500;
}

.matched-panel {
  margin-top: $space-6;
  padding: $space-5;
}

.matched-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: $space-3;
  flex-wrap: wrap;
  margin-bottom: $space-4;

  h2 {
    font-size: $text-xl;
    font-weight: 600;
  }
}

.matched-sub {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-top: 4px;
}

.matched-actions {
  display: flex;
  gap: $space-2;
}

.matched-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  gap: $space-3;
}

.matched-tile {
  position: relative;
  aspect-ratio: 4 / 3;
  border-radius: $radius-md;
  overflow: hidden;
  padding: 0;
  background: var(--bg-light);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.25s $ease-out;
  }

  &:hover img {
    transform: scale(1.04);
  }
}

.tile-year {
  position: absolute;
  left: 8px;
  bottom: 8px;
  padding: 2px 8px;
  border-radius: $radius-full;
  background: rgba(24, 18, 15, 0.62);
  color: #fff;
  font-size: 11px;
}

.matched-empty {
  font-size: $text-sm;
  color: var(--text-muted);
  padding: $space-4 0;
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
  max-width: 420px;
  line-height: 1.65;
}

/* 弹窗 */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1100;
  background: rgba(24, 18, 15, 0.5);
  backdrop-filter: blur(5px);
  display: grid;
  place-items: center;
  padding: $space-4;
}

.modal-card {
  width: 100%;
  max-width: 480px;
  padding: $space-5;
  cursor: default;
}

.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: $space-4;

  h3 {
    font-size: $text-lg;
    font-weight: 600;
  }
}

.form-field {
  margin-bottom: $space-3;

  label {
    display: block;
    font-size: $text-xs;
    color: var(--text-secondary);
    margin-bottom: 6px;
  }

  input,
  select,
  textarea {
    width: 100%;
    padding: 9px 12px;
    border-radius: $radius-sm;
    border: 1px solid var(--border);
    background: var(--bg-light);
    color: var(--text-primary);
    font-size: $text-sm;

    &:focus {
      border-color: var(--primary);
    }
  }
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: $space-3;
}

.repeat-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: $text-sm;
  color: var(--text-secondary);
  margin-bottom: $space-3;
  cursor: pointer;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: $space-2;
  margin-top: $space-4;
}
</style>
