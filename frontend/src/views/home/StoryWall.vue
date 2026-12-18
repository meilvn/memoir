<template>
  <section v-if="wallColumns.length" ref="wallEl" class="story-wall">
    <div class="section-head">
      <h2>故事墙</h2>
      <span class="eyebrow">Stories · {{ storiesCount }}</span>
      <router-link to="/stories" class="more-link">
        查看全部<AppIcon name="arrowRight" :size="14" />
      </router-link>
    </div>

    <div class="wall-cols">
      <div
        v-for="(col, ci) in wallColumns"
        :key="ci"
        :ref="(el) => setWallColRef(el, ci)"
        class="wall-col"
        :class="`col-${ci}`"
      >
        <article
          v-for="story in col"
          :key="story.id"
          class="wall-card"
          v-focusable
          @click="emit('open', story)"
        >
          <div class="wall-img">
            <img
              :src="mediaStore.getMediaUrl(story.media?.thumbnailPath)"
              :alt="story.media?.filename"
              loading="lazy"
            />
            <span v-if="(story.extraMediaIds || []).length" class="wall-count">
              {{ 1 + story.extraMediaIds.length }} 张
            </span>
          </div>
          <div class="wall-ops">
            <FavoriteButton
              :model-value="!!favMap[story.mediaId]"
              :media-id="story.mediaId"
              variant="card"
              @update:model-value="(v) => emit('update-favorite', { mediaId: story.mediaId, value: v })"
            />
            <button class="wall-op" title="编辑故事" @click.stop="emit('edit', story)">
              <AppIcon name="edit" :size="14" />
            </button>
            <button class="wall-op danger" title="删除故事" @click.stop="emit('remove', story)">
              <AppIcon name="trash" :size="14" />
            </button>
          </div>
          <div class="wall-memo">
            <span class="wall-date">{{ formatDate(story.media?.takenAt) }}</span>
            <p class="wall-text">{{ story.content }}</p>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { useMediaStore } from '@/stores/media'
import AppIcon from '@/components/AppIcon.vue'
import FavoriteButton from '@/components/FavoriteButton.vue'
import { useStoryWallMotion } from './useStoryWallMotion'

defineProps({
  wallColumns: { type: Array, default: () => [] },
  storiesCount: { type: Number, default: 0 },
  favMap: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['open', 'edit', 'remove', 'update-favorite'])

const mediaStore = useMediaStore()

const wallEl = ref(null)
const wallColRefs = ref([])

function setWallColRef(el, i) {
  if (el) wallColRefs.value[i] = el
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

useStoryWallMotion(wallEl, wallColRefs)
</script>

<style scoped lang="scss">
.section-head {
  display: flex;
  align-items: baseline;
  gap: $space-3;
  margin-bottom: $space-4;

  h2 {
    font-family: $font-serif;
    font-size: $text-xl;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .eyebrow {
    font-size: $text-xs;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
}

.more-link {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: $text-xs;
  color: var(--primary-text);
  text-decoration: none;

  &:hover {
    color: var(--primary-dark);
  }
}

/* ===== 故事墙 ===== */
.story-wall {
  padding: $space-7 0 $space-8;
  border-top: 1px solid var(--border);
}

.wall-cols {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $space-5;
  align-items: start;
}

.wall-col {
  display: flex;
  flex-direction: column;
  gap: $space-5;
  will-change: transform;

  &.col-1 {
    margin-top: $space-5;
  }

  &.col-2 {
    margin-top: $space-7;
  }
}

.wall-card {
  position: relative;
  background: var(--bg-card);
  border: 1px solid var(--border);
  padding: 8px;
  border-radius: 3px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.12);
  cursor: pointer;
  transition: transform 0.35s $ease-out, box-shadow 0.35s $ease-out;

  .wall-img {
    position: relative;
    border-radius: 3px;
    overflow: hidden;

    img {
      width: 100%;
      object-fit: cover;
      display: block;
      filter: saturate(0.9) contrast(0.97);
    }
  }

  &:nth-child(odd) .wall-img img {
    aspect-ratio: 4 / 3;
  }

  &:nth-child(even) .wall-img img {
    aspect-ratio: 3 / 2;
  }

  &:hover {
    transform: translateY(-3px);
    box-shadow: 0 20px 44px rgba(45, 42, 38, 0.18);

    .wall-ops {
      opacity: 1;
      transform: translateY(0);
    }
  }
}

.wall-count {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 1px 7px;
  border-radius: $radius-full;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 11px;
}

.wall-ops {
  position: absolute;
  top: 16px;
  right: 16px;
  display: flex;
  gap: 6px;
  opacity: 0;
  transform: translateY(-4px);
  transition: opacity 0.24s $ease-out, transform 0.24s $ease-out;
}

.wall-op {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: $radius-full;
  background: rgba(28, 25, 22, 0.45);
  color: #fff;
  cursor: pointer;
  backdrop-filter: blur(4px);
  transition: $transition-fast;

  &:hover {
    background: rgba(28, 25, 22, 0.62);
  }

  &.danger:hover {
    background: var(--error);
  }
}

.wall-memo {
  padding: $space-3 $space-1 $space-1;

  .wall-date {
    display: block;
    font-size: 10px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
    margin-bottom: 5px;
  }

  .wall-text {
    font-family: $font-serif;
    font-size: $text-sm;
    line-height: 1.85;
    color: var(--text-secondary);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
}

@media (max-width: 900px) {
  .wall-cols {
    grid-template-columns: 1fr;
  }

  .wall-col {
    margin-top: 0 !important;
  }

  .wall-ops {
    opacity: 1;
    transform: none;
  }
}
</style>
