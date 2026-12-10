<template>
  <div class="join-page">
    <section class="join-card card">
      <div class="join-icon">
        <AppIcon name="home" :size="26" />
      </div>
      <p class="eyebrow">Family Invite</p>
      <h1 class="join-title serif">加入家庭组</h1>
      <p class="join-desc">
        输入家人发给你的 8 位邀请码，即可与家人共享照片、视频、相册和故事接龙。
      </p>

      <div v-if="authStore.hasFamily" class="already-box">
        <p class="already-text">你当前已经加入了一个家庭组，可以在设置页查看成员或邀请更多家人。</p>
        <div class="already-actions">
          <router-link to="/settings" class="btn btn-primary">前往设置</router-link>
          <router-link to="/" class="btn btn-ghost">返回首页</router-link>
        </div>
      </div>

      <form v-else class="join-form" @submit.prevent="submitJoin">
        <label class="join-label" for="invite-code-input">家庭邀请码</label>
        <input
          id="invite-code-input"
          v-model="code"
          class="code-input"
          type="text"
          maxlength="16"
          placeholder="例如：AB3D9K2M"
          autocomplete="off"
          spellcheck="false"
          @input="code = code.toUpperCase().replace(/\s+/g, '')"
        />
        <p v-if="errorMsg" class="error-tip">{{ errorMsg }}</p>

        <div class="form-actions">
          <button type="submit" class="btn btn-primary submit-btn" :disabled="!code.trim() || joining">
            <AppIcon name="check" :size="15" />
            <span>{{ joining ? '正在加入…' : '确认加入家庭组' }}</span>
          </button>
          <router-link to="/settings" class="btn btn-ghost">返回设置</router-link>
        </div>
      </form>
    </section>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { familiesApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { celebrateMascot } from '@/composables/useMascot'
import AppIcon from '@/components/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const authStore = useAuthStore()

const code = ref('')
const joining = ref(false)
const errorMsg = ref('')

onMounted(() => {
  const q = String(route.query.code || '').trim().toUpperCase()
  if (q) code.value = q
})

async function submitJoin() {
  const trimmed = code.value.trim().toUpperCase()
  if (!trimmed || joining.value) return
  joining.value = true
  errorMsg.value = ''
  try {
    const res = await familiesApi.joinByCode(trimmed)
    await authStore.fetchMe().catch(() => {})
    toast.success(
      res?.alreadyMember
        ? `你已在「${res.familyName}」家庭组中`
        : `欢迎加入「${res?.familyName || '家庭组'}」！`,
    )
    celebrateMascot('story')
    router.replace('/settings')
  } catch (err) {
    errorMsg.value = err?.message || '邀请码无效或已过期，请向家人重新获取'
  } finally {
    joining.value = false
  }
}
</script>

<style scoped lang="scss">
.join-page {
  max-width: 520px;
  margin: $space-6 auto;
}

.join-card {
  padding: $space-7 $space-6;
  text-align: center;
}

.join-icon {
  width: 56px;
  height: 56px;
  margin: 0 auto $space-3;
  border-radius: 50%;
  background: $primary-soft;
  color: var(--primary);
  display: grid;
  place-items: center;
}

.eyebrow {
  font-size: $text-xs;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: 6px;
}

.join-title {
  font-size: $text-2xl;
  font-weight: 600;
  margin-bottom: $space-2;
}

.join-desc {
  font-size: $text-sm;
  color: var(--text-secondary);
  line-height: 1.7;
  max-width: 380px;
  margin: 0 auto $space-6;
}

.join-form {
  text-align: left;
}

.join-label {
  display: block;
  font-size: $text-xs;
  font-weight: 600;
  color: var(--text-secondary);
  letter-spacing: 0.06em;
  margin-bottom: 8px;
}

.code-input {
  width: 100%;
  padding: 14px 16px;
  border-radius: $radius-md;
  border: 1.5px solid var(--border);
  background: var(--bg-light);
  color: var(--text-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: $text-xl;
  font-weight: 600;
  letter-spacing: 0.22em;
  text-align: center;
  transition: border-color 0.15s $ease-out, box-shadow 0.15s $ease-out;

  &:focus {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px $primary-soft;
  }

  &::placeholder {
    font-size: $text-sm;
    letter-spacing: 0.06em;
    font-weight: 400;
    color: var(--text-muted);
  }
}

.error-tip {
  margin-top: $space-2;
  font-size: $text-xs;
  color: var(--danger);
  text-align: center;
}

.form-actions {
  display: flex;
  flex-direction: column;
  gap: $space-2;
  margin-top: $space-5;
}

.submit-btn {
  width: 100%;
  justify-content: center;
  padding: 12px 18px;
}

.already-box {
  padding: $space-4;
  border-radius: $radius-md;
  background: var(--bg-light);
}

.already-text {
  font-size: $text-sm;
  color: var(--text-secondary);
  margin-bottom: $space-4;
  line-height: 1.6;
}

.already-actions {
  display: flex;
  justify-content: center;
  gap: $space-2;
}
</style>
