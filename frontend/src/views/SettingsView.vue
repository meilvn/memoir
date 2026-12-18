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
    <section v-if="isAdmin" class="settings-section">
      <h2 class="section-title"><AppIcon name="check" :size="16" />数据健康与本地快照</h2>
      <div class="settings-card card health-card">
        <div class="health-head">
          <div class="health-status">
            <span class="health-dot" :class="`status-${healthStatus}`"></span>
            <div>
              <p class="health-title">{{ healthLabel }}</p>
              <p class="health-sub">{{ healthCheckedAt }}</p>
            </div>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="healthLoading"
            @click="loadHealth"
          >
            {{ healthLoading ? '体检中…' : '重新体检' }}
          </button>
        </div>

        <ul v-if="health?.messages?.length" class="health-messages">
          <li v-for="(msg, i) in health.messages" :key="i">{{ msg }}</li>
        </ul>
        <p v-else class="health-sub">点击「重新体检」查看数据库与文件的健康状况</p>

        <div v-if="health" class="health-metrics">
          <div class="metric">
            <span class="metric-label">数据库完整性</span>
            <span class="metric-value" :class="{ bad: health.database.integrity !== 'ok' }">
              {{ health.database.integrity === 'ok' ? '完好' : health.database.integrity }}
            </span>
          </div>
          <div class="metric">
            <span class="metric-label">缺失文件</span>
            <span class="metric-value" :class="{ bad: missingTotal > 0 }">{{ missingTotal }}</span>
          </div>
          <div class="metric">
            <span class="metric-label">照片 / 视频</span>
            <span class="metric-value">{{ health.database.counts.media ?? '—' }}</span>
          </div>
          <div class="metric">
            <span class="metric-label">故事</span>
            <span class="metric-value">{{ health.database.counts.notes ?? '—' }}</span>
          </div>
        </div>

        <div v-if="health" class="storage-grid">
          <div v-for="s in storageItems" :key="s.key" class="storage-item">
            <span>{{ s.label }}</span>
            <strong>{{ s.value }}</strong>
          </div>
        </div>

        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">本地快照</p>
            <p class="setting-desc">定时热备自动保留最近 7 份，可随时下载 .db 做异地冷备</p>
          </div>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="backingUp"
            @click="doBackup"
          >
            {{ backingUp ? '备份中…' : '立即热备' }}
          </button>
        </div>

        <div v-if="backups.length" class="backup-list">
          <div v-for="b in backups" :key="b.filename" class="backup-row">
            <div class="backup-info">
              <span class="backup-name">{{ formatBackupTime(b.createdAt) }}</span>
              <span class="backup-tag" :class="`tag-${b.source}`">{{ backupSourceLabel(b.source) }}</span>
              <span class="backup-size">{{ formatBytes(b.sizeBytes) }}</span>
            </div>
            <div class="backup-actions">
              <button
                class="btn btn-ghost btn-sm"
                :disabled="downloading === b.filename"
                @click="downloadBackup(b)"
              >
                {{ downloading === b.filename ? '下载中…' : '下载' }}
              </button>
              <button
                class="btn btn-ghost btn-sm danger"
                :disabled="deleting === b.filename"
                @click="deleteBackup(b)"
              >
                {{ deleting === b.filename ? '删除中…' : '删除' }}
              </button>
            </div>
          </div>
        </div>
        <p v-else class="backup-empty">还没有本地快照，点击「立即热备」生成第一份。</p>

        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">空间整理（孤儿文件清扫）</p>
            <p class="setting-desc">清理数据库已无引用的残留原图与缩略图，先预检再确认</p>
          </div>
          <button
            v-if="!cleanupPreview"
            type="button"
            class="btn btn-ghost btn-sm"
            :disabled="cleanupBusy"
            @click="precheckCleanup"
          >
            {{ cleanupBusy ? '扫描中…' : '预检看看' }}
          </button>
          <div v-else class="cleanup-actions">
            <button class="btn btn-ghost btn-sm" :disabled="cleanupBusy" @click="cleanupPreview = null">取消</button>
            <button class="btn btn-secondary btn-sm" :disabled="cleanupBusy" @click="confirmCleanup">
              {{ cleanupBusy ? '清理中…' : `确认清理 ${cleanupPreview.orphans.length} 个` }}
            </button>
          </div>
        </div>
        <p v-if="cleanupResult" class="cleanup-result">{{ cleanupResult }}</p>

        <div v-if="isElectron" class="setting-item">
          <div class="setting-info">
            <p class="setting-label">数据保存目录</p>
            <p class="setting-desc">{{ dataDir || '正在读取…' }}</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" @click="openDataFolder">打开文件夹</button>
        </div>
      </div>
    </section>

    <!-- 桌面端体验（仅 Electron 客户端显示） -->
    <section v-if="isElectron" class="settings-section">
      <h2 class="section-title"><AppIcon name="sparkle" :size="16" />桌面端体验</h2>
      <div class="settings-card card">
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">关闭窗口时最小化到系统托盘</p>
            <p class="setting-desc">点击关闭按钮时留在托盘运行，可随时快速打开或退出</p>
          </div>
          <label class="toggle">
            <input v-model="desktopPrefs.minimizeToTray" type="checkbox" @change="saveDesktopPrefs" />
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">每日「历史上的今天」提醒</p>
            <p class="setting-desc">当往年的今天存有照片时，发送一次轻柔的系统桌面通知</p>
          </div>
          <label class="toggle">
            <input v-model="desktopPrefs.onThisDayNotify" type="checkbox" @change="saveDesktopPrefs" />
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div class="setting-item">
          <div class="setting-info">
            <p class="setting-label">局域网家庭共享（手机 / 浏览器访问）</p>
            <p class="setting-desc">开启后，本机浏览器以及同一 Wi-Fi 下的手机、平板、电视都能直接打开相册并上传照片</p>
          </div>
          <label class="toggle">
            <input v-model="desktopPrefs.lanShare" type="checkbox" @change="saveDesktopPrefs" />
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div v-if="lanInfo.localUrl" class="lan-panel">
          <div class="lan-row">
            <span class="lan-label">本机浏览器</span>
            <code class="lan-url">{{ lanInfo.localUrl }}</code>
            <div class="lan-actions">
              <button type="button" class="btn btn-ghost btn-sm" @click="openLanUrl(lanInfo.localUrl)">打开</button>
              <button type="button" class="btn btn-ghost btn-sm" @click="copyLanUrl(lanInfo.localUrl)">复制</button>
            </div>
          </div>
          <template v-if="lanInfo.enabled">
            <div v-for="url in lanInfo.lanUrls" :key="url" class="lan-row">
              <span class="lan-label">手机 / 局域网</span>
              <code class="lan-url">{{ url }}</code>
              <div class="lan-actions">
                <button type="button" class="btn btn-ghost btn-sm" @click="copyLanUrl(url)">复制</button>
              </div>
            </div>
            <p v-if="!lanInfo.lanUrls.length" class="lan-hint">
              暂未检测到局域网 IP，请确认电脑已连接 Wi-Fi 或网线，然后重新开关一次局域网共享。
            </p>
            <p v-else class="lan-hint">
              手机连同一个 Wi-Fi 后，在浏览器输入上方地址即可看图、传图。首次开启如弹出 Windows 防火墙提示，请勾选「专用网络」并允许访问。
            </p>
          </template>
          <p v-else class="lan-hint">
            已关闭局域网共享，目前仅限这台电脑自己访问。
          </p>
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
    <ConfirmDialog
      v-model="backupDeleteOpen"
      title="删除本地快照"
      :message="backupDeleteTarget ? `确定删除 ${formatBackupTime(backupDeleteTarget.createdAt)} 的快照吗？此操作不可恢复。` : ''"
      confirm-text="确认删除"
      @confirm="executeDeleteBackup"
    />

    <ConfirmDialog
      v-model="leaveConfirmOpen"
      title="退出家庭组"
      message="退出后，你在这个家庭组上传的内容会变成仅自己可见。确定退出吗？"
      confirm-text="确定退出"
      cancel-text="再想想"
      icon="logout"
      @confirm="doLeaveFamily"
    />

    <Teleport to="body">
      <div v-if="cropOpen" class="avatar-crop-overlay" @click.self="cancelCrop">
        <div class="avatar-crop-dialog" role="dialog" aria-modal="true" aria-label="裁剪头像">
          <div class="avatar-crop-head">
            <h3>裁剪头像</h3>
            <button type="button" class="crop-close" :disabled="cropUploading" aria-label="关闭" @click="cancelCrop">
              <AppIcon name="close" :size="16" />
            </button>
          </div>
          <div
            class="avatar-crop-stage"
            :style="{ width: `${CROP_STAGE}px`, height: `${CROP_STAGE}px` }"
            @pointerdown="onCropPointerDown"
            @pointermove="onCropPointerMove"
            @pointerup="onCropPointerUp"
            @pointercancel="onCropPointerUp"
            @wheel.prevent="onCropWheel"
          >
            <img
              v-if="cropSrc"
              ref="cropImgEl"
              :src="cropSrc"
              :style="cropImageStyle"
              alt="裁剪预览"
              draggable="false"
              @load="onCropImageLoad"
              @dragstart.prevent
            />
          </div>
          <p class="avatar-crop-tip">拖动图片选择任意位置，可用滑块或双指缩放</p>
          <div class="avatar-crop-zoom">
            <span>缩放</span>
            <input
              type="range"
              min="1"
              max="4"
              step="0.01"
              :value="cropZoom"
              :disabled="cropUploading || !cropReady"
              aria-label="缩放头像"
              @input="onCropZoomInput"
            />
          </div>
          <div class="avatar-crop-actions">
            <button type="button" class="btn btn-ghost" :disabled="cropUploading" @click="cancelCrop">取消</button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="cropUploading || !cropReady"
              @click="confirmCrop"
            >
              {{ cropUploading ? '保存中…' : '保存头像' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSettingsStore } from '@/stores/settings'
import { useToast } from 'vue-toastification'
import { usersApi, familiesApi, mediaApi, maintenanceApi, API_BASE, peekSignedUrl } from '@/api'
import { useSignedUrl, prefetchSignedUrls, signOne } from '@/composables/useSignedUrl'
import AppIcon from '@/components/AppIcon.vue'
import ChangePasswordModal from '@/components/ChangePasswordModal.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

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
const isElectron = Boolean(typeof window !== 'undefined' && window.electronAPI?.isElectron)
const desktopPrefs = ref({ minimizeToTray: true, onThisDayNotify: true, lanShare: true })
const lanInfo = ref({ enabled: false, port: 8088, localUrl: '', lanUrls: [] })

// ===== 数据健康与本地快照（管理员） =====
const isAdmin = computed(() => authStore.user?.role === 'ADMIN')
const dataDir = ref(typeof window !== 'undefined' ? window.electronAPI?.dataDir || '' : '')
const health = ref(null)
const healthLoading = ref(false)
const backups = ref([])
const backingUp = ref(false)
const downloading = ref('')
const deleting = ref('')
const backupDeleteOpen = ref(false)
const backupDeleteTarget = ref(null)
const cleanupPreview = ref(null)
const cleanupBusy = ref(false)
const cleanupResult = ref('')

const healthStatus = computed(() => health.value?.status || 'unknown')
const healthLabel = computed(
  () => ({ healthy: '健康', warning: '需留意', error: '异常' }[healthStatus.value] || '未体检'),
)
const healthCheckedAt = computed(() =>
  health.value?.checkedAt
    ? `体检于 ${new Date(health.value.checkedAt).toLocaleString('zh-CN', { hour12: false })}`
    : '',
)
const missingTotal = computed(
  () =>
    (health.value?.files?.missingOriginals || 0) + (health.value?.files?.missingThumbnails || 0),
)
const storageItems = computed(() => {
  const s = health.value?.storage
  if (!s) return []
  return [
    { key: 'uploads', label: '原图', value: formatBytes(s.uploadsBytes) },
    { key: 'thumbnails', label: '缩略图', value: formatBytes(s.thumbnailsBytes) },
    { key: 'database', label: '数据库', value: formatBytes(s.databaseBytes) },
    { key: 'backups', label: '快照', value: formatBytes(s.backupsBytes) },
  ]
})

function formatBytes(n) {
  const v = Number(n) || 0
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
  if (v < 1024 * 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)} MB`
  return `${(v / 1024 / 1024 / 1024).toFixed(2)} GB`
}
function formatBackupTime(iso) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false })
}
function backupSourceLabel(source) {
  return { auto: '自动', manual: '手动', 'pre-migrate': '升级保底' }[source] || source
}

async function loadHealth() {
  if (!isAdmin.value || healthLoading.value) return
  healthLoading.value = true
  try {
    const data = await maintenanceApi.health()
    health.value = data
    backups.value = data.backups || []
  } catch (err) {
    toast.error(err?.message || '健康体检失败，请稍后重试')
  } finally {
    healthLoading.value = false
  }
}

async function doBackup() {
  if (backingUp.value) return
  backingUp.value = true
  try {
    await maintenanceApi.backup()
    toast.success('本地快照已生成')
    await loadHealth()
  } catch (err) {
    toast.error(err?.message || '热备失败，请稍后重试')
  } finally {
    backingUp.value = false
  }
}

async function downloadBackup(b) {
  downloading.value = b.filename
  try {
    await maintenanceApi.download(b.filename)
    toast.success('快照已开始下载')
  } catch (err) {
    toast.error(err?.message || '下载失败')
  } finally {
    downloading.value = ''
  }
}

function deleteBackup(b) {
  backupDeleteTarget.value = b
  backupDeleteOpen.value = true
}

async function executeDeleteBackup() {
  const b = backupDeleteTarget.value
  if (!b) return
  deleting.value = b.filename
  try {
    await maintenanceApi.remove(b.filename)
    toast.success('快照已删除')
    await loadHealth()
  } catch (err) {
    toast.error(err?.message || '删除失败')
  } finally {
    deleting.value = ''
    backupDeleteTarget.value = null
  }
}

async function precheckCleanup() {
  cleanupBusy.value = true
  cleanupResult.value = ''
  try {
    cleanupPreview.value = await maintenanceApi.cleanupOrphans(true)
  } catch (err) {
    toast.error(err?.message || '预检失败')
  } finally {
    cleanupBusy.value = false
  }
}

async function confirmCleanup() {
  cleanupBusy.value = true
  try {
    const report = await maintenanceApi.cleanupOrphans(false)
    cleanupResult.value = `已清理 ${report.deleted} 个残留文件，释放 ${formatBytes(report.reclaimedBytes)}`
    cleanupPreview.value = null
    await loadHealth()
  } catch (err) {
    toast.error(err?.message || '清理失败')
  } finally {
    cleanupBusy.value = false
  }
}

async function openDataFolder() {
  if (!isElectron || !window.electronAPI?.openDataFolder) return
  const res = await window.electronAPI.openDataFolder()
  if (!res?.opened) toast.error(res?.error || '打开文件夹失败')
}

async function loadLanInfo() {
  if (!isElectron || !window.electronAPI?.getLanInfo) return
  try {
    const info = await window.electronAPI.getLanInfo()
    if (info) lanInfo.value = { enabled: false, port: 8088, localUrl: '', lanUrls: [], ...info }
  } catch {
    // ignore
  }
}

async function copyLanUrl(url) {
  if (!url) return
  try {
    await navigator.clipboard.writeText(url)
    toast.success('访问地址已复制')
  } catch {
    toast.error('复制失败，请手动选中复制')
  }
}

async function openLanUrl(url) {
  if (!url) return
  if (isElectron && window.electronAPI?.openExternal) {
    const res = await window.electronAPI.openExternal(url)
    if (!res?.opened) toast.error('打开浏览器失败')
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

async function loadDesktopPrefs() {
  if (!isElectron || !window.electronAPI?.getPrefs) return
  try {
    const res = await window.electronAPI.getPrefs()
    if (res) desktopPrefs.value = { ...desktopPrefs.value, ...res }
  } catch {
    // ignore
  }
  await loadLanInfo()
}

async function saveDesktopPrefs() {
  if (!isElectron || !window.electronAPI?.setPrefs) return
  try {
    const res = await window.electronAPI.setPrefs({ ...desktopPrefs.value })
    if (res) desktopPrefs.value = { ...desktopPrefs.value, ...res }
    await loadLanInfo()
    toast.success('桌面端偏好已保存')
  } catch {
    toast.error('保存桌面端偏好失败')
  }
}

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

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const AVATAR_MAX_SIZE = 5 * 1024 * 1024
const CROP_STAGE = 280
const CROP_OUTPUT = 512
const CROP_MAX_ZOOM = 4

const cropOpen = ref(false)
const cropSrc = ref('')
const cropImgEl = ref(null)
const cropZoom = ref(1)
const cropX = ref(0)
const cropY = ref(0)
const cropW = ref(0)
const cropH = ref(0)
const cropUploading = ref(false)
let cropObjectUrl = ''
let cropBitmap = null
let cropSourceMime = 'image/jpeg'
const cropPointers = new Map()
let cropDragStart = null
let cropPinchStart = null

const cropScale = computed(() => {
  if (!cropW.value || !cropH.value) return 1
  const cover = Math.max(CROP_STAGE / cropW.value, CROP_STAGE / cropH.value)
  return cover * cropZoom.value
})
const cropReady = computed(() => cropW.value > 0 && cropH.value > 0)
const cropImageStyle = computed(() => {
  const s = cropScale.value
  return {
    width: `${cropW.value * s}px`,
    height: `${cropH.value * s}px`,
    transform: `translate3d(${cropX.value}px, ${cropY.value}px, 0)`,
  }
})

function clampCrop() {
  if (!cropW.value || !cropH.value) return
  const s = cropScale.value
  const dw = cropW.value * s
  const dh = cropH.value * s
  cropX.value = Math.min(0, Math.max(CROP_STAGE - dw, cropX.value))
  cropY.value = Math.min(0, Math.max(CROP_STAGE - dh, cropY.value))
}

function centerCrop() {
  const s = cropScale.value
  cropX.value = (CROP_STAGE - cropW.value * s) / 2
  cropY.value = (CROP_STAGE - cropH.value * s) / 2
}

function applyCropZoom(next) {
  const nz = Math.min(CROP_MAX_ZOOM, Math.max(1, next))
  if (!cropW.value || !cropH.value) {
    cropZoom.value = nz
    return
  }
  const prev = cropScale.value
  const cx = (CROP_STAGE / 2 - cropX.value) / prev
  const cy = (CROP_STAGE / 2 - cropY.value) / prev
  cropZoom.value = nz
  const s = cropScale.value
  cropX.value = CROP_STAGE / 2 - cx * s
  cropY.value = CROP_STAGE / 2 - cy * s
  clampCrop()
}

function onCropZoomInput(e) {
  applyCropZoom(Number(e.target.value))
}

function onCropWheel(e) {
  applyCropZoom(cropZoom.value * (e.deltaY < 0 ? 1.08 : 1 / 1.08))
}

function onCropPointerDown(e) {
  if (!cropReady.value || cropUploading.value) return
  e.preventDefault()
  e.currentTarget.setPointerCapture?.(e.pointerId)
  cropPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (cropPointers.size === 1) {
    cropDragStart = { sx: e.clientX, sy: e.clientY, ox: cropX.value, oy: cropY.value }
    cropPinchStart = null
  } else if (cropPointers.size === 2) {
    const pts = [...cropPointers.values()]
    cropPinchStart = {
      dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
      zoom: cropZoom.value,
    }
    cropDragStart = null
  }
}

function onCropPointerMove(e) {
  if (!cropPointers.has(e.pointerId)) return
  cropPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (cropPointers.size === 2 && cropPinchStart) {
    const pts = [...cropPointers.values()]
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
    applyCropZoom(cropPinchStart.zoom * (dist / cropPinchStart.dist))
  } else if (cropPointers.size === 1 && cropDragStart) {
    cropX.value = cropDragStart.ox + (e.clientX - cropDragStart.sx)
    cropY.value = cropDragStart.oy + (e.clientY - cropDragStart.sy)
    clampCrop()
  }
}

function onCropPointerUp(e) {
  cropPointers.delete(e.pointerId)
  if (cropPointers.size === 1) {
    const p = [...cropPointers.values()][0]
    cropDragStart = { sx: p.x, sy: p.y, ox: cropX.value, oy: cropY.value }
    cropPinchStart = null
  } else if (cropPointers.size === 0) {
    cropDragStart = null
    cropPinchStart = null
  }
}

function releaseCropResources() {
  if (cropBitmap && cropBitmap !== cropImgEl.value) {
    try { cropBitmap.close?.() } catch {}
  }
  cropBitmap = null
  if (cropObjectUrl) {
    URL.revokeObjectURL(cropObjectUrl)
    cropObjectUrl = ''
  }
  cropSrc.value = ''
  cropOpen.value = false
  cropPointers.clear()
  cropDragStart = null
  cropPinchStart = null
  cropW.value = 0
  cropH.value = 0
  cropZoom.value = 1
  cropX.value = 0
  cropY.value = 0
}

function openCrop(file) {
  releaseCropResources()
  cropSourceMime = file.type
  cropObjectUrl = URL.createObjectURL(file)
  cropSrc.value = cropObjectUrl
  cropZoom.value = 1
  cropOpen.value = true
}

async function onCropImageLoad(e) {
  const img = e.target
  let bitmap = img
  try {
    bitmap = await createImageBitmap(img, { imageOrientation: 'from-image' })
  } catch {
    bitmap = img
  }
  if (!cropOpen.value) {
    if (bitmap !== img) {
      try { bitmap.close?.() } catch {}
    }
    return
  }
  if (cropBitmap && cropBitmap !== img && cropBitmap !== cropImgEl.value) {
    try { cropBitmap.close?.() } catch {}
  }
  cropBitmap = bitmap
  cropW.value = bitmap.width || img.naturalWidth
  cropH.value = bitmap.height || img.naturalHeight
  cropZoom.value = 1
  centerCrop()
}

function cancelCrop() {
  if (cropUploading.value) return
  releaseCropResources()
}

async function confirmCrop() {
  if (!cropBitmap || !cropReady.value || cropUploading.value) return
  cropUploading.value = true
  uploading.value = true
  try {
    const scale = cropScale.value
    const sx = (0 - cropX.value) / scale
    const sy = (0 - cropY.value) / scale
    const sw = CROP_STAGE / scale
    const sh = CROP_STAGE / scale
    const canvas = document.createElement('canvas')
    canvas.width = CROP_OUTPUT
    canvas.height = CROP_OUTPUT
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('浏览器不支持图片裁剪')
    const outputMime = cropSourceMime === 'image/png' ? 'image/png' : 'image/jpeg'
    if (outputMime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, CROP_OUTPUT, CROP_OUTPUT)
    }
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(cropBitmap, sx, sy, sw, sh, 0, 0, CROP_OUTPUT, CROP_OUTPUT)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outputMime, 0.92))
    if (!blob) throw new Error('生成裁剪图片失败')
    const ext = outputMime === 'image/png' ? 'png' : 'jpg'
    const croppedFile = new File([blob], `avatar.${ext}`, { type: outputMime })
    const user = await usersApi.uploadAvatar(croppedFile)
    authStore.setUser(user)
    toast.success('头像已更新')
    releaseCropResources()
  } catch (err) {
    const msg = err.response?.data?.message
    toast.error(typeof msg === 'string' ? msg : err?.message || '头像上传失败')
  } finally {
    cropUploading.value = false
    uploading.value = false
  }
}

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
  openCrop(file)
}

onBeforeUnmount(() => {
  releaseCropResources()
})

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
  loadDesktopPrefs()
  if (isAdmin.value) loadHealth()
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

/* ===== 数据健康与本地快照 ===== */
.health-card {
  padding: $space-2 $space-1;
}

.health-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  padding: $space-3 $space-5;
}

.health-status {
  display: flex;
  align-items: center;
  gap: 12px;
}

.health-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--text-muted);

  &.status-healthy {
    background: var(--success);
    box-shadow: 0 0 0 4px rgba(var(--success-rgb), 0.14);
  }
  &.status-warning {
    background: var(--warning);
    box-shadow: 0 0 0 4px rgba(var(--warning-rgb), 0.14);
  }
  &.status-error,
  &.status-unknown {
    background: var(--error);
    box-shadow: 0 0 0 4px rgba(var(--error-rgb), 0.12);
  }
}

.health-title {
  font-size: $text-base;
  font-weight: 600;
}

.health-sub {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-top: 2px;
}

.health-messages {
  list-style: none;
  margin: 0 $space-5 $space-3;
  padding: $space-3;
  border-radius: $radius-md;
  background: var(--bg-warm);
  font-size: $text-sm;
  color: var(--text-secondary);
  line-height: 1.7;

  li {
    position: relative;
    padding-left: 12px;
    &::before {
      content: '·';
      position: absolute;
      left: 2px;
      color: var(--primary);
      font-weight: 700;
    }
  }
}

.health-metrics,
.storage-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin: 0 $space-5 $space-3;
}

.metric {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: $space-3;
  border-radius: $radius-md;
  background: var(--bg-warm);
}

.metric-label {
  font-size: $text-xs;
  color: var(--text-muted);
}

.metric-value {
  font-size: $text-base;
  font-weight: 600;
  overflow-wrap: anywhere;

  &.bad {
    color: var(--error);
  }
}

.storage-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: $text-xs;
  color: var(--text-muted);
  padding: 6px 8px;
  border-radius: $radius-md;
  background: var(--bg-warm);

  strong {
    color: var(--text-secondary);
    font-weight: 600;
  }
}

.backup-list {
  padding: 0 $space-5;
}

.backup-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  padding: $space-3 0;
  border-top: 1px solid var(--border);
}

.backup-info {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.backup-name {
  font-size: $text-sm;
}

.backup-tag {
  font-size: $text-xs;
  padding: 1px 8px;
  border-radius: $radius-full;
  background: var(--bg-light);
  color: var(--text-secondary);

  &.tag-manual {
    background: $primary-soft;
    color: var(--primary);
  }
  &.tag-pre-migrate {
    background: rgba(var(--warning-rgb), 0.14);
    color: var(--warning);
  }
}

.backup-size {
  font-size: $text-xs;
  color: var(--text-muted);
}

.backup-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.backup-empty {
  padding: $space-3 $space-5;
  font-size: $text-sm;
  color: var(--text-muted);
}

.cleanup-actions {
  display: flex;
  gap: 8px;
}

.cleanup-result {
  padding: 0 $space-5 $space-3;
  font-size: $text-sm;
  color: var(--success);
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

  .health-head,
  .backup-row {
    flex-wrap: wrap;
  }

  .health-metrics,
  .storage-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 0 $space-4 $space-3;
  }

  .health-messages {
    margin: 0 $space-4 $space-3;
  }
}

/* 桌面端局域网共享地址面板 */
.lan-panel {
  margin: 0 $space-5 $space-4;
  padding: $space-3 $space-4;
  border-radius: $radius-md;
  background: var(--bg-subtle, rgba(0, 0, 0, 0.025));
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lan-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.lan-label {
  font-size: $text-xs;
  color: var(--text-secondary);
  min-width: 82px;
  flex-shrink: 0;
}

.lan-url {
  flex: 1;
  min-width: 160px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: $text-sm;
  color: var(--text-primary);
  word-break: break-all;
}

.lan-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.lan-hint {
  margin: 4px 0 0;
  font-size: $text-xs;
  line-height: 1.5;
  color: var(--text-muted);
}

/* ===== 头像裁剪弹窗 ===== */
.avatar-crop-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: rgba(12, 10, 8, 0.58);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.avatar-crop-dialog {
  width: min(360px, 100%);
  padding: $space-4 $space-5 $space-5;
  border-radius: $radius-lg;
  background: var(--bg-card);
  border: 1px solid var(--border);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.28);
  color: var(--text-primary);
}

.avatar-crop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: $space-3;

  h3 {
    margin: 0;
    font-size: $text-lg;
    font-weight: 600;
  }
}

.crop-close {
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--text-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: var(--bg-light);
    color: var(--text-primary);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.avatar-crop-stage {
  position: relative;
  margin: 0 auto;
  border-radius: 50%;
  overflow: hidden;
  background: #1f1b17;
  touch-action: none;
  user-select: none;
  cursor: grab;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.35), inset 0 0 0 1px rgba(0, 0, 0, 0.12);

  &:active {
    cursor: grabbing;
  }

  img {
    position: absolute;
    top: 0;
    left: 0;
    max-width: none;
    display: block;
    pointer-events: none;
    transform-origin: 0 0;
    will-change: transform;
  }
}

.avatar-crop-tip {
  margin: $space-3 0 $space-2;
  text-align: center;
  font-size: $text-xs;
  color: var(--text-muted);
}

.avatar-crop-zoom {
  display: flex;
  align-items: center;
  gap: $space-3;
  padding: 0 $space-1;
  font-size: $text-xs;
  color: var(--text-secondary);

  input[type='range'] {
    flex: 1;
    accent-color: var(--primary);
    cursor: pointer;

    &:disabled {
      cursor: default;
    }
  }
}

.avatar-crop-actions {
  display: flex;
  justify-content: flex-end;
  gap: $space-2;
  margin-top: $space-4;
}
</style>
