<template>
  <div class="app-wrapper">
    <div class="loading-bar" :class="{ visible: loading }" />
    <AppNavbar v-if="showNavbar" :scrolled="isScrolled" />
    <FamilyStatusBar v-if="showNavbar" />
    <div class="app-body">
      <main class="main-content">
        <AppBreadcrumb v-if="showNavbar" />
        <router-view v-slot="{ Component, route: currentRoute }">
          <transition name="page" mode="out-in" @enter="onEnter" @leave="onLeave">
            <keep-alive include="GalleryView">
              <component :is="Component" :key="currentRoute.meta.keepAlive ? currentRoute.name : currentRoute.fullPath" />
            </keep-alive>
          </transition>
        </router-view>
      </main>
    </div>
    <AppFooter v-if="showNavbar" />
    <PetMascot
      v-if="showNavbar"
      ref="mascotRef"
      :panel-open="chatOpen"
      :external-state="petState"
      @activate="toggleChat"
      @move="onPetMove"
    />
    <XiaoTaoChat
      v-if="showNavbar"
      :open="chatOpen"
      :anchor="chatAnchor"
      @close="chatOpen = false"
      @state="petState = $event"
    />
    <CommandPalette v-if="showNavbar" />
    <button v-if="showNavbar" class="scroll-top" :class="{ visible: showScrollTop }" title="回到顶部" @click="scrollToTop">
      <AppIcon name="chevronUp" :size="20" />
    </button>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useRoute, useRouter } from 'vue-router'
import { mediaApi } from '@/api'
import AppNavbar from '@/components/AppNavbar.vue'
import AppFooter from '@/components/AppFooter.vue'
import AppBreadcrumb from '@/components/AppBreadcrumb.vue'
import AppIcon from '@/components/AppIcon.vue'
import FamilyStatusBar from '@/components/FamilyStatusBar.vue'
import PetMascot from '@/components/PetMascot.vue'
import XiaoTaoChat from '@/components/XiaoTaoChat.vue'
import CommandPalette from '@/components/CommandPalette.vue'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()

const showNavbar = computed(() => authStore.isLoggedIn && !route.meta.fullscreen)
const showScrollTop = ref(false)
const isScrolled = ref(false)
const loading = ref(false)

// 小陶助手面板：由 PetMascot 点击唤起，面板自身也可请求收起
const chatOpen = ref(false)
// 面板回写的小陶表情（thinking / speaking / idle…），用于本体与对话状态同步
const petState = ref('idle')
// 面板定位锚点（小陶当前坐标），拖拽后重新取一次
const chatAnchor = ref({ x: 0, y: 0 })
const mascotRef = ref(null)

function toggleChat(payload) {
  if (chatOpen.value) {
    chatOpen.value = false
    return
  }
  chatAnchor.value = payload || mascotRef.value?.getAnchor?.() || { x: 0, y: 0 }
  chatOpen.value = true
}

// 拖拽小陶后同步锚点，面板跟着重新贴合，避免停在原地脱节
function onPetMove(pos) {
  chatAnchor.value = pos || { x: 0, y: 0 }
}

// 路由切换时收起面板：否则跳转后旧对话会浮在新页面上，语境外露
watch(() => route.fullPath, () => {
  chatOpen.value = false
})

let loadingTimer = null

function onEnter() {
  loading.value = true
  clearTimeout(loadingTimer)
  loadingTimer = setTimeout(() => { loading.value = false }, 320)
}

function onLeave() {
  clearTimeout(loadingTimer)
  loading.value = false
}

function onScroll() {
  showScrollTop.value = window.scrollY > 400
  isScrolled.value = window.scrollY > 10
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

let disposeDesktopNav = null

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  // Electron 桌面端托盘菜单与系统通知跳转联动
  if (window.electronAPI?.onNavigate) {
    disposeDesktopNav = window.electronAPI.onNavigate((targetPath) => {
      if (targetPath && authStore.isLoggedIn) {
        router.push(targetPath).catch(() => {})
      }
    })
  }
  // 同步一次用户信息，使管理员在后台调整的家庭组及时反映到前端
  if (authStore.isLoggedIn) {
    authStore.fetchMe().catch(() => {})
    // 桌面端每日一次「历史上的今天」轻柔提醒
    if (window.electronAPI?.notifyOnThisDay) {
      mediaApi.getOnThisDay()
        .then((items) => {
          const list = Array.isArray(items) ? items : (items?.items || [])
          if (!list.length) return
          const years = list.map((m) => m.year).filter(Boolean).sort((a, b) => a - b)
          window.electronAPI.notifyOnThisDay({ count: list.length, year: years[0] || null }).catch(() => {})
        })
        .catch(() => {})
    }
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  if (disposeDesktopNav) disposeDesktopNav()
  clearTimeout(loadingTimer)
})
</script>

<style lang="scss">
.page-enter-active,
.page-leave-active {
  transition: opacity 0.24s cubic-bezier(0.4, 0, 0.2, 1), transform 0.24s cubic-bezier(0.4, 0, 0.2, 1);
}
.page-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.page-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.loading-bar {
  position: fixed;
  top: 0;
  left: 0;
  height: 2px;
  width: 100%;
  background: linear-gradient(90deg, var(--primary), $primary-light);
  z-index: 9999;
  transform: scaleX(0);
  transform-origin: left;
  opacity: 0;
  pointer-events: none;
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.3s ease;

  &.visible {
    opacity: 1;
    animation: load-bar 0.32s cubic-bezier(0.4, 0, 0.2, 1) forwards;
  }
}

@keyframes load-bar {
  0% {
    transform: scaleX(0);
  }
  50% {
    transform: scaleX(0.7);
  }
  100% {
    transform: scaleX(1);
  }
}

html {
  scroll-behavior: smooth;
}

.app-body {
  display: flex;
  flex: 1;
}

.main-content {
  flex: 1;
}

/* Toast 旁的小陶表情 */
.Vue-Toastification__toast {
  position: relative;
  padding-left: 44px !important;
}
.Vue-Toastification__toast::before {
  content: '';
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  width: 26px;
  height: 25px;
  border-radius: 13px 13px 8px 8px;
  background: linear-gradient(180deg, var(--primary) 0 55%, #f7eedd 55% 100%);
  box-shadow: 0 3px 7px rgba(90, 50, 20, 0.18);
}
.Vue-Toastification__toast::after {
  content: '• •';
  position: absolute;
  left: 10px;
  top: 50%;
  width: 26px;
  transform: translateY(1px);
  text-align: center;
  text-indent: 3px;
  line-height: 1;
  font-size: 9px;
  letter-spacing: 3px;
  color: #2d1a12;
  pointer-events: none;
}
.Vue-Toastification__toast--success::after {
  content: '⌣';
  font-size: 13px;
  letter-spacing: 0;
  text-indent: 0;
  transform: translateY(0);
}
.Vue-Toastification__toast--error::after {
  content: '⌢';
  font-size: 13px;
  letter-spacing: 0;
  text-indent: 0;
  transform: translateY(2px);
}
</style>
