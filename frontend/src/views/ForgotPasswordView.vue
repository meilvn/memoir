<template>
  <div class="auth-page">
    <div class="auth-bg">
      <div class="bg-circle c1"></div>
      <div class="bg-circle c2"></div>
    </div>

    <div class="auth-card card">
      <div class="auth-header">
        <span class="auth-icon"><AppIcon name="mail" :size="26" /></span>
        <h1 class="serif">找回密码</h1>
        <p>输入注册邮箱，获取密码重置凭证</p>
      </div>

      <form v-if="!submitted" @submit.prevent="handleSubmit">
        <div class="form-group">
          <label>邮箱</label>
          <input
            v-model.trim="email"
            type="email"
            placeholder="请输入注册时使用的邮箱"
            autocomplete="email"
            required
          />
        </div>
        <button type="submit" class="btn btn-primary auth-btn" :disabled="loading">
          {{ loading ? '提交中...' : '获取重置凭证' }}
        </button>
      </form>

      <template v-else>
        <div v-if="resetToken" class="token-box">
          <p class="token-title">重置凭证已生成</p>
          <p class="token-desc">开发环境暂未接入邮件服务，请使用下方凭证重置密码（24 小时内有效）。</p>
          <code class="token-value">{{ resetToken }}</code>
        </div>
        <div v-else class="hint-box">
          <p>{{ resultMessage }}</p>
          <p class="hint-extra">如果没有收到凭证，请确认该邮箱是否已注册。</p>
        </div>

        <button v-if="resetToken" class="btn btn-primary auth-btn" @click="goReset">
          去重置密码
        </button>
        <button v-else class="btn btn-secondary auth-btn" @click="submitted = false">
          重新填写邮箱
        </button>
      </template>

      <div class="auth-footer">
        <router-link to="/login">返回登录</router-link>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { authApi } from '@/api'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const toast = useToast()

const email = ref('')
const loading = ref(false)
const submitted = ref(false)
const resetToken = ref('')
const resultMessage = ref('')

async function handleSubmit() {
  loading.value = true
  try {
    const data = await authApi.forgotPassword({ email: email.value })
    resetToken.value = data.token || ''
    resultMessage.value = data.message || '如果邮箱存在，重置链接已发送'
    submitted.value = true
    toast.success(resultMessage.value)
  } catch (err) {
    const msg = err.response?.data?.message
    toast.error(Array.isArray(msg) ? msg[0] : msg || '提交失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

function goReset() {
  router.push({ name: 'ResetPassword', query: { token: resetToken.value } })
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

.auth-btn {
  width: 100%;
  height: 44px;
  margin-top: $space-2;
}

.token-box {
  padding: $space-4;
  border-radius: $radius-md;
  border: 1px dashed var(--border-strong);
  background: var(--bg-warm);
}

.token-title {
  font-size: $text-sm;
  font-weight: 600;
  margin-bottom: 6px;
}

.token-desc {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-bottom: $space-3;
}

.token-value {
  display: block;
  padding: 10px 12px;
  border-radius: $radius-sm;
  background: var(--bg-card);
  border: 1px solid var(--border);
  font-family: $font-mono;
  font-size: $text-xs;
  color: var(--text-secondary);
  word-break: break-all;
  user-select: all;
}

.hint-box {
  padding: $space-4;
  border-radius: $radius-md;
  border: 1px dashed var(--border-strong);
  background: var(--bg-warm);
  font-size: $text-sm;
  color: var(--text-secondary);

  .hint-extra {
    margin-top: 6px;
    font-size: $text-xs;
    color: var(--text-muted);
  }
}

.auth-footer {
  text-align: center;
  margin-top: $space-5;
  font-size: $text-sm;
}
</style>
