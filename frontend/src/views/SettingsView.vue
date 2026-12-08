<template>
  <div class="settings-page">
    <h1 class="page-title serif">设置</h1>

    <!-- 用户资料 -->
    <section class="settings-section">
      <h2 class="section-title"><AppIcon name="user" :size="16" />个人资料</h2>
      <div class="settings-card card">
        <div class="profile-row">
          <button
            type="button"
            class="profile-avatar"
            :disabled="uploading"
            title="更换头像"
            @click="fileInput?.click()"
          >
            <img v-if="avatarUrl" :src="avatarUrl" alt="头像" />
            <span v-else>{{ avatarText }}</span>
            <span class="avatar-mask"><AppIcon name="camera" :size="16" /></span>
          </button>
          <input
            ref="fileInput"
            class="file-input"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            @change="onAvatarChange"
          />
          <div class="profile-info">
            <p class="profile-name">{{ authStore.user?.nickname || authStore.user?.username || '用户' }}</p>
            <p class="profile-email">{{ authStore.user?.email || '' }}</p>
            <span class="profile-role">{{ roleLabel }}</span>
            <p class="profile-hint">点击头像更换，支持 JPG / PNG / WebP / GIF，不超过 5MB</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 偏好设置 -->
    <section class="settings-section">
      <h2 class="section-title"><AppIcon name="sliders" :size="16" />偏好设置</h2>
      <div class="settings-card card">
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">自动播放幻灯片</p>
            <p class="setting-desc">在灯箱中打开图片时自动轮播</p>
          </div>
          <label class="toggle">
            <input v-model="prefs.autoplay" type="checkbox" @change="savePrefs" />
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">灯箱进度条</p>
            <p class="setting-desc">幻灯片播放时显示倒计时进度</p>
          </div>
          <label class="toggle">
            <input v-model="prefs.showProgress" type="checkbox" @change="savePrefs" />
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">动画效果</p>
            <p class="setting-desc">页面切换和元素入场动画</p>
          </div>
          <label class="toggle">
            <input v-model="prefs.animations" type="checkbox" @change="savePrefs" />
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>
    </section>

    <!-- 外观 -->
    <section class="settings-section">
      <h2 class="section-title"><AppIcon name="sliders" :size="16" />外观</h2>
      <div class="settings-card card">
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">主题模式</p>
            <p class="setting-desc">跟随系统会自动匹配浅色 / 深色</p>
          </div>
          <div class="theme-switch" role="radiogroup" aria-label="主题模式">
            <button
              v-for="opt in themeOptions"
              :key="opt.value"
              class="theme-option"
              :class="{ active: settingsStore.theme === opt.value }"
              role="radio"
              :aria-checked="settingsStore.theme === opt.value"
              @click="settingsStore.setTheme(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- 账号安全 -->
    <section class="settings-section">
      <h2 class="section-title"><AppIcon name="check" :size="16" />账号安全</h2>
      <div class="settings-card card">
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">登录状态</p>
            <p class="setting-desc">Token 有效期 7 天</p>
          </div>
          <span class="status-badge online">已登录</span>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">修改密码</p>
            <p class="setting-desc">定期更换密码，保护账号安全</p>
          </div>
          <button class="btn btn-ghost" @click="pwdOpen = true">修改</button>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">退出登录</p>
            <p class="setting-desc">清除本地登录状态</p>
          </div>
          <button class="btn btn-ghost danger" @click="handleLogout">退出</button>
        </div>
      </div>
    </section>

    <ChangePasswordModal v-model="pwdOpen" :saving="pwdSaving" @save="handleChangePassword" />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSettingsStore } from '@/stores/settings'
import { useToast } from 'vue-toastification'
import { usersApi } from '@/api'
import { useSignedUrl } from '@/composables/useSignedUrl'
import AppIcon from '@/components/AppIcon.vue'
import ChangePasswordModal from '@/components/ChangePasswordModal.vue'

const router = useRouter()
const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const toast = useToast()

const themeOptions = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
  { value: 'system', label: '跟随系统' },
]

const avatarText = computed(
  () => authStore.user?.nickname?.[0] || authStore.user?.username?.[0] || 'U',
)
const avatarUrl = useSignedUrl(() => authStore.user?.avatarUrl)

const fileInput = ref(null)
const uploading = ref(false)

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const AVATAR_MAX_SIZE = 5 * 1024 * 1024

async function onAvatarChange(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  if (!AVATAR_TYPES.includes(file.type)) {
    toast.error('仅支持 JPG / PNG / WebP / GIF 图片')
    return
  }
  if (file.size > AVATAR_MAX_SIZE) {
    toast.error('图片不能超过 5MB')
    return
  }

  uploading.value = true
  try {
    const user = await usersApi.uploadAvatar(file)
    authStore.setUser(user)
    toast.success('头像已更新')
  } catch (err) {
    const msg = err.response?.data?.message
    toast.error(typeof msg === 'string' ? msg : '头像上传失败')
  } finally {
    uploading.value = false
  }
}

// ===== 修改密码 =====
const pwdOpen = ref(false)
const pwdSaving = ref(false)

async function handleChangePassword({ currentPassword, newPassword }) {
  pwdSaving.value = true
  try {
    const data = await usersApi.changePassword({ currentPassword, newPassword })
    toast.success(data.message || '密码已更新')
    pwdOpen.value = false
  } catch (err) {
    const msg = err.response?.data?.message
    toast.error(Array.isArray(msg) ? msg[0] : msg || '密码修改失败')
  } finally {
    pwdSaving.value = false
  }
}

const roleLabel = {
  ADMIN: '管理员',
  USER: '普通用户',
}[authStore.user?.role] || '用户'

const prefs = reactive({
  autoplay: true,
  showProgress: true,
  animations: true,
})

onMounted(() => {
  try {
    const saved = JSON.parse(localStorage.getItem('memoir-prefs') || '{}')
    Object.assign(prefs, saved)
  } catch {
    // ignore
  }

  // 确保用户信息已加载
  if (!authStore.user && authStore.isLoggedIn) {
    authStore.fetchMe().catch(() => {})
  }
})

function savePrefs() {
  localStorage.setItem('memoir-prefs', JSON.stringify(prefs))
  toast.success('偏好已保存')
}

function handleLogout() {
  authStore.logout()
  toast.success('已退出登录')
  router.push('/login')
}
</script>

<style scoped lang="scss">
.settings-page {
  max-width: 720px;
  margin: 0 auto;
}

.page-title {
  font-size: $text-3xl;
  font-weight: 600;
  margin-bottom: $space-6;
}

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

/* 开关按钮 */
.toggle {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  flex-shrink: 0;
  cursor: pointer;

  input {
    opacity: 0;
    width: 0;
    height: 0;
  }

  .toggle-slider {
    position: absolute;
    inset: 0;
    background: var(--border-strong);
    border-radius: $radius-full;
    transition: $transition-fast;

    &::before {
      content: '';
      position: absolute;
      top: 3px;
      left: 3px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #fff;
      transition: $transition-fast;
    }
  }

  input:checked + .toggle-slider {
    background: var(--primary);

    &::before {
      transform: translateX(20px);
    }
  }
}

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px $space-3;
  border-radius: $radius-full;
  font-size: $text-xs;
  font-weight: 500;

  &.online {
    background: rgba(var(--success), 0.12);
    color: var(--success);

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--success);
    }
  }
}

.btn.danger {
  color: var(--error);

  &:hover {
    background: rgba(var(--error-rgb), 0.08);
  }
}

/* 用户资料 */
.profile-row {
  display: flex;
  align-items: center;
  gap: $space-4;
  padding: $space-4 $space-5;
}

.profile-avatar {
  position: relative;
  width: 64px;
  height: 64px;
  padding: 0;
  border: none;
  border-radius: 50%;
  overflow: hidden;
  background: var(--primary);
  color: #fff;
  display: grid;
  place-items: center;
  font-size: $text-xl;
  font-weight: 600;
  font-family: $font-serif;
  flex-shrink: 0;
  cursor: pointer;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  &:disabled {
    cursor: progress;
  }

  &:hover .avatar-mask {
    opacity: 1;
  }
}

.avatar-mask {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(0, 0, 0, 0.42);
  color: #fff;
  opacity: 0;
  transition: $transition-fast;
}

.file-input {
  display: none;
}

.profile-hint {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-top: 6px;
}

.profile-name {
  font-size: $text-lg;
  font-weight: 600;
  margin-bottom: 2px;
}

.profile-email {
  font-size: $text-sm;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.profile-role {
  display: inline-block;
  font-size: $text-xs;
  padding: 2px 10px;
  border-radius: $radius-full;
  background: $primary-soft;
  color: var(--primary);
  font-weight: 500;
}

.theme-switch {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  background: var(--bg-light);
  border: 1px solid var(--border);
  border-radius: $radius-md;
}

.theme-option {
  padding: 6px 16px;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-size: $text-sm;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.12s cubic-bezier(0.22, 1, 0.36, 1);
}

.theme-option:hover {
  color: var(--text-primary);
}

.theme-option.active {
  background: var(--bg-card);
  color: var(--primary-text);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

/* ===== 移动端适配 ===== */
@media (max-width: $bp-mobile) {
  .page-title {
    font-size: $text-2xl;
    margin-bottom: $space-4;
  }

  .setting-item,
  .profile-row {
    padding: $space-3 $space-4;
  }

  /* 手机：头像居中在上 */
  .profile-row {
    flex-direction: column;
    text-align: center;
  }

  /* 主题切换在窄屏下占满整行 */
  .setting-item:has(.theme-switch) {
    flex-wrap: wrap;
  }

  .theme-switch {
    width: 100%;

    .theme-option {
      flex: 1;
    }
  }

  .profile-hint {
    display: none;
  }
}
</style>
