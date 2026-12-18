<template>
  <nav class="quick-nav">
    <div
      v-for="(card, i) in cards"
      :key="card.title"
      class="quick-item quick-fade-up"
      :style="{ animationDelay: `${0.45 + i * 0.1}s` }"
      v-focusable
      @click="emit('select', card)"
    >
      <span class="quick-icon"><AppIcon :name="card.icon" :size="19" /></span>
      <span class="quick-text">
        <strong>{{ card.title }}</strong>
        <em>{{ card.desc }}</em>
      </span>
      <AppIcon name="chevronRight" :size="15" class="quick-arrow" />
    </div>
  </nav>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  cards: { type: Array, default: () => [] },
})

const emit = defineEmits(['select'])
</script>

<style scoped lang="scss">
/* ===== 快捷入口（原样） ===== */
.quick-nav {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: $space-3;
  padding: $space-5 0 $space-7;
  border-top: 1px solid var(--border);
}

.quick-item {
  display: flex;
  align-items: center;
  gap: $space-3;
  padding: $space-4;
  border: 1px solid var(--border);
  border-radius: $radius-md;
  background: var(--bg-card);
  text-decoration: none;
  color: inherit;
  cursor: pointer;
  transform: translateY(0);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.3s cubic-bezier(0.4, 0, 0.2, 1), border-color 0.3s ease;

  &:hover {
    border-color: var(--primary);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.1), 0 2px 6px rgba(0, 0, 0, 0.06);
    transform: translateY(-4px);

    .quick-icon {
      background: var(--primary);
      color: #fff;
      transform: scale(1.05);
    }

    .quick-arrow {
      opacity: 1;
      transform: translateX(3px);
    }
  }
}

.quick-icon {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: $primary-soft;
  color: var(--primary);
  display: grid;
  place-items: center;
  flex-shrink: 0;
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), background 0.3s ease, color 0.3s ease;
}

.quick-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  line-height: 1.4;

  strong {
    font-size: $text-base;
    font-weight: 600;
  }

  em {
    font-style: normal;
    font-size: $text-xs;
    color: var(--text-muted);
    margin-top: 2px;
  }
}

.quick-arrow {
  color: var(--text-muted);
  opacity: 0;
  transition: $transition;
}

@keyframes hero-fade-up {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}

.quick-item.quick-fade-up {
  animation: hero-fade-up 0.45s $ease-out both;
}

@media (max-width: $bp-mobile) {
  /* 快捷入口 2×2，卡片纵向排布 */
  .quick-nav {
    grid-template-columns: repeat(2, 1fr);
  }

  .quick-item {
    flex-direction: column;
    align-items: flex-start;
    gap: $space-2;
  }
}

/* 平板 641–1024：快捷入口 4 列 */
@media (min-width: calc(#{$bp-mobile} + 1px)) and (max-width: $bp-tablet) {
  .quick-nav {
    grid-template-columns: repeat(4, 1fr);
  }
}
</style>
