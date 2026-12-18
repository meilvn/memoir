<template>
  <section ref="journeyEl" class="journey">
    <div class="section-head">
      <h2>时光之旅</h2>
      <span class="eyebrow">Scroll to travel</span>
    </div>

    <div v-if="journeyStory" class="journey-body">
      <figure ref="journeyPhotoWrap" class="journey-photo">
        <img
          :src="mediaStore.getMediaUrl(journeyStory.media.thumbnailPath)"
          :alt="journeyStory.media.filename"
        />
        <figcaption>{{ formatDate(journeyStory.media.takenAt) }} · {{ captionLabel }}</figcaption>
      </figure>

      <div class="journey-text">
        <span ref="yearEl" class="journey-year">{{ journeyYear }}</span>
        <p ref="journeyKicker" class="journey-kicker">{{ journeyKickerText }}</p>
        <p ref="journeyContent" class="journey-content">{{ journeyStory.content }}</p>
        <router-link
          :to="`/media/${journeyStory.mediaId}`"
          class="journey-link"
        >
          打开这段回忆<AppIcon name="arrowRight" :size="13" />
        </router-link>
      </div>
    </div>

    <div v-else class="journey-empty">
      <EmptyMascot pose="book" color="peach"><AppIcon name="book" :size="18" /></EmptyMascot>
      <p>写下第一个故事，这里会按时间带你往回走</p>
      <router-link to="/stories" class="btn btn-primary">去写故事</router-link>
    </div>

    <div v-if="timelineYears.length" class="journey-timeline">
      <div ref="timelineLineRef" class="timeline-line" />
      <div class="timeline-nodes">
        <button
          v-for="y in timelineYears"
          :key="y.year"
          ref="timelineNodeRefs"
          type="button"
          class="timeline-node"
          :class="{ on: y.year === journeyYear, 'has-story': !!storyByYear[y.year] }"
          :title="storyByYear[y.year] ? `查看 ${y.year} 年的故事` : `前往 ${y.year} 年时间线`"
          @click="emit('select-year', y.year)"
        >
          {{ y.year }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { useMediaStore } from '@/stores/media'
import AppIcon from '@/components/AppIcon.vue'
import EmptyMascot from '@/components/EmptyMascot.vue'
import { useJourneyNarrative } from './useJourneyNarrative'

const props = defineProps({
  journeyStory: { type: Object, default: null },
  journeyYear: { type: [Number, String], default: null },
  journeyKickerText: { type: String, default: '' },
  captionLabel: { type: String, default: '' },
  timelineYears: { type: Array, default: () => [] },
  storyByYear: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['select-year'])

const mediaStore = useMediaStore()

const journeyEl = ref(null)
const journeyPhotoWrap = ref(null)
const yearEl = ref(null)
const journeyKicker = ref(null)
const journeyContent = ref(null)
const timelineLineRef = ref(null)
const timelineNodeRefs = ref([])

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

useJourneyNarrative(
  () => props.journeyStory,
  {
    sectionEl: journeyEl,
    photoEl: journeyPhotoWrap,
    yearEl,
    kickerEl: journeyKicker,
    contentEl: journeyContent,
    lineEl: timelineLineRef,
    nodeRefs: timelineNodeRefs,
  },
)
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

/* ===== 时光之旅 ===== */
.journey {
  padding: $space-7 0;
  border-top: 1px solid var(--border);
}

.journey-body {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  gap: $space-7;
  align-items: start;
}

.journey-photo {
  background: var(--bg-card);
  border: 1px solid var(--border);
  padding: 12px;
  border-radius: 3px;
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.14);
  overflow: hidden;

  img {
    width: 100%;
    aspect-ratio: 3 / 2;
    object-fit: cover;
    display: block;
    filter: saturate(0.9);
  }

  figcaption {
    font-size: $text-xs;
    color: var(--text-muted);
    letter-spacing: 0.06em;
    margin-top: $space-2;
  }
}

.journey-text {
  position: relative;
  padding-top: $space-4;
  min-width: 0;
}

.journey-year {
  position: absolute;
  right: 0;
  top: -12px;
  font-family: $font-serif;
  font-size: 76px;
  font-weight: 600;
  line-height: 1;
  color: rgba(var(--primary-rgb), 0.16);
  pointer-events: none;
}

.journey-kicker {
  position: relative;
  z-index: 1;
  font-size: $text-xs;
  letter-spacing: 0.16em;
  color: var(--primary-text);
  margin-bottom: $space-3;
}

.journey-content {
  position: relative;
  z-index: 1;
  font-family: $font-serif;
  font-size: $text-base;
  line-height: 2;
  color: var(--text-secondary);
  white-space: pre-line;
  display: -webkit-box;
  -webkit-line-clamp: 6;
  line-clamp: 6;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.journey-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: $space-3;
  font-size: $text-xs;
  color: var(--primary-text);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.journey-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $space-3;
  padding: $space-6;
  border: 1px dashed var(--border-strong);
  border-radius: $radius-lg;
  color: var(--text-secondary);

  p {
    margin: 0;
    font-size: $text-sm;
  }
}

.journey-timeline {
  margin-top: $space-7;
  padding: 0 2px;
}

.timeline-line {
  height: 1px;
  background: var(--border-strong);
}

.timeline-nodes {
  display: flex;
  justify-content: space-between;
  margin-top: -1px;
}

.timeline-node {
  position: relative;
  padding: $space-4 4px 2px;
  border: none;
  background: none;
  font-family: inherit;
  font-size: $text-xs;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  cursor: pointer;
  transition: color 0.15s $ease-out;

  &::before {
    content: '';
    position: absolute;
    top: -4px;
    left: 4px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--border-strong);
    transition: background-color 0.15s $ease-out, transform 0.15s $ease-out, box-shadow 0.15s $ease-out;
  }

  &.has-story::before {
    background: var(--primary-light);
  }

  &:hover {
    color: var(--primary-text);

    &::before {
      background: var(--primary);
      transform: scale(1.2);
    }
  }

  &.on {
    color: var(--primary-text);
    font-weight: 600;

    &::before {
      background: var(--primary);
      box-shadow: 0 0 0 4px rgba(var(--primary-rgb), 0.16);
    }
  }
}

@media (max-width: 900px) {
  .journey-body {
    grid-template-columns: 1fr;
    gap: $space-5;
  }

  .journey-year {
    font-size: 56px;
  }
}

@media (max-width: $bp-mobile) {
  .journey {
    padding: $space-6 0;
  }

  .timeline-nodes {
    flex-wrap: wrap;
    gap: $space-3;
  }
}
</style>
