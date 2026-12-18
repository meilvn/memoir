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
            <template v-if="!editingNickname">
              <div class="name-row">
                <p class="profile-name">{{ displayName }}</p>
                <button
                  type="button"
                  class="edit-nick-btn"
                  title="编辑昵称"
                  :aria-label="'编辑昵称'"
                  @click="startEditNickname"
                >
                  <AppIcon name="edit" :size="16" />
                </button>
              </div>
              <p class="profile-email">{{ authStore.user?.email || '' }}</p>
              <span class="profile-role">{{ roleLabel }}</span>
              <p class="profile-hint">点击头像更换并裁剪，支持 JPG / PNG / WebP / GIF，不超过 5MB</p>
            </template>

            <template v-else>
              <div class="name-edit">
                <input
                  v-model="nicknameDraft"
                  class="nickname-input"
                  :class="{ error: nicknameError }"
                  type="text"
                  maxlength="50"
                  placeholder="给自己起个昵称"
                  autocomplete="off"
                  @input="nicknameError = false"
                  @keydown.enter="saveNickname"
                  @keydown.esc="cancelEditNickname"
                />
                <button
                  type="button"
                  class="btn btn-primary"
                  :disabled="!nicknameDraft.trim() || savingNickname"
                  @click="saveNickname"
                >
                  {{ savingNickname ? '保存中' : '保存' }}
                </button>
                <button type="button" class="btn btn-ghost" :disabled="savingNickname" @click="cancelEditNickname">
                  取消
                </button>
                <p v-if="nicknameError" class="nickname-error">昵称不能为空</p>
              </div>
              <p class="profile-email">{{ authStore.user?.email || '' }}</p>
              <span class="profile-role">{{ roleLabel }}</span>
              <p class="profile-hint">昵称最多 50 个字符，保存后在各处显示新昵称</p>
            </template>
          </div>
        </div>
      </div>
    </section>

    <!-- 家庭组 -->
    <section class="settings-section">
      <h2 class="section-title"><AppIcon name="home" :size="16" />家庭组</h2>
      <div v-if="myFamily?.family" class="settings-card card">
        <div class="family-head">
          <p class="family-name">{{ myFamily.family.name }}</p>
          <span class="family-count">{{ myFamily.members.length }} 位成员</span>
          <button
            v-if="canLeaveFamily"
            type="button"
            class="btn btn-ghost btn-sm leave-family-btn"
            :disabled="leavingFamily"
            @click="askLeaveFamily"
          >
            {{ leavingFamily ? '退出中…' : '退出家庭组' }}
          </button>
        </div>
        <div class="member-list">
          <div v-for="m in myFamily.members" :key="m.userId" class="member">
            <div class="member-avatar">
              <img v-if="memberAvatarUrl(m)" :src="memberAvatarUrl(m)" :alt="memberName(m)" />
              <span v-else>{{ memberInitial(m) }}</span>
            </div>
            <div class="member-info">
              <p class="member-name">
                {{ memberName(m) }}
                <span v-if="m.userId === authStore.user?.id" class="me-tag">我</span>
              </p>
              <p class="member-sub">{{ memberSub(m) }}</p>
            </div>
            <span
              class="role-tag"
              :class="m.role === 'OWNER' ? 'role-owner' : 'role-member'"
            >
              {{ memberRoleLabel(m.role) }}
            </span>
          </div>
        </div>

        <!-- 群主 / 管理员可生成或复制家庭邀请码 -->
        <div v-if="canManageInvite" class="invite-box">
          <div class="invite-head">
            <div>
              <p class="invite-title">邀请新家人加入</p>
              <p class="invite-desc">生成 8 位邀请码（7 天内有效），家人打开链接或输入即可共享回忆</p>
            </div>
            <button
              type="button"
              class="btn btn-secondary"
              :disabled="inviteLoading"
              @click="generateInvite"
            >
              {{ inviteLoading ? '生成中…' : activeInviteCode ? '刷新邀请码' : '生成邀请码' }}
            </button>
          </div>
          <div v-if="activeInviteCode" class="invite-result">
            <span class="invite-code-pill">{{ activeInviteCode }}</span>
            <span v-if="inviteExpireText" class="invite-expire">{{ inviteExpireText }}</span>
            <div class="invite-actions">
              <button type="button" class="btn btn-ghost btn-sm" @click="copyInviteCode">
                <AppIcon name="copy" :size="13" />复制邀请码
              </button>
              <button type="button" class="btn btn-primary btn-sm" @click="copyInviteLink">
                <AppIcon name="copy" :size="13" />复制邀请链接
              </button>
            </div>
          </div>
        </div>
      </div>
      <div v-else-if="!familyLoading" class="settings-card card empty-card">
        <div class="empty-icon"><AppIcon name="home" :size="24" /></div>
        <p class="empty-title">你还没有家庭组</p>
        <p class="empty-desc">可以自己创建一个家庭组，再邀请家人加入；也可以输入家人的邀请码加入。</p>
        <form class="inline-join-form" @submit.prevent="createMyFamily">
          <input
            v-model="newFamilyName"
            type="text"
            maxlength="50"
            class="join-code-input family-name-input"
            placeholder="给家庭组起个名字，如「我们的家」"
            autocomplete="off"
          />
          <button type="submit" class="btn btn-primary" :disabled="!newFamilyName.trim() || creatingFamily">
            {{ creatingFamily ? '创建中…' : '创建我的家庭组' }}
          </button>
        </form>
        <p class="empty-desc join-or">或者，输入家人发给你的 8 位邀请码加入</p>
        <form class="inline-join-form" @submit.prevent="joinFamilyInline">
          <input
            v-model="joinCode"
            type="text"
            maxlength="16"
            class="join-code-input"
            placeholder="输入 8 位邀请码"
            autocomplete="off"
            @input="joinCode = joinCode.toUpperCase().replace(/\s+/g, '')"
          />
          <button type="submit" class="btn btn-primary" :disabled="!joinCode.trim() || joiningFamily">
            {{ joiningFamily ? '加入中…' : '加入家庭组' }}
          </button>
        </form>
      </div>
    </section>

    <!-- 偏好设置 -->
    <section class="settings-section">
      <h2 class="section-title"><AppIcon name="sliders" :size="16" />偏好设置</h2>
      <div class="settings-card card">
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">长辈大字版（关怀模式）</p>
            <p class="setting-desc">放大全站文字与按钮触控区，增强文字对比度，让爸妈看得更舒服</p>
          </div>
          <label class="toggle">
            <input v-model="settingsStore.prefs.elderMode" type="checkbox" @change="onPrefsChange" />
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">自动播放幻灯片</p>
            <p class="setting-desc">在灯箱中打开图片时自动轮播</p>
          </div>
          <label class="toggle">
            <input v-model="settingsStore.prefs.autoplay" type="checkbox" @change="onPrefsChange" />
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">灯箱进度条</p>
            <p class="setting-desc">幻灯片播放时显示倒计时进度</p>
          </div>
          <label class="toggle">
            <input v-model="settingsStore.prefs.showProgress" type="checkbox" @change="onPrefsChange" />
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">动画效果</p>
            <p class="setting-desc">页面切换和元素入场动画</p>
          </div>
          <label class="toggle">
            <input v-model="settingsStore.prefs.animations" type="checkbox" @change="onPrefsChange" />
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

    <!-- 数据备份与恢复 -->
    <section class="settings-section">
      <h2 class="section-title"><AppIcon name="download" :size="16" />数据与安全</h2>
      <div class="settings-card card">
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">导出全部回忆（ZIP）</p>
            <p class="setting-desc">按年份/月份无损打包原图，并附带故事集（stories.md）与元数据</p>
          </div>
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="exportingAll"
            @click="exportAllMemories"
          >
            {{ exportingAll ? '打包中…' : '导出备份' }}
          </button>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">回收站</p>
            <p class="setting-desc">误删的照片会在此保留 30 天，可随时找回</p>
          </div>
          <router-link to="/trash" class="btn btn-ghost">前往查看</router-link>
        </div>
      </div>
    </section>

    <!-- 数据健康与本地快照（仅管理员可见，不打扰家人日常使用） -->
    <DataHealthCard v-if="isAdmin" />

    <!-- 桌面端体验（仅 Electron 客户端显示） -->
    <DesktopExperienceCard />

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
    <ConfirmDialog
      v-model="leaveConfirmOpen"
      title="退出家庭组"
      message="退出后，你在这个家庭组上传的内容会变成仅自己可见。确定退出吗？"
      confirm-text="确定退出"
      cancel-text="再想想"
      icon="logout"
      @confirm="doLeaveFamily"
    />

    <AvatarCropDialog
      v-model="cropOpen"
      :file="cropFile"
      @saved="authStore.setUser"
      @uploading-change="uploading = $event"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSettingsStore } from '@/stores/settings'
import { useToast } from 'vue-toastification'
import { usersApi, familiesApi, mediaApi, API_BASE, peekSignedUrl } from '@/api'
import { useSignedUrl, prefetchSignedUrls, signOne } from '@/composables/useSignedUrl'
import AppIcon from '@/components/AppIcon.vue'
import ChangePasswordModal from '@/components/ChangePasswordModal.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import AvatarCropDialog from '@/views/settings/AvatarCropDialog.vue'
import DataHealthCard from '@/views/settings/DataHealthCard.vue'
import DesktopExperienceCard from '@/views/settings/DesktopExperienceCard.vue'

const router = useRouter()
const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const toast = useToast()

const themeOptions = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
  { value: 'system', label: '跟随系统' },
]
const exportingAll = ref(false)
const isAdmin = computed(() => authStore.user?.role === 'ADMIN')

async function exportAllMemories() {
  if (exportingAll.value) return
  exportingAll.value = true
  toast.info('正在为你打包全部回忆 ZIP（含故事）…')
  try {
    const tag = new Date().toISOString().slice(0, 10)
    await mediaApi.exportZip({}, `family-memoir-backup-${tag}.zip`)
    toast.success('备份 ZIP 已开始下载')
  } catch (err) {
    toast.error(err?.message || '导出失败，请稍后重试')
  } finally {
    exportingAll.value = false
  }
}

const avatarText = computed(
  () => authStore.user?.nickname?.[0] || authStore.user?.username?.[0] || 'U',
)
const avatarUrl = useSignedUrl(() => authStore.user?.avatarUrl)

// ===== 昵称编辑 =====
const editingNickname = ref(false)
const nicknameDraft = ref('')
const nicknameError = ref(false)
const savingNickname = ref(false)

const displayName = computed(
  () => authStore.user?.nickname || authStore.user?.username || '用户',
)

function startEditNickname() {
  nicknameDraft.value = authStore.user?.nickname || ''
  nicknameError.value = false
  editingNickname.value = true
}

function cancelEditNickname() {
  editingNickname.value = false
  nicknameError.value = false
}

async function saveNickname() {
  const nickname = nicknameDraft.value.trim()
  if (!nickname) {
    nicknameError.value = true
    return
  }
  savingNickname.value = true
  try {
    const user = await usersApi.updateProfile({ nickname })
    authStore.setUser(user)
    editingNickname.value = false
    toast.success('昵称已更新')
  } catch (err) {
    const msg = err.response?.data?.message
    toast.error(Array.isArray(msg) ? msg[0] : msg || '昵称修改失败')
  } finally {
    savingNickname.value = false
  }
}

const fileInput = ref(null)
const uploading = ref(false)
const cropOpen = ref(false)
const cropFile = ref(null)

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
  cropFile.value = file
  cropOpen.value = true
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

// ===== 家庭组 =====
const myFamily = ref(null)
const familyLoading = ref(false)
const familySigned = ref(0)
const inviteLoading = ref(false)
const inviteData = ref(null)
const joinCode = ref('')
const joiningFamily = ref(false)
// 自助建组 / 退出（单组约束：已在组内需先退出）
const newFamilyName = ref('')
const creatingFamily = ref(false)
const leavingFamily = ref(false)
const leaveConfirmOpen = ref(false)

const canManageInvite = computed(() => {
  if (!myFamily.value?.family) return false
  if (authStore.user?.role === 'ADMIN') return true
  const me = (myFamily.value.members || []).find((m) => m.userId === authStore.user?.id)
  return me?.role === 'OWNER'
})

const activeInviteCode = computed(() => {
  if (inviteData.value?.inviteCode) return inviteData.value.inviteCode
  const f = myFamily.value?.family
  if (f?.inviteCode && f?.inviteExpiresAt && new Date(f.inviteExpiresAt).getTime() > Date.now()) {
    return f.inviteCode
  }
  return ''
})

const inviteExpireText = computed(() => {
  const exp = inviteData.value?.inviteExpiresAt || myFamily.value?.family?.inviteExpiresAt
  if (!exp) return ''
  const d = new Date(exp)
  if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) return ''
  return `有效期至 ${d.getMonth() + 1}月${d.getDate()}日`
})

async function generateInvite() {
  if (inviteLoading.value) return
  inviteLoading.value = true
  try {
    inviteData.value = await familiesApi.createInvite()
    toast.success('已生成新的家庭邀请码')
  } catch (err) {
    toast.error(err?.message || '生成邀请码失败')
  } finally {
    inviteLoading.value = false
  }
}

function copyInviteCode() {
  if (!activeInviteCode.value) return
  navigator.clipboard.writeText(activeInviteCode.value)
    .then(() => toast.success('邀请码已复制'))
    .catch(() => toast.error('复制失败，请手动复制'))
}

function copyInviteLink() {
  if (!activeInviteCode.value) return
  const link = `${window.location.origin}/join?code=${encodeURIComponent(activeInviteCode.value)}`
  navigator.clipboard.writeText(link)
    .then(() => toast.success('邀请链接已复制，发给家人即可加入'))
    .catch(() => toast.error('复制失败，请手动复制'))
}

const isFamilyOwner = computed(() => {
  const f = myFamily.value?.family
  if (!f) return false
  if (f.ownerId) return f.ownerId === authStore.user?.id
  const me = (myFamily.value?.members || []).find((m) => m.userId === authStore.user?.id)
  return me?.role === 'OWNER'
})

// 创建者不能自己退出（避免组里没有负责人），其余成员可以退出
const canLeaveFamily = computed(() => !!myFamily.value?.family && !isFamilyOwner.value)

async function createMyFamily() {
  const name = newFamilyName.value.trim()
  if (!name || creatingFamily.value) return
  creatingFamily.value = true
  try {
    const fam = await familiesApi.createMine(name)
    newFamilyName.value = ''
    await authStore.fetchMe().catch(() => {})
    await loadMyFamily()
    toast.success(`「${fam?.name || name}」已创建，现在可以邀请家人加入了`)
  } catch (err) {
    const msg = err?.response?.data?.message
    toast.error(Array.isArray(msg) ? msg[0] : msg || err?.message || '创建失败')
  } finally {
    creatingFamily.value = false
  }
}

function askLeaveFamily() {
  if (leavingFamily.value) return
  leaveConfirmOpen.value = true
}

async function doLeaveFamily() {
  if (leavingFamily.value) return
  leavingFamily.value = true
  try {
    await familiesApi.leaveMine()
    inviteData.value = null
    await authStore.fetchMe().catch(() => {})
    await loadMyFamily()
    toast.success('已退出家庭组')
  } catch (err) {
    const msg = err?.response?.data?.message
    toast.error(Array.isArray(msg) ? msg[0] : msg || err?.message || '退出失败')
  } finally {
    leavingFamily.value = false
  }
}

async function joinFamilyInline() {
  const code = joinCode.value.trim().toUpperCase()
  if (!code || joiningFamily.value) return
  joiningFamily.value = true
  try {
    const res = await familiesApi.joinByCode(code)
    joinCode.value = ''
    await authStore.fetchMe().catch(() => {})
    await loadMyFamily()
    toast.success(`欢迎加入「${res?.familyName || '家庭组'}」！`)
  } catch (err) {
    toast.error(err?.message || '邀请码无效或已过期')
  } finally {
    joiningFamily.value = false
  }
}

function memberName(m) {
  return m.nickname || m.username || '用户'
}
function memberInitial(m) {
  return (memberName(m)[0] || 'U').toUpperCase()
}
function memberRoleLabel(role) {
  return role === 'OWNER' ? '创建者' : '成员'
}
function memberSub(m) {
  return m.role === 'OWNER' ? '创建这个家庭组' : '家庭成员'
}
function memberAvatarUrl(m) {
  void familySigned.value
  const p = m?.avatarUrl
  if (!p) return ''
  if (/^https?:\/\//i.test(p)) return p
  const hit = peekSignedUrl(p)
  if (hit) return `${API_BASE}${hit}`
  signOne(p).then((s) => { if (s) familySigned.value++ })
  return ''
}

async function loadMyFamily() {
  familyLoading.value = true
  try {
    const data = await familiesApi.getMyFamily()
    myFamily.value = data || { family: null, members: [] }
    const paths = (myFamily.value.members || []).map((x) => x.avatarUrl).filter(Boolean)
    if (paths.length) {
      await prefetchSignedUrls(paths)
      familySigned.value++
    }
  } catch {
    myFamily.value = { family: null, members: [] }
  } finally {
    familyLoading.value = false
  }
}

const roleLabel = computed(() => ({
  ADMIN: '管理员',
  USER: '普通用户',
}[authStore.user?.role] || '用户'))

onMounted(async () => {
  // 确保用户信息已加载（管理员卡片依赖 role）
  if (!authStore.user && authStore.isLoggedIn) {
    await authStore.fetchMe().catch(() => {})
  }
  loadMyFamily()
})

function onPrefsChange() {
  settingsStore.savePrefs()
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
    background: rgba(var(--success-rgb), 0.12);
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

.name-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 2px;
}

.edit-nick-btn {
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--primary-text);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background 0.12s $ease-out;

  &:hover {
    background: var(--primary-soft);
  }
}

.name-edit {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 2px;
}

.nickname-input {
  flex: 1;
  min-width: 180px;
  max-width: 320px;
  padding: 9px 12px;
  font-size: $text-base;
  color: var(--text-primary);
  background: var(--bg-warm);
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  outline: none;
  transition: border-color 0.12s $ease-out, box-shadow 0.12s $ease-out;

  &:focus {
    border-color: var(--primary);
    background: var(--bg-card);
    box-shadow: 0 0 0 3px rgba(var(--primary-rgb), 0.15);
  }

  &.error {
    border-color: var(--error);
  }
}

.nickname-error {
  width: 100%;
  font-size: $text-xs;
  color: var(--error);
  margin-top: 2px;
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

/* ===== 家庭组 ===== */
.family-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: $space-4 $space-5 $space-3;
}

.family-name {
  font-size: $text-lg;
  font-weight: 600;
}

.family-count {
  font-size: $text-xs;
  color: var(--primary-text);
  background: $primary-soft;
  padding: 3px 10px;
  border-radius: $radius-full;
  font-weight: 500;
}

.member-list {
  padding-bottom: $space-2;
}

.member {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: $space-3 $space-5;
  border-top: 1px solid var(--border);
}

.member-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--primary);
  color: #fff;
  font-size: $text-base;
  font-weight: 600;
  flex-shrink: 0;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.member-info {
  flex: 1;
  min-width: 0;
}

.member-name {
  font-size: $text-base;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
}

.me-tag {
  font-size: $text-xs;
  color: var(--primary-text);
  background: $primary-soft;
  padding: 1px 8px;
  border-radius: $radius-full;
}

.member-sub {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-top: 2px;
}

.role-tag {
  font-size: $text-xs;
  padding: 3px 10px;
  border-radius: $radius-full;
  font-weight: 500;
}

.role-owner {
  background: $primary-soft;
  color: var(--primary-text);
}

.role-member {
  background: var(--bg-light);
  color: var(--text-secondary);
}

.empty-card {
  padding: $space-5;
  text-align: center;
}

.empty-icon {
  width: 48px;
  height: 48px;
  margin: 0 auto $space-3;
  border-radius: 50%;
  background: var(--bg-light);
  display: grid;
  place-items: center;
  color: var(--text-muted);
}

.empty-title {
  font-size: $text-base;
  font-weight: 500;
  margin-bottom: 4px;
}

.empty-desc {
  font-size: $text-sm;
  color: var(--text-muted);
  line-height: 1.7;
}

.leave-family-btn {
  margin-left: auto;
  color: var(--text-muted);

  &:hover {
    color: var(--error);
    background: rgba(var(--error-rgb), 0.08);
  }
}

.join-or {
  margin-top: $space-4;
}

.invite-box {
  padding: $space-4 $space-5;
  border-top: 1px solid var(--border);
  background: color-mix(in srgb, var(--primary) 4%, var(--bg-card));
}

.invite-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  flex-wrap: wrap;
}

.invite-title {
  font-size: $text-sm;
  font-weight: 600;
  color: var(--text-primary);
}

.invite-desc {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-top: 2px;
}

.invite-result {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: $space-3;
  margin-top: $space-3;
  padding: $space-3;
  border-radius: $radius-md;
  background: var(--bg-card);
  border: 1px dashed var(--border);
}

.invite-code-pill {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: $text-lg;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: var(--primary);
}

.invite-expire {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-right: auto;
}

.invite-actions {
  display: flex;
  gap: 8px;
}

.btn-sm {
  padding: 5px 10px;
  font-size: $text-xs;
}

.inline-join-form {
  display: flex;
  justify-content: center;
  gap: $space-2;
  margin-top: $space-4;
  flex-wrap: wrap;
}

/* 家庭组名字输入：比 8 位邀请码输入更宽，避免被截断 */
.join-code-input.family-name-input {
  width: 300px;
  max-width: 100%;
  font-family: inherit;
  letter-spacing: normal;
  text-align: left;
}
.join-code-input {
  width: 200px;
  padding: 8px 12px;
  border-radius: $radius-md;
  border: 1px solid var(--border);
  background: var(--bg-light);
  color: var(--text-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: 0.12em;
  text-align: center;
  font-size: $text-sm;

  &:focus {
    outline: none;
    border-color: var(--primary);
  }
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
  .profile-row,
  .member,
  .family-head,
  .empty-card {
    padding: $space-3 $space-4;
  }

  /* 手机：头像居中在上 */
  .profile-row {
    flex-direction: column;
    text-align: center;
  }

  .name-row,
  .name-edit {
    justify-content: center;
  }

  .nickname-input {
    max-width: 100%;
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
