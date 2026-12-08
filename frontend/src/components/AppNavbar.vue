<template>
  <nav class="navbar">
    <router-link to="/" class="logo">
      <span class="logo-mark"><AppIcon name="home" :size="17" /></span>
      <span>家庭回忆录</span>
    </router-link>

    <!-- 平板 / 桌面：横向导航；折叠项在平板端收进“更多”抽屉 -->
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
        v-for="link in restLinks"
        :key="link.to"
        :to="link.to"
        class="nav-link collapsible"
        :title="link.label"
      >
        <AppIcon :name="link.icon" :size="16" /><span class="nav-label">{{ link.label }}</span>
      </router-link>
    </div>

    <!-- 平板端“更多”入口：折叠导航与后台管理项 -->
    <button
      class="more-toggle"
      :class="{ open: mobileOpen }"
      aria-label="打开更多菜单"
      @click="mobileOpen = !mobileOpen"
    >
      <AppIcon name="list" :size="16" /><span>更多</span><AppIcon name="chevronDown" :size="12" class="more-chev" />
    </button>

    <div class="nav-actions">
      <router-link to="/settings" class="avatar" :title="userStore.user?.nickname || userStore.user?.username">
        <img v-if="avatarUrl" :src="avatarUrl" alt="头像" />
        <template v-else>{{ avatarText }}</template>
      </router-link>
      <button class="btn btn-ghost logout-btn" @click="handleLogout">
        <AppIcon name="logout" :size="15" />退出
      </button>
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
    <button class="tab-item" :class="{ open: mobileOpen }" aria-label="打开更多菜单" @click="mobileOpen = !mobileOpen">
      <AppIcon name="list" :size="19" /><span>菜单</span>
    </button>
  </nav>

  <!-- 手机抽屉：其余入口 + 账号操作（Teleport 到 body，避免被 navbar 毛玻璃困住） -->
  <Teleport to="body">
    <transition name="scrim">
      <div v-if="mobileOpen" class="mobile-scrim" @click="mobileOpen = false"></div>
    </transition>
    <transition name="drawer">
      <aside v-if="mobileOpen" class="mobile-drawer" aria-label="更多导航">
        <div class="drawer-head">
          <div class="drawer-user">
            <span class="avatar sm">{{ avatarText }}</span>
            <div>
              <p class="drawer-name">{{ userStore.user?.nickname || userStore.user?.username }}</p>
              <p class="drawer-email">{{ userStore.user?.email || '' }}</p>
            </div>
          </div>
          <button class="drawer-close" aria-label="关闭导航" @click="mobileOpen = false">
            <AppIcon name="close" :size="18" />
          </button>
        </div>
        <nav class="drawer-links">
          <router-link
            v-for="link in drawerLinks"
            :key="link.to"
            :to="link.to"
            class="mobile-link"
            @click="mobileOpen = false"
          >
            <AppIcon :name="link.icon" :size="18" />
            {{ link.label }}
          </router-link>
        </nav>
        <div class="drawer-footer">
          <button class="btn btn-secondary logout-drawer" @click="handleLogout">
            <AppIcon name="logout" :size="15" />退出登录
          </button>
        </div>
      </aside>
    </transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSignedUrl } from '@/composables/useSignedUrl'
import { useToast } from 'vue-toastification'
import AppIcon from './AppIcon.vue'

const router = useRouter()
const userStore = useAuthStore()
const toast = useToast()

const mobileOpen = ref(false)

function onKeydown(e) {
  if (e.key === 'Escape') mobileOpen.value = false
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = ''
})

// 抽屉展开时锁定页面滚动
watch(mobileOpen, (open) => {
  document.body.style.overflow = open ? 'hidden' : ''
})

const avatarText = computed(
  () => userStore.user?.nickname?.[0] || userStore.user?.username?.[0] || 'U',
)
// 头像同样走签名 URL；路径变化（换头像/换账号）时自动重签
const avatarUrl = useSignedUrl(() => userStore.user?.avatarUrl)

const baseLinks = [
  { to: '/', icon: 'home', label: '首页' },
  { to: '/gallery', icon: 'image', label: '画廊' },
  { to: '/albums', icon: 'folder', label: '相册' },
  { to: '/upload', icon: 'upload', label: '上传' },
  { to: '/stories', icon: 'book', label: '故事' },
  { to: '/timeline', icon: 'clock', label: '时间线' },
  { to: '/stats', icon: 'chart', label: '洞察' },
  { to: '/settings', icon: 'sliders', label: '设置' },
]

const adminLinks = [
  { to: '/admin/users', icon: 'user', label: '成员' },
  { to: '/admin/families', icon: 'folder', label: '家庭组' },
  { to: '/admin/logs', icon: 'list', label: '日志' },
]

// 顶栏常驻高频项（手机底部 Tab 与平板顶栏一致）
const primaryLinks = baseLinks.slice(0, 4)

// 折叠项：故事 / 时间线 / 洞察 / 设置 + 后台管理
const restLinks = computed(() => [
  ...baseLinks.slice(4),
  ...(userStore.isAdmin ? adminLinks : []),
])

// 手机底部高频 Tab
const tabLinks = [
  { to: '/', icon: 'home', label: '首页' },
  { to: '/gallery', icon: 'image', label: '画廊' },
  { to: '/albums', icon: 'folder', label: '相册' },
  { to: '/upload', icon: 'upload', label: '上传' },
]

// 抽屉（手机 / 平板共用）：未进常驻的入口 + 管理项
const drawerLinks = restLinks

function isActive(to) {
  if (to === '/') return router.currentRoute.value.path === '/'
  return router.currentRoute.value.path.startsWith(to)
}

function handleLogout() {
  userStore.logout()
  toast.success('再见，记得常回来看看')
  router.push('/login')
}
</script>

<style scoped lang="scss">
.logo {
  text-decoration: none;
  color: inherit;
}

.logo-mark {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--primary);
  color: #fff;
  display: grid;
  place-items: center;
}

.nav-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.avatar {
  text-decoration: none;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.logout-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

/* 平板端“更多”入口，默认隐藏，仅平板段放开 */
.more-toggle {
  display: none;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 13px;
  border: none;
  border-radius: $radius-full;
  background-color: $primary-ghost;
  color: var(--text-secondary);
  font-size: $text-sm;
  font-weight: 500;
  cursor: pointer;
  transition: background-color $transition-fast, color $transition-fast, box-shadow $transition-fast;

  .more-chev {
    transition: transform $transition-fast;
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
  box-shadow: 0 -1px 6px rgba(0, 0, 0, 0.05);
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
  background: rgba(26, 26, 26, 0.42);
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

.avatar.sm {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  display: grid;
  place-items: center;
  font-weight: 600;
  flex: none;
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

.mobile-link {
  display: flex;
  align-items: center;
  gap: $space-3;
  padding: $space-3;
  border-radius: $radius-sm;
  color: var(--text-secondary);
  font-size: $text-base;
  text-decoration: none;
  transition: $transition-fast;

  &:hover {
    background: var(--bg-light);
    color: var(--text-primary);
  }

  &.router-link-active {
    background: $primary-soft;
    color: var(--primary-text);
  }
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
/* 手机 ≤640：隐藏顶栏横向导航、退出按钮与更多入口，显示底部 Tab */
@media (max-width: $bp-mobile) {
  .navbar .nav-links,
  .navbar .logout-btn,
  .navbar .more-toggle {
    display: none !important;
  }

  .bottom-tab {
    display: flex;
  }
}

/* 641–1280：折叠项收进“更多”抽屉，顶栏只留常驻四项（覆盖 iPad 横屏） */
@media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-nav-desktop) {
  /* 特异性压过全局 .navbar .nav-links .nav-link（同权重时全局后置会覆盖） */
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
