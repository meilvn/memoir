<template>
  <teleport to="body">
    <transition name="pwd-modal">
      <div v-if="modelValue" class="modal-overlay">
        <div class="modal-card card" role="dialog" aria-modal="true" aria-label="修改密码">
          <h3 class="modal-title serif">修改密码</h3>
          <p class="modal-desc">输入当前密码并设置新的登录密码</p>

          <div class="form-group">
            <label for="pwd-current">当前密码</label>
            <input
              id="pwd-current"
              v-model="form.currentPassword"
              class="input"
              type="password"
              placeholder="请输入当前密码"
              autocomplete="current-password"
            />
          </div>

          <div class="form-group">
            <label for="pwd-new">新密码</label>
            <input
              id="pwd-new"
              v-model="form.newPassword"
              class="input"
              type="password"
              placeholder="至少 6 个字符"
              autocomplete="new-password"
            />
          </div>

          <div class="form-group">
            <label for="pwd-confirm">确认新密码</label>
            <input
              id="pwd-confirm"
              v-model="form.confirmPassword"
              class="input"
              type="password"
              placeholder="再次输入新密码"
              autocomplete="new-password"
            />
          </div>

          <p v-if="errorText" class="error-text">{{ errorText }}</p>

          <div class="modal-actions">
            <button class="btn btn-secondary" @click="close">取消</button>
            <button class="btn btn-primary" :disabled="saving || !canSubmit" @click="submit">
              {{ saving ? '保存中...' : '确认修改' }}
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
  saving: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'save'])

const form = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })

// 每次打开清空表单，避免残留上次输入
watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    form.currentPassword = ''
    form.newPassword = ''
    form.confirmPassword = ''
  },
)

const errorText = computed(() => {
  if (form.newPassword && form.newPassword.length < 6) return '新密码至少 6 个字符'
  if (form.confirmPassword && form.confirmPassword !== form.newPassword) return '两次输入的新密码不一致'
  return ''
})

const canSubmit = computed(
  () =>
    !!form.currentPassword &&
    form.newPassword.length >= 6 &&
    form.confirmPassword === form.newPassword,
)

function close() {
  emit('update:modelValue', false)
}

function submit() {
  if (!canSubmit.value) return
  emit('save', {
    currentPassword: form.currentPassword,
    newPassword: form.newPassword,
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
  margin-bottom: 4px;
}

.modal-desc {
  font-size: $text-xs;
  color: var(--text-muted);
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

.error-text {
  font-size: $text-xs;
  color: var(--error);
  margin-top: -8px;
}

.modal-actions {
  display: flex;
  gap: $space-3;
  justify-content: flex-end;
  margin-top: $space-5;
}

.pwd-modal-enter-active,
.pwd-modal-leave-active {
  transition: opacity 0.22s ease;
}

.pwd-modal-enter-from,
.pwd-modal-leave-to {
  opacity: 0;
}
</style>
