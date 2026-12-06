<template>
  <nav v-if="items.length > 1" class="breadcrumb" aria-label="面包屑">
    <template v-for="(item, i) in items" :key="i">
      <router-link v-if="item.to && i < items.length - 1" class="crumb-link" :to="item.to">
        {{ item.label }}
      </router-link>
      <span v-else class="crumb-current" :class="{ 'is-link': item.to }">{{ item.label }}</span>
      <span v-if="i < items.length - 1" class="crumb-sep" aria-hidden="true">
        <AppIcon name="chevronRight" :size="13" />
      </span>
    </template>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'

const route = useRoute()

// 当前页展示名：日期媒体页用具体日期更友好
const currentLabel = computed(() => {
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
</script>

<style scoped lang="scss">
.breadcrumb {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  max-width: 1100px;
  margin: 0 auto;
  padding: $space-5 $space-5 0;
  font-size: $text-sm;
  color: var(--text-muted);
}

.crumb-link {
  color: var(--text-secondary);
  text-decoration: none;
  padding: 2px 4px;
  border-radius: $radius-sm;
  transition: color $transition-fast, background $transition-fast;

  &:hover {
    color: var(--primary);
    background: rgba(var(--primary-rgb), 0.06);
  }
}

.crumb-current {
  color: var(--text-primary);
  font-weight: 500;

  &.is-link {
    cursor: pointer;
  }
}

.crumb-sep {
  display: inline-flex;
  color: var(--text-muted);
  opacity: 0.6;
}
</style>
