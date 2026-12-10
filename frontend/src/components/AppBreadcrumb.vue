<template>
  <nav v-if="items.length > 1" class="breadcrumb-bar" aria-label="面包屑">
    <button type="button" class="crumb-back" title="返回上一页" @click="goBack">
      <AppIcon name="arrowLeft" :size="13" />
      <span>返回</span>
    </button>
    <span class="crumb-divider" aria-hidden="true" />
    <ol class="crumb-list">
      <li v-for="(item, i) in items" :key="`${item.to || ''}-${i}`" class="crumb-item">
        <router-link v-if="item.to && i < items.length - 1" class="crumb-link" :to="item.to">
          <AppIcon v-if="item.to === '/'" name="home" :size="13" class="crumb-home-icon" />
          <span>{{ item.label }}</span>
        </router-link>
        <span v-else class="crumb-current" aria-current="page" :title="item.label">
          {{ item.label }}
        </span>
        <span v-if="i < items.length - 1" class="crumb-sep" aria-hidden="true">
          <AppIcon name="chevronRight" :size="12" />
        </span>
      </li>
    </ol>
  </nav>
</template>

<script setup>
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { useBreadcrumb } from '@/composables/useBreadcrumb'

const route = useRoute()
const router = useRouter()
const { dynamicTitle, clearCrumbTitle } = useBreadcrumb()

watch(
  () => route.fullPath,
  () => {
    clearCrumbTitle()
  },
)

// 当前页展示名：优先页面注入的具体名称（相册名 / 拍摄日期），其次日期路由或 meta.title
const currentLabel = computed(() => {
  if (dynamicTitle.value) return dynamicTitle.value
  if (route.name === 'DateMedia') {
    const { year, month, day } = route.params
    return `${year}年${month}月${day}日`
  }
  return route.meta.title || ''
})

// 祖先 + 当前
const items = computed(() => {
  const ancestors = route.meta.breadcrumb || []
  return [...ancestors, { label: currentLabel.value }]
})

function goBack() {
  if (window.history.state?.back) {
    router.back()
    return
  }
  const ancestors = route.meta.breadcrumb || []
  const parent = ancestors[ancestors.length - 1]
  router.push(parent?.to || '/')
}
</script>

<style scoped lang="scss">
.breadcrumb-bar {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  margin-bottom: $space-5;
  padding: 5px 14px 5px 6px;
  border-radius: $radius-full;
  background: color-mix(in srgb, var(--bg-card) 82%, transparent);
  border: 1px solid var(--border);
  box-shadow: $shadow-sm;
  font-size: $text-xs;
  color: var(--text-muted);
}

.crumb-back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 10px 0 8px;
  border: none;
  border-radius: $radius-full;
  background: var(--bg-light);
  color: var(--text-secondary);
  font-size: $text-xs;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.12s $ease-out, color 0.12s $ease-out;

  &:hover {
    background: $primary-soft;
    color: var(--primary-text);
  }
}

.crumb-divider {
  width: 1px;
  height: 14px;
  background: var(--border-strong);
  flex-shrink: 0;
}

.crumb-list {
  display: flex;
  align-items: center;
  gap: 4px;
  list-style: none;
  min-width: 0;
  overflow: hidden;
}

.crumb-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;

  &:last-child {
    flex: 1 1 auto;
  }
}

.crumb-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-secondary);
  text-decoration: none;
  padding: 3px 6px;
  border-radius: $radius-full;
  white-space: nowrap;
  flex-shrink: 0;
  transition: color 0.12s $ease-out, background-color 0.12s $ease-out;

  &:hover {
    color: var(--primary-text);
    background: $primary-soft;
  }
}

.crumb-home-icon {
  opacity: 0.85;
}

.crumb-current {
  color: var(--text-primary);
  font-weight: 600;
  padding: 0 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.crumb-sep {
  display: inline-flex;
  color: var(--text-muted);
  opacity: 0.55;
  flex-shrink: 0;
}

@media (max-width: $bp-mobile) {
  .breadcrumb-bar {
    display: flex;
    width: 100%;
    margin-bottom: $space-4;
  }

  .crumb-back span {
    display: none;
  }

  .crumb-back {
    padding: 0 7px;
  }
}
</style>
