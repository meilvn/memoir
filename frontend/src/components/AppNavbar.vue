<template>
  <nav class="navbar" :class="{ 'is-scrolled': scrolled }">
    <router-link to="/" class="logo">
      <!-- 品牌徽章：相纸与落日（与桌面端图标方案一统一语言） -->
      <span class="logo-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
          <rect x="3" y="4" width="18" height="16" rx="3" fill="#FFF7F0" />
          <circle cx="8.6" cy="9.4" r="1.8" fill="#E09B7D" />
          <path d="M5.5 16.5L10.2 11.8L13.5 14.8L15.8 12.6L18.5 16.5H5.5Z" fill="#A85635" />
        </svg>
      </span>
      <span>家庭回忆录</span>
    </router-link>

    <!-- 桌面端：精简为 6 个核心浏览目的地；平板端后 3 项收进“更多”抽屉 -->
    <div class="nav-links">
      <router-link
        v-for="link in primaryLinks"
        :key="link.to"
        :to="link.to"
        class="nav-link"
        :title="link.label"
      >
        <AppIcon :name="link.icon" :size="16" /><span class="nav-label">{{ link.label }}</span>
      </router-link>
      <router-link
        v-for="link in secondaryLinks"
        :key="link.to"
        :to="link.to"
        class="nav-link collapsible"
        :title="link.label"
      >
        <AppIcon :name="link.icon" :size="16" /><span class="nav-label">{{ link.label }}</span>
      </router-link>
    </div>

    <!-- 平板端“更多”入口 -->
    <button
      type="button"
      class="more-toggle"
      :class="{ open: mobileOpen }"
      aria-label="打开更多菜单"
      @click="mobileOpen = !mobileOpen"
    >
      <AppIcon name="list" :size="16" /><span>更多</span><AppIcon name="chevronDown" :size="12" class="more-chev" />
    </button>

    <div class="nav-actions">
      <!-- 全局快捷搜索（Ctrl+K / Cmd+K） -->
      <button
        type="button"
        class="icon-action search-trigger"
        title="快速搜索回忆 (Ctrl+K)"
        aria-label="快速搜索回忆"
        @click="openQuickSearch"
      >
        <AppIcon name="search" :size="15" />
      </button>

      <!-- 独立主操作：上传回忆（与浏览标签视觉分层） -->
      <router-link to="/upload" class="nav-upload-cta" title="上传回忆">
        <AppIcon name="plus" :size="15" />
        <span>上传</span>
      </router-link>

      <!-- 一键深浅主题切换 -->
      <button
        type="button"
        class="icon-action theme-toggle"
        :title="isDark ? '切换到浅色暖纸模式' : '切换到深色暖墨模式'"
        :aria-label="isDark ? '切换到浅色模式' : '切换到深色模式'"
        @click="toggleTheme"
      >
        <AppIcon :name="isDark ? 'sun' : 'moon'" :size="16" />
      </button>

      <!-- 头像下拉菜单（收纳个人设置、管理后台、退出登录） -->
      <div ref="userMenuRef" class="user-menu">
        <button
          type="button"
          class="avatar-trigger"
          :class="{ open: userMenuOpen }"
          :title="displayName"
          aria-haspopup="menu"
          :aria-expanded="userMenuOpen"
          aria-label="个人菜单"
          @click="userMenuOpen = !userMenuOpen"
        >
          <span class="avatar">
            <img v-if="avatarUrl" :src="avatarUrl" alt="头像" />
            <template v-else>{{ avatarText }}</template>
          </span>
          <AppIcon name="chevronDown" :size="12" class="avatar-chev" />
        </button>

        <transition name="menu-pop">
          <div v-if="userMenuOpen" class="user-dropdown" role="menu">
            <div class="dropdown-head">
              <span class="avatar md">
                <img v-if="avatarUrl" :src="avatarUrl" alt="头像" />
                <template v-else>{{ avatarText }}</template>
              </span>
              <div class="dropdown-user-meta">
                <p class="dropdown-name">{{ displayName }}</p>
                <p class="dropdown-email">{{ userStore.user?.email || (userStore.isAdmin ? '管理员' : '家庭成员') }}</p>
              </div>
            </div>

            <div class="dropdown-group">
              <router-link to="/settings" class="dropdown-item" role="menuitem" @click="userMenuOpen = false">
                <AppIcon name="sliders" :size="15" />
                <span>个人设置</span>
              </router-link>
              <router-link to="/year-review" class="dropdown-item" role="menuitem" @click="userMenuOpen = false">
                <AppIcon name="sparkle" :size="15" />
                <span>年度回忆报告</span>
              </router-link>
              <router-link to="/travel-map" class="dropdown-item" role="menuitem" @click="userMenuOpen = false">
                <AppIcon name="map" :size="15" />
                <span>3D 旅行地图</span>
              </router-link>
              <router-link to="/places" class="dropdown-item" role="menuitem" @click="userMenuOpen = false">
                <AppIcon name="pin" :size="15" />
                <span>家庭足迹</span>
              </router-link>
              <router-link to="/people" class="dropdown-item" role="menuitem" @click="userMenuOpen = false">
                <AppIcon name="user" :size="15" />
                <span>出镜家人</span>
              </router-link>
              <router-link to="/milestones" class="dropdown-item" role="menuitem" @click="userMenuOpen = false">
                <AppIcon name="calendar" :size="15" />
                <span>家庭纪念日</span>
              </router-link>
              <router-link to="/slideshow" class="dropdown-item" role="menuitem" @click="userMenuOpen = false">
                <AppIcon name="tv" :size="15" />
                <span>客厅电视放映</span>
              </router-link>
              <button type="button" class="dropdown-item" role="menuitem" @click="toggleElder">
                <AppIcon name="eye" :size="15" />
                <span>长辈大字版：{{ settingsStore.prefs.elderMode ? '已开启' : '关闭' }}</span>
              </button>
              <router-link to="/trash" class="dropdown-item" role="menuitem" @click="userMenuOpen = false">
                <AppIcon name="trash" :size="15" />
                <span>回收站</span>
              </router-link>
            </div>

            <template v-if="userStore.isAdmin">
              <div class="dropdown-divider" />
              <p class="dropdown-label">管理后台</p>
              <div class="dropdown-group">
                <router-link
                  v-for="link in adminLinks"
                  :key="link.to"
                  :to="link.to"
                  class="dropdown-item"
                  role="menuitem"
                  @click="userMenuOpen = false"
                >
                  <AppIcon :name="link.icon" :size="15" />
                  <span>{{ link.label }}</span>
                </router-link>
              </div>
            </template>

            <div class="dropdown-divider" />
            <div class="dropdown-group">
              <button type="button" class="dropdown-item danger" role="menuitem" @click="askLogout">
                <AppIcon name="logout" :size="15" />
                <span>退出登录</span>
              </button>
            </div>
          </div>
        </transition>
      </div>
    </div>
  </nav>

  <!-- 手机底部高频 Tab（≤640px） -->
  <nav class="bottom-tab" aria-label="主导航">
    <router-link
      v-for="link in tabLinks"
      :key="link.to"
      :to="link.to"
      class="tab-item"
      :class="{ active: isActive(link.to) }"
    >
      <AppIcon :name="link.icon" :size="19" /><span>{{ link.label }}</span>
    </router-link>
    <button
      type="button"
      class="tab-item"
      :class="{ open: mobileOpen }"
      aria-label="打开更多菜单"
      @click="mobileOpen = !mobileOpen"
    >
      <AppIcon name="list" :size="19" /><span>菜单</span>
    </button>
  </nav>

  <!-- 手机 / 平板抽屉：其余入口 + 账号操作（Teleport 到 body，避免被 navbar 毛玻璃困住） -->
  <Teleport to="body">
    <transition name="scrim">
      <div v-if="mobileOpen" class="mobile-scrim" @click="mobileOpen = false" />
    </transition>
    <transition name="drawer">
      <aside v-if="mobileOpen" class="mobile-drawer" aria-label="更多导航">
        <div class="drawer-head">
          <div class="drawer-user">
            <span class="avatar sm">
              <img v-if="avatarUrl" :src="avatarUrl" alt="头像" />
              <template v-else>{{ avatarText }}</template>
            </span>
            <div>
              <p class="drawer-name">{{ displayName }}</p>
              <p class="drawer-email">{{ userStore.user?.email || '' }}</p>
            </div>
          </div>
          <button type="button" class="drawer-close" aria-label="关闭导航" @click="mobileOpen = false">
            <AppIcon name="close" :size="18" />
          </button>
        </div>
        <nav class="drawer-links">
          <router-link
            v-for="link in drawerBrowseLinks"
            :key="link.to"
            :to="link.to"
            class="mobile-link"
            @click="mobileOpen = false"
          >
            <AppIcon :name="link.icon" :size="18" />
            {{ link.label }}
          </router-link>
          <router-link to="/slideshow" class="mobile-link" @click="mobileOpen = false">
            <AppIcon name="tv" :size="18" />
            客厅电视放映
          </router-link>
          <button type="button" class="mobile-link" @click="toggleElder(); mobileOpen = false">
            <AppIcon name="eye" :size="18" />
            长辈大字版：{{ settingsStore.prefs.elderMode ? '已开启' : '关闭' }}
          </button>
          <button type="button" class="mobile-link" @click="mobileOpen = false; openQuickSearch()">
            <AppIcon name="search" :size="18" />
            搜索
          </button>
          <template v-if="userStore.isAdmin">
            <p class="drawer-section-label">管理后台</p>
            <router-link
              v-for="link in adminLinks"
              :key="link.to"
              :to="link.to"
              class="mobile-link"
              @click="mobileOpen = false"
            >
              <AppIcon :name="link.icon" :size="18" />
              {{ link.label }}
            </router-link>
          </template>
        </nav>
        <div class="drawer-footer">
          <button type="button" class="btn btn-secondary logout-drawer" @click="askLogout">
            <AppIcon name="logout" :size="15" />退出登录
          </button>
        </div>
      </aside>
    </transition>
  </Teleport>

  <!-- 退出二次确认，避免误点直接登出 -->
  <ConfirmDialog
    v-model="logoutConfirmOpen"
    icon="logout"
    title="退出登录"
    message="确定要退出当前账号吗？退出后需重新登录才能查看家庭回忆。"
    confirm-text="退出登录"
    @confirm="confirmLogout"
  />
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSettingsStore } from '@/stores/settings'
import { useSignedUrl } from '@/composables/useSignedUrl'
import { useToast } from 'vue-toastification'
import AppIcon from './AppIcon.vue'
import ConfirmDialog from './ConfirmDialog.vue'

defineProps({
  scrolled: { type: Boolean, default: false },
})

const router = useRouter()
const route = useRoute()
const userStore = useAuthStore()
const settingsStore = useSettingsStore()
const toast = useToast()

const mobileOpen = ref(false)
const userMenuOpen = ref(false)
const logoutConfirmOpen = ref(false)
const userMenuRef = ref(null)
const systemDark = ref(
  typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
)

let darkMql = null
function onSystemThemeChange(e) {
  systemDark.value = e.matches
}

const isDark = computed(() => {
  if (settingsStore.theme === 'dark') return true
  if (settingsStore.theme === 'light') return false
  return systemDark.value
})

function toggleTheme() {
  settingsStore.setTheme(isDark.value ? 'light' : 'dark')
}

function toggleElder() {
  settingsStore.toggleElderMode()
  userMenuOpen.value = false
}

function openQuickSearch() {
  window.dispatchEvent(new CustomEvent('memoir:open-search'))
}

function onKeydown(e) {
  if (e.key === 'Escape') {
    mobileOpen.value = false
    userMenuOpen.value = false
  }
}

function onDocClick(e) {
  if (userMenuOpen.value && userMenuRef.value && !userMenuRef.value.contains(e.target)) {
    userMenuOpen.value = false
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('click', onDocClick)
  darkMql = window.matchMedia('(prefers-color-scheme: dark)')
  darkMql.addEventListener?.('change', onSystemThemeChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('click', onDocClick)
  darkMql?.removeEventListener?.('change', onSystemThemeChange)
  document.body.style.overflow = ''
})

// 路由切换时收起下拉与抽屉
watch(() => route.fullPath, () => {
  userMenuOpen.value = false
  mobileOpen.value = false
})

// 抽屉展开时锁定页面滚动
watch(mobileOpen, (open) => {
  document.body.style.overflow = open ? 'hidden' : ''
})

const displayName = computed(
  () => userStore.user?.nickname || userStore.user?.username || '用户',
)
const avatarText = computed(() => displayName.value?.[0] || 'U')
const avatarUrl = useSignedUrl(() => userStore.user?.avatarUrl)

// 桌面顶栏核心 6 项（上传单独做成右侧 CTA，设置与后台收进头像菜单）
const primaryLinks = [
  { to: '/', icon: 'home', label: '首页' },
  { to: '/gallery', icon: 'image', label: '画廊' },
  { to: '/albums', icon: 'folder', label: '相册' },
]

const secondaryLinks = [
  { to: '/stories', icon: 'book', label: '故事' },
  { to: '/timeline', icon: 'clock', label: '时间线' },
  { to: '/travel-map', icon: 'map', label: '旅行地图' },
  { to: '/stats', icon: 'chart', label: '洞察' },
]

const adminLinks = [
  { to: '/admin/users', icon: 'user', label: '成员管理' },
  { to: '/admin/families', icon: 'folder', label: '家庭组' },
  { to: '/admin/logs', icon: 'list', label: '操作日志' },
]

// 手机底部高频 Tab
const tabLinks = [
  { to: '/', icon: 'home', label: '首页' },
  { to: '/gallery', icon: 'image', label: '画廊' },
  { to: '/albums', icon: 'folder', label: '相册' },
  { to: '/upload', icon: 'upload', label: '上传' },
]

// 抽屉（手机 / 平板共用）
const drawerBrowseLinks = [
  ...secondaryLinks,
  { to: '/trash', icon: 'trash', label: '回收站' },
  { to: '/settings', icon: 'sliders', label: '设置' },
]

function isActive(to) {
  if (to === '/') return route.path === '/'
  return route.path.startsWith(to)
}

function askLogout() {
  userMenuOpen.value = false
  mobileOpen.value = false
  logoutConfirmOpen.value = true
}

function confirmLogout() {
  userStore.logout()
  toast.success('再见，记得常回来看看')
  router.push('/login')
}
</script>

<style scoped lang="scss">
.logo {
  text-decoration: none;
  color: inherit;
  flex-shrink: 0;
}

.logo-mark {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: linear-gradient(145deg, var(--primary-light) 0%, var(--primary) 52%, var(--primary-dark) 100%);
  color: #fff;
  display: grid;
  place-items: center;
  box-shadow: 0 2px 6px rgba(var(--primary-rgb), 0.28);
}

.nav-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

/* 独立上传主 CTA */
.nav-upload-cta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 14px;
  border-radius: $radius-full;
  background: linear-gradient(135deg, var(--primary) 0%, var(--primary-dark) 100%);
  color: #fff;
  font-size: $text-sm;
  font-weight: 500;
  text-decoration: none;
  box-shadow: 0 2px 8px rgba(var(--primary-rgb), 0.24);
  transition: transform 0.15s $ease-out, box-shadow 0.2s $ease-out, opacity 0.15s $ease-out;

  &:hover {
    color: #fff;
    transform: translateY(-1px);
    box-shadow: 0 5px 14px rgba(var(--primary-rgb), 0.34);
  }

  &.router-link-active {
    box-shadow: 0 0 0 2px var(--bg-card), 0 0 0 4px rgba(var(--primary-rgb), 0.45);
  }
}

/* 顶栏图标按钮（主题切换） */
.icon-action {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 0.12s $ease-out, border-color 0.12s $ease-out, color 0.12s $ease-out;

  &:hover {
    background: var(--bg-light);
    border-color: var(--border-strong);
    color: var(--primary-text);
  }
}

/* ===== 头像菜单 ===== */
.user-menu {
  position: relative;
}

.avatar-trigger {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 6px 2px 2px;
  border-radius: $radius-full;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: background-color 0.12s $ease-out, border-color 0.12s $ease-out;

  &:hover,
  &.open {
    background: var(--bg-light);
    border-color: var(--border);
    color: var(--text-primary);
  }

  .avatar-chev {
    transition: transform 0.16s $ease-out;
  }

  &.open .avatar-chev {
    transform: rotate(180deg);
  }
}

.avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  display: grid;
  place-items: center;
  font-weight: 600;
  font-size: $text-sm;
  text-decoration: none;
  overflow: hidden;
  flex-shrink: 0;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  &.md {
    width: 36px;
    height: 36px;
  }

  &.sm {
    width: 38px;
    height: 38px;
  }
}

.user-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 232px;
  padding: 8px;
  border-radius: $radius-md;
  background: var(--bg-card);
  border: 1px solid var(--border);
  box-shadow: $shadow-lg;
  z-index: 120;
}

.dropdown-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px 10px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 6px;
}

.dropdown-user-meta {
  min-width: 0;
  flex: 1;
}

.dropdown-name {
  font-size: $text-sm;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dropdown-email {
  font-size: $text-xs;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dropdown-label {
  padding: 4px 10px 2px;
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

.dropdown-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dropdown-divider {
  height: 1px;
  background: var(--border);
  margin: 6px 4px;
}

.dropdown-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: $radius-sm;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-size: $text-sm;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.12s $ease-out, color 0.12s $ease-out;

  &:hover {
    background: var(--bg-light);
    color: var(--text-primary);
  }

  &.router-link-active {
    background: $primary-soft;
    color: var(--primary-text);
  }

  &.danger {
    color: var(--error);

    &:hover {
      background: rgba(var(--error-rgb), 0.1);
      color: var(--error);
    }
  }
}

.menu-pop-enter-active,
.menu-pop-leave-active {
  transition: opacity 0.16s $ease-out, transform 0.16s $ease-out;
  transform-origin: top right;
}

.menu-pop-enter-from,
.menu-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.97);
}

/* 平板端“更多”入口，默认隐藏，仅平板段放开 */
.more-toggle {
  display: none;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: none;
  border-radius: $radius-full;
  background-color: $primary-ghost;
  color: var(--text-secondary);
  font-size: $text-sm;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.12s $ease-out, color 0.12s $ease-out, box-shadow 0.12s $ease-out;

  .more-chev {
    transition: transform 0.12s $ease-out;
  }

  &:hover {
    background-color: $primary-soft !important;
    color: var(--primary-text) !important;
  }

  &.open {
    background-color: $primary-soft !important;
    color: var(--primary-text) !important;
    box-shadow: inset 0 0 0 1px rgba(var(--primary-rgb), 0.28);

    .more-chev {
      transform: rotate(180deg);
    }
  }
}

/* ===== 手机底部 Tab ===== */
.bottom-tab {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 90;
  display: none;
  align-items: stretch;
  background: var(--bg-card);
  box-shadow: 0 -2px 12px rgba(45, 34, 24, 0.06);
  border-top: 1px solid var(--border);
  padding: 6px 4px calc(6px + env(safe-area-inset-bottom));
}

.tab-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 6px 0;
  border: none;
  background: none;
  color: var(--text-muted);
  font-size: $text-xs;
  border-radius: $radius-sm;

  &.active,
  &.open {
    color: var(--primary-text);
  }
}

/* ===== 抽屉 ===== */
.mobile-scrim {
  position: fixed;
  inset: 64px 0 0 0;
  background: rgba(26, 22, 18, 0.46);
  backdrop-filter: blur(2px);
  z-index: 98;
}

.mobile-drawer {
  position: fixed;
  top: 64px;
  right: 0;
  bottom: 0;
  width: min(300px, 82vw);
  background: var(--bg-card);
  border-left: 1px solid var(--border);
  box-shadow: $shadow-lg;
  padding: $space-4 $space-4 $space-5;
  display: flex;
  flex-direction: column;
  gap: $space-3;
  overflow-y: auto;
  z-index: 99;
}

.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-3;
  padding-bottom: $space-3;
  border-bottom: 1px solid var(--border);
}

.drawer-user {
  display: flex;
  align-items: center;
  gap: $space-3;
  min-width: 0;
}

.drawer-name {
  font-weight: 600;
  font-size: $text-base;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.drawer-email {
  font-size: $text-xs;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.drawer-close {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: $radius-sm;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  flex: none;

  &:hover {
    background: var(--bg-light);
    color: var(--text-primary);
  }
}

.drawer-links {
  display: flex;
  flex-direction: column;
  gap: $space-1;
}

.drawer-section-label {
  padding: $space-3 $space-3 $space-1;
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

.mobile-link {
  display: flex;
  align-items: center;
  gap: $space-3;
  padding: $space-3;
  border-radius: $radius-sm;
  color: var(--text-secondary);
  font-size: $text-base;
  text-decoration: none;
  transition: background-color 0.12s $ease-out, color 0.12s $ease-out;

  &:hover {
    background: var(--bg-light);
    color: var(--text-primary);
  }

  &.router-link-active {
    background: $primary-soft;
    color: var(--primary-text);
  }
}

button.mobile-link {
  width: 100%;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.drawer-footer {
  margin-top: auto;
  padding-top: $space-3;
  border-top: 1px solid var(--border);
}

.logout-drawer {
  width: 100%;
  justify-content: center;
}

.scrim-enter-active,
.scrim-leave-active {
  transition: opacity 0.24s $ease-out;
}
.scrim-enter-from,
.scrim-leave-to {
  opacity: 0;
}

.drawer-enter-active,
.drawer-leave-active {
  transition: transform 0.24s $ease-out;
}
.drawer-enter-from,
.drawer-leave-to {
  transform: translateX(100%);
}

/* ===== 响应式 ===== */
/* 手机 ≤640：隐藏横向导航、顶栏上传与更多入口，保留主题切换与头像菜单，显示底部 Tab */
@media (max-width: $bp-mobile) {
  .navbar .nav-links,
  .navbar .nav-upload-cta,
  .navbar .more-toggle {
    display: none !important;
  }

  .bottom-tab {
    display: flex;
  }
}

/* 平板 641–1024：次级 3 项折叠进“更多”抽屉 */
@media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-nav-desktop) {
  .nav-links .nav-link.collapsible {
    display: none !important;
  }

  .more-toggle {
    display: inline-flex;
  }

  .nav-link {
    padding: 8px 10px !important;
  }
}
</style>
