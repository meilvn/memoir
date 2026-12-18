<template>
  <teleport to="body">
    <transition name="fade">
      <div v-if="modelValue" class="meta-modal-overlay" @click.self="close">
        <div class="meta-modal-card card" role="dialog" aria-modal="true" :aria-label="titleText">
          <div class="meta-head">
            <div>
              <h3 class="meta-title serif">{{ titleText }}</h3>
              <p class="meta-sub">{{ subtitleText }}</p>
            </div>
            <button type="button" class="meta-close" aria-label="关闭" @click="close">
              <AppIcon name="close" :size="16" />
            </button>
          </div>

          <form class="meta-form" @submit.prevent="submit">
            <div class="form-group">
              <label for="meta-date">拍摄日期</label>
              <input
                id="meta-date"
                v-model="dateStr"
                type="date"
                :max="todayStr"
              />
              <p class="field-hint">
                {{ isBatch ? '留空表示保持各照片原拍摄日期不变' : '修正后将自动归位到对应年份时间线与年度报告' }}
              </p>
            </div>

            <div class="form-group">
              <label for="meta-city">拍摄城市 / 目的地</label>
              <input
                id="meta-city"
                v-model.trim="city"
                type="text"
                list="memoir-china-cities"
                placeholder="输入城市名（如：北京、成都、三亚、丽江）"
                :disabled="clearLocation"
              />
              <datalist id="memoir-china-cities">
                <option v-for="c in CHINA_CITY_OPTIONS" :key="c" :value="c" />
              </datalist>

              <div class="quick-cities">
                <button
                  v-for="c in hotCities"
                  :key="c"
                  type="button"
                  class="city-chip"
                  :class="{ active: city === c && !clearLocation }"
                  @click="pickCity(c)"
                >
                  {{ c }}
                </button>
              </div>
              <p class="field-hint">选择中国城市会自动匹配经纬度并点亮 3D 中国旅行地图</p>
            </div>

            <div class="form-group">
              <label for="meta-district">区县 / 具体地点（可选）</label>
              <input
                id="meta-district"
                v-model.trim="district"
                type="text"
                maxlength="60"
                placeholder="如：阳朔县、海淀区、鼓浪屿、九寨沟"
                :disabled="clearLocation"
              />
              <p class="field-hint">同一城市去了多个地方时，填写区县或景点后可在地图悬停和城市页分组查看</p>
            </div>

            <div class="form-group">
              <label for="meta-country">国家 / 地区（可选）</label>
              <input
                id="meta-country"
                v-model.trim="country"
                type="text"
                placeholder="国内城市自动填「中国」，海外旅行可填如：日本"
                :disabled="clearLocation"
              />
            </div>

            <div v-if="withDescription" class="form-group">
              <label for="meta-desc">照片描述（可选）</label>
              <textarea
                id="meta-desc"
                v-model="descStr"
                rows="3"
                maxlength="500"
                placeholder="写一句这张照片的故事或当时的心情…"
              />
              <p class="field-hint">会同步保存到这张照片的「回忆备注」</p>
            </div>

            <label class="clear-check">
              <input v-model="clearLocation" type="checkbox" />
              <span>清除已标记的地点信息</span>
            </label>

            <div class="meta-actions">
              <button type="button" class="btn btn-secondary" :disabled="saving" @click="close">取消</button>
              <button type="submit" class="btn btn-primary" :disabled="saving || !hasChange">
                {{ saving ? '保存中…' : '确认保存' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </transition>
  </teleport>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { CHINA_CITY_OPTIONS } from '@/data/chinaCities'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  count: { type: Number, default: 1 },
  initialDate: { type: [String, Date], default: '' },
  initialCity: { type: String, default: '' },
  initialDistrict: { type: String, default: '' },
  initialCountry: { type: String, default: '' },
  initialDescription: { type: String, default: '' },
  showDescription: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'save'])

const hotCities = ['北京', '上海', '杭州', '成都', '西安', '三亚', '丽江', '拉萨', '青岛', '厦门']

const dateStr = ref('')
const city = ref('')
const district = ref('')
const country = ref('')
const clearLocation = ref(false)
const descStr = ref('')

const isBatch = computed(() => props.count > 1)
// 描述只在单张编辑时出现（批量补录各照片的备注不同，不能统一覆盖）
const withDescription = computed(() => props.showDescription && !isBatch.value)
const titleText = computed(() => (isBatch.value ? `批量补录时间与地点（${props.count} 项）` : '补录拍摄时间与地点'))
const subtitleText = computed(() =>
  isBatch.value
    ? '一次性为选中的老照片或微信转发图补齐拍摄日期与旅行城市'
    : '修正翻拍老照片或微信转发图的真实日期与旅行城市',
)

const todayStr = computed(() => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
})

const districtCleared = computed(() => !isBatch.value && Boolean(props.initialDistrict) && !district.value)
const countryCleared = computed(() => !isBatch.value && Boolean(props.initialCountry) && !country.value)

const hasChange = computed(
  () =>
    Boolean(
      dateStr.value ||
        city.value ||
        district.value ||
        districtCleared.value ||
        countryCleared.value ||
        country.value ||
        clearLocation.value ||
        (withDescription.value && descStr.value.trim() !== (props.initialDescription || '').trim()),
    ),
)

function toInputDate(raw) {
  if (!raw) return ''
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

let prevBodyOverflow = ''

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) {
      document.body.style.overflow = prevBodyOverflow || ''
      return
    }
    dateStr.value = isBatch.value ? '' : toInputDate(props.initialDate)
    city.value = isBatch.value ? '' : (props.initialCity || '')
    district.value = isBatch.value ? '' : (props.initialDistrict || '')
    country.value = isBatch.value ? '' : (props.initialCountry || '')
    clearLocation.value = false
    descStr.value = withDescription.value ? (props.initialDescription || '') : ''
    // 打开时锁住页面滚动，避免鼠标滚轮把背景带着一起动
    prevBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    await nextTick()
    document.getElementById('meta-date')?.focus()
  },
)

// Esc 关闭（保存中不响应，避免打断提交）
function onKeydown(e) {
  if (!props.modelValue || e.key !== 'Escape') return
  e.preventDefault()
  close()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (props.modelValue) document.body.style.overflow = prevBodyOverflow || ''
})

function pickCity(c) {
  clearLocation.value = false
  city.value = c
  if (!country.value) country.value = '中国'
}

function close() {
  if (props.saving) return
  emit('update:modelValue', false)
}

function submit() {
  if (!hasChange.value || props.saving) return
  const payload = {}
  if (dateStr.value) {
    payload.takenAt = `${dateStr.value}T12:00:00.000Z`
  }
  if (clearLocation.value) {
    payload.clearLocation = true
  } else {
    if (city.value) payload.city = city.value
    if (district.value || districtCleared.value) payload.district = district.value
    if (country.value || countryCleared.value) payload.country = country.value
  }
  if (withDescription.value) payload.description = descStr.value.trim()
  emit('save', payload)
}
</script>

<style scoped lang="scss">
.meta-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 2100;
  display: grid;
  place-items: center;
  padding: $space-4;
  background: rgba(22, 18, 15, 0.56);
  backdrop-filter: blur(5px);
}

.meta-modal-card {
  width: min(480px, 100%);
  /* 矮窗口下也能整块滚动查看，而不是被裁掉半截 */
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: $space-6;
  cursor: default;
}

.meta-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: $space-3;
  margin-bottom: $space-5;
}

.meta-title {
  font-size: $text-xl;
  font-weight: 600;
  line-height: 1.3;
}

.meta-sub {
  margin-top: 4px;
  font-size: $text-xs;
  color: var(--text-muted);
}

.meta-close {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--bg-light);
  color: var(--text-secondary);
  display: grid;
  place-items: center;
  flex-shrink: 0;

  &:hover {
    color: var(--text-primary);
  }
}

.meta-form {
  .form-group {
    margin-bottom: $space-4;
  }
}

.field-hint {
  margin-top: 5px;
  font-size: 11px;
  color: var(--text-muted);
}

.quick-cities {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.city-chip {
  padding: 3px 10px;
  border-radius: $radius-full;
  border: 1px solid var(--border);
  background: var(--bg-light);
  color: var(--text-secondary);
  font-size: 12px;

  &:hover,
  &.active {
    border-color: var(--primary);
    background: $primary-soft;
    color: var(--primary-text);
  }
}

.clear-check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: $text-xs;
  color: var(--text-secondary);
  cursor: pointer;
  margin-bottom: $space-5;

  input {
    width: auto;
    accent-color: var(--primary);
  }
}

.meta-actions {
  display: flex;
  justify-content: flex-end;
  gap: $space-3;
}
</style>
