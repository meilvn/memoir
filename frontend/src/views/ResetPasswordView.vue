<template>
  <div class="auth-page">
    <div class="auth-bg">
      <div class="bg-circle c1"></div>
      <div class="bg-circle c2"></div>
    </div>

    <div class="auth-card card">
      <div class="auth-header">
        <span class="auth-icon"><AppIcon name="lock" :size="26" /></span>
        <h1 class="serif">重置密码</h1>
        <p>凭重置凭证设置新的登录密码</p>
      </div>

      <form @submit.prevent="handleSubmit">
        <div class="form-group">
          <label>重置凭证</label>
          <input v-model.trim="token" type="text" placeholder="请输入或粘贴重置凭证" required />
        </div>

        <div class="form-group">
          <label>新密码</label>
          <div class="input-wrap">
            <input
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              placeholder="至少 6 个字符"
              autocomplete="new-password"
              minlength="6"
              required
            />
            <button type="button" class="input-toggle" @click="showPassword = !showPassword">
              <AppIcon :name="showPassword ? 'eyeOff' : 'eye'" :size="16" />
            </button>
          </div>
        </div>

        <div class="form-group">
          <label>确认新密码</label>
          <input
            v-model="confirmPassword"
            :type="showPassword ? 'text' : 'password'"
            placeholder="再次输入新密码"
            autocomplete="new-password"
            minlength="6"
            required
          />
        </div>

        <button type="submit" class="btn btn-primary auth-btn" :disabled="loading">
          {{ loading ? '提交中...' : '重置密码' }}
        </button>
      </form>

      <div class="auth-footer">
        <router-link to="/login">返回登录</router-link>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { authApi } from '@/api'
import AppIcon from '@/components/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const toast = useToast()

const token = ref(typeof route.query.token === 'string' ? route.query.token : '')
const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const loading = ref(false)

async function handleSubmit() {
  if (password.value.length < 6) {
    toast.error('新密码至少 6 个字符')
    return
  }
  if (password.value !== confirmPassword.value) {
    toast.error('两次输入的新密码不一致')
    return
  }

  loading.value = true
  try {
    const data = await authApi.resetPassword({ token: token.value, password: password.value })
    toast.success(data.message || '密码重置成功，请重新登录')
    router.push('/login')
  } catch (err) {
    const msg = err.response?.data?.message
    toast.error(Array.isArray(msg) ? msg[0] : msg || '重置失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped lang="scss">
.auth-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  padding: $space-5;
  background: linear-gradient(135deg, var(--bg-warm), var(--bg-light));
  overflow: hidden;
}

.auth-bg {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.bg-circle {
  position: absolute;
  border-radius: 50%;
  opacity: 0.12;
}

.c1 {
  width: 350px;
  height: 350px;
  background: var(--primary);
  top: -90px;
  left: -100px;
}

.c2 {
  width: 280px;
  height: 280px;
  background: var(--primary-light);
  bottom: -80px;
  right: -60px;
}

.auth-card {
  position: relative;
  z-index: 1;
  width: min(430px, 100%);
  padding: $space-7 $space-6;
  cursor: default;

  &:hover {
    border-color: var(--border);
    box-shadow: $shadow-sm;
  }
}

.auth-header {
  text-align: center;
  margin-bottom: $space-6;

  h1 {
    font-size: $text-2xl;
    font-weight: 600;
    margin-bottom: 6px;
  }

  p {
    font-size: $text-sm;
    color: var(--text-muted);
  }
}

.auth-icon {
  width: 54px;
  height: 54px;
  margin: 0 auto $space-3;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: $primary-soft;
  color: var(--primary);
}

.input-wrap {
  position: relative;

  input {
    padding-right: 40px;
  }
}

.input-toggle {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  padding: 4px;
  color: var(--text-muted);

  &:hover {
    color: var(--text-primary);
  }
}

.auth-btn {
  width: 100%;
  height: 44px;
  margin-top: $space-2;
}

.auth-footer {
  text-align: center;
  margin-top: $space-5;
  font-size: $text-sm;
}
</style>
