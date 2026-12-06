<template>
  <teleport to="body">
    <transition name="album-modal">
      <div v-if="modelValue" class="modal-overlay">
        <div class="modal-card card" role="dialog" aria-modal="true" :aria-label="title">
          <h3 class="modal-title serif">{{ title }}</h3>

          <div class="form-group">
            <label for="album-name">名称</label>
            <input
              id="album-name"
              v-model="form.name"
              class="input"
              placeholder="给相册起个名字"
              maxlength="120"
            />
          </div>

          <div class="form-group">
            <label for="album-desc">描述（可选）</label>
            <textarea
              id="album-desc"
              v-model="form.description"
              class="input"
              placeholder="简短描述"
              rows="3"
              maxlength="500"
            ></textarea>
          </div>

          <label class="public-toggle">
            <input v-model="form.isPublic" type="checkbox" />
            <span class="toggle-text">
              <span class="toggle-label">公开相册</span>
              <span class="toggle-desc">公开后其他家庭成员也能查看，关闭则仅自己可见</span>
            </span>
          </label>

          <div class="modal-actions">
            <button class="btn btn-secondary" @click="close">取消</button>
            <button class="btn btn-primary" :disabled="!form.name.trim() || saving" @click="submit">
              {{ saving ? '保存中...' : album ? '保存' : '创建' }}
            </button>
          </div>
        </div>
      </div>
    </transition>
  </teleport>
</template>

<script setup>
import { reactive, computed, watch } from 'vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  // 传入 album 为编辑模式，否则为新建
  album: { type: Object, default: null },
  saving: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'save'])

const title = computed(() => (props.album ? '编辑相册' : '新建相册'))

const form = reactive({ name: '', description: '', isPublic: false })

// 每次打开时按当前相册重置表单，避免新建/编辑串数据
watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    form.name = props.album?.name || ''
    form.description = props.album?.description || ''
    form.isPublic = !!props.album?.isPublic
  },
)

function close() {
  emit('update:modelValue', false)
}

function submit() {
  if (!form.name.trim()) return
  emit('save', {
    name: form.name.trim(),
    description: form.description.trim(),
    isPublic: form.isPublic,
  })
}
</script>

<style scoped lang="scss">
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(22, 20, 18, 0.6);
  backdrop-filter: blur(4px);
  padding: $space-5;
}

.modal-card {
  max-width: 440px;
  width: 100%;
  padding: $space-6;
  cursor: default;
  background: var(--bg-card);
}

.modal-title {
  font-size: $text-lg;
  font-weight: 600;
  margin-bottom: $space-4;
}

.form-group {
  margin-bottom: $space-4;

  label {
    display: block;
    font-size: $text-sm;
    color: var(--text-secondary);
    margin-bottom: 6px;
  }
}

.input {
  width: 100%;
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-radius: $radius-sm;
  background: var(--bg-warm);
  color: var(--text-primary);
  font-family: inherit;
  font-size: $text-base;
  transition: $transition-fast;

  &:focus {
    outline: none;
    border-color: var(--primary);
  }

  &::placeholder {
    color: var(--text-muted);
  }
}

textarea.input {
  resize: vertical;
  min-height: 84px;
}

.public-toggle {
  display: flex;
  align-items: flex-start;
  gap: $space-3;
  cursor: pointer;
  margin-top: $space-2;

  input {
    width: 16px;
    height: 16px;
    margin-top: 3px;
    accent-color: var(--primary);
    cursor: pointer;
  }
}

.toggle-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.toggle-label {
  font-size: $text-sm;
  font-weight: 500;
  color: var(--text-primary);
}

.toggle-desc {
  font-size: $text-xs;
  color: var(--text-muted);
}

.modal-actions {
  display: flex;
  gap: $space-3;
  justify-content: flex-end;
  margin-top: $space-5;
}

.album-modal-enter-active,
.album-modal-leave-active {
  transition: opacity 0.22s ease;
}

.album-modal-enter-from,
.album-modal-leave-to {
  opacity: 0;
}
</style>
