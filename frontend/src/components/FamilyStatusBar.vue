<template>
  <!-- 无家庭组时的提示条：明确告知照片仅自己可见，可关闭 -->
  <transition name="fs-fade">
    <div v-if="show" class="family-bar" role="status">
      <AppIcon name="user" :size="15" />
      <span class="fs-text">
        你还没有加入家庭组，<strong>目前上传的照片只有你自己能看到</strong>
      </span>
      <router-link to="/settings" class="fs-action">
        去设置了解<AppIcon name="chevronRight" :size="12" />
      </router-link>
      <button class="fs-close" aria-label="关闭提示" @click="dismiss">
        <AppIcon name="close" :size="13" />
      </button>
    </div>
  </transition>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
// 关闭状态按用户记录，避免同一用户反复提醒
const dismissedFor = ref('')

const show = computed(
  () => authStore.isLoggedIn && !authStore.hasFamily && dismissedFor.value !== authStore.user?.id,
)

function dismiss() {
  dismissedFor.value = authStore.user?.id || ''
}

// 换账号后重置关闭状态
watch(
  () => authStore.user?.id,
  (id) => { if (id !== dismissedFor.value) dismissedFor.value = '' },
)
</script>

<style scoped lang="scss">
.family-bar {
  display: flex;
  align-items: center;
  gap: $space-2;
  padding: $space-2 $space-4;
  background: color-mix(in srgb, var(--warning) 10%, var(--bg-card));
  border-bottom: 1px solid color-mix(in srgb, var(--warning) 26%, var(--border));
  color: var(--warning);
  font-size: $text-xs;
}

.fs-text {
  flex: 1;
  strong {
    font-weight: 600;
    color: var(--text-primary);
  }
}

.fs-action {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 9px;
  border-radius: $radius-full;
  background: color-mix(in srgb, var(--warning) 14%, transparent);
  color: var(--warning);
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background-color 0.12s $ease-out;

  &:hover {
    background: color-mix(in srgb, var(--warning) 24%, transparent);
    color: var(--warning);
  }
}

.fs-close {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: $radius-sm;
  background: transparent;
  color: inherit;
  opacity: 0.6;
  cursor: pointer;
  &:hover { opacity: 1; background: rgba(0, 0, 0, 0.05); }
}

.fs-fade-enter-active,
.fs-fade-leave-active {
  transition: opacity 0.2s $ease-out, transform 0.2s $ease-out;
}
.fs-fade-enter-from,
.fs-fade-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
