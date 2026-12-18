<template>
  <section v-if="bandItem" class="today-band" :class="{ 'tb-band--flat': bandCompact }">
    <template v-if="!bandCompact">
      <figure class="tb-hero" v-focusable @click="emit('open')">
        <img :src="mediaStore.getMediaUrl(bandItem.thumbnailPath)" :alt="bandItem.filename" />
        <div class="tb-shade" aria-hidden="true" />
        <span class="tb-pill">
          <AppIcon name="clock" :size="12" />
          {{ bandPill }}
        </span>
        <figcaption class="tb-txt">
          <h2 class="serif">{{ bandTitle }}</h2>
          <p class="tb-meta">
            <span>{{ formatDate(bandItem.takenAt) }}</span>
            <template v-if="bandPlace"><i class="tb-sep" />{{ bandPlace }}</template>
            <template v-if="bandIsOtd"><i class="tb-sep" />{{ bandCount }} 张</template>
          </p>
        </figcaption>
        <button class="tb-cta" type="button" @click.stop="bandIsOtd ? emit('open-day') : emit('open')">
          {{ bandIsOtd ? '看那一年' : '看看这张' }}<AppIcon name="arrowRight" :size="13" />
        </button>
      </figure>

      <div class="tb-side">
        <div class="tb-card">
          <div class="tb-card-h">
            <strong>今天</strong>
            <em>{{ todayLabel }}</em>
          </div>
          <div v-if="todayMedia.length" class="tb-mini">
            <button
              v-for="(m, i) in todayMedia"
              :key="m.id"
              type="button"
              class="tb-cell"
              @click="emit('open-today', i)"
            >
              <img :src="mediaStore.thumbUrl(m, 's400') || undefined" :alt="m.filename" loading="lazy" />
              <span v-if="m.mediaType === 'VIDEO'" class="tb-vtag">视频</span>
            </button>
            <span v-if="todayMedia.length < 4" class="tb-cell more">
              {{ todayMore }}
            </span>
          </div>
          <p v-else class="tb-empty">
            今天还没有新照片，<router-link to="/upload">随手传一张</router-link>
          </p>
          <div class="tb-card-f">
            <span><b>{{ todayCount }}</b> 张 · 最近 {{ recentAgoText }}</span>
            <router-link to="/gallery">查看 →</router-link>
          </div>
        </div>

        <router-link v-if="nextMilestone" to="/milestones" class="tb-anniv">
          <span class="tb-anniv-top"><AppIcon name="calendar" :size="12" /> 家庭纪念日</span>
          <strong v-if="nextMilestone.isToday">就是今天</strong>
          <strong v-else>还有 {{ nextMilestone.daysUntilNext }} 天</strong>
          <p>{{ nextMilestone.title }}</p>
        </router-link>

        <div v-if="otdYearRows.length" class="tb-card tb-years">
          <div class="tb-card-h">
            <strong>往年今天</strong>
            <em>{{ bandMonthDay }}</em>
          </div>
          <p class="tb-years-sub">这些年的这一天，都留了痕迹</p>

          <button
            v-for="g in otdYearRows"
            :key="g.year"
            type="button"
            class="tb-yrow"
            @click="emit('open-year', g.year)"
          >
            <span class="tb-y-year">
              <b class="serif">{{ g.year }}</b>
              <span>{{ g.count }} 张</span>
            </span>
            <span class="tb-y-thumbs">
              <img
                v-for="m in g.items.slice(0, 3)"
                :key="m.id"
                :src="mediaStore.thumbUrl(m, 's400') || mediaStore.getMediaUrl(m.thumbnailPath) || undefined"
                :alt="m.filename"
                loading="lazy"
              />
              <span v-if="g.count > 3" class="tb-y-more">+{{ g.count - 3 }}</span>
            </span>
            <AppIcon class="tb-y-arrow" name="arrowRight" :size="15" />
          </button>

          <button type="button" class="tb-years-all" @click="emit('open-day')">
            查看所有年份的今天 →
          </button>
        </div>
      </div>
    </template>

    <!-- 右栏没有可放的第二模块时：大图占满，信息放在图外 footer，不遮挡照片 -->
    <article v-else class="tb-feature" v-focusable @click="emit('open')">
      <div class="tb-feature-media">
        <img :src="mediaStore.getMediaUrl(bandItem.thumbnailPath)" :alt="bandItem.filename" />
        <span class="tb-pill">
          <AppIcon name="clock" :size="12" />
          {{ bandPill }}
        </span>
      </div>
      <footer class="tb-feature-foot" @click.stop>
        <div class="tb-f-info">
          <h2 class="serif">{{ bandFlatTitle }}</h2>
          <p class="tb-f-meta">
            <span>{{ formatDate(bandItem.takenAt) }}</span>
            <template v-if="bandPlace"><i class="tb-f-sep" />{{ bandPlace }}</template>
            <template v-if="bandIsOtd"><i class="tb-f-sep" />{{ bandCount }} 张</template>
          </p>
          <p v-if="todayCount === 0" class="tb-f-upload">
            今天还没有新照片，<router-link to="/upload">随手传一张 →</router-link>
          </p>
        </div>
        <button class="tb-f-cta" type="button" @click="bandIsOtd ? emit('open-day') : emit('open')">
          {{ bandIsOtd ? '看那一年' : '看看这张' }}<AppIcon name="arrowRight" :size="14" />
        </button>
      </footer>
    </article>
  </section>
</template>

<script setup>
import { useMediaStore } from '@/stores/media'
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  bandItem: { type: Object, default: null },
  bandIsOtd: { type: Boolean, default: false },
  bandCompact: { type: Boolean, default: false },
  bandPill: { type: String, default: '' },
  bandTitle: { type: String, default: '' },
  bandFlatTitle: { type: String, default: '' },
  bandPlace: { type: String, default: '' },
  bandCount: { type: Number, default: 0 },
  bandMonthDay: { type: String, default: '' },
  otdYearRows: { type: Array, default: () => [] },
  todayMedia: { type: Array, default: () => [] },
  todayCount: { type: Number, default: 0 },
  todayLabel: { type: String, default: '' },
  todayMore: { type: String, default: '' },
  recentAgoText: { type: String, default: '' },
  nextMilestone: { type: Object, default: null },
})

const emit = defineEmits(['open', 'open-day', 'open-year', 'open-today'])

const mediaStore = useMediaStore()

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}
</script>

<style scoped lang="scss">
/* ===== 那年今天：首屏照片版块 ===== */
.today-band {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: $space-5;
  margin: 0 auto $space-6;
  max-width: 1240px;
  padding: 0 $space-6;
}

.tb-hero {
  position: relative;
  margin: 0;
  height: 400px;
  border-radius: $radius-xl;
  overflow: hidden;
  cursor: pointer;
  box-shadow: 0 18px 44px rgba(60, 40, 28, 0.16);
  transition: $transition;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.5s $ease-out;
  }

  &:hover img { transform: scale(1.02); }
  &:hover .tb-cta { background: rgba(255, 255, 255, 0.26); }
}

.tb-shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(20, 14, 10, 0.18) 0%, rgba(20, 14, 10, 0) 34%, rgba(20, 14, 10, 0.62) 100%);
}

.tb-pill {
  position: absolute;
  top: 18px;
  left: 18px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px;
  border-radius: $radius-full;
  background: rgba(255, 255, 255, 0.2);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.34);
  color: #fff;
  font-size: $text-xs;
  letter-spacing: 0.02em;
}

.tb-txt {
  position: absolute;
  left: 24px;
  right: 130px;
  bottom: 20px;
  color: #fff;

  h2 {
    font-family: $font-serif;
    font-size: $text-3xl;
    font-weight: 600;
    letter-spacing: 1px;
    margin-bottom: 8px;
    text-shadow: 0 2px 16px rgba(0, 0, 0, 0.35);
  }
}

.tb-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
  font-size: $text-sm;
  color: rgba(255, 255, 255, 0.86);
}

.tb-sep {
  width: 1px;
  height: 11px;
  background: rgba(255, 255, 255, 0.35);
}

.tb-cta {
  position: absolute;
  right: 20px;
  bottom: 18px;
  height: 36px;
  padding: 0 15px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: $radius-full;
  border: 1px solid rgba(255, 255, 255, 0.4);
  background: rgba(255, 255, 255, 0.16);
  backdrop-filter: blur(12px);
  color: #fff;
  font-size: $text-sm;
  font-weight: 600;
  cursor: pointer;
  transition: $transition-fast;
}

.tb-side {
  display: flex;
  flex-direction: column;
  gap: $space-4;
  min-width: 0;
}

.tb-card {
  // 纸卡恒为浅色底，显式声明墨色，避免深色模式继承全局浅色文字
  color: $text-primary;
  background: $bg-card;
  border: 1px solid $border;
  border-radius: $radius-lg;
  padding: $space-4;
}

.tb-card-h {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: $space-3;

  strong { color: $text-primary; font-family: $font-serif; font-size: $text-lg; font-weight: 600; }
  em { font-style: normal; font-size: $text-xs; color: $text-muted; }
}

.tb-mini {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.tb-cell {
  position: relative;
  height: 76px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  overflow: hidden;
  cursor: pointer;
  background: $bg-light;

  img { width: 100%; height: 100%; object-fit: cover; display: block; }

  &.more {
    display: flex;
    align-items: center;
    justify-content: center;
    background: $primary-ghost;
    color: $primary-text;
    font-size: $text-xs;
    cursor: default;
  }
}

.tb-vtag {
  position: absolute;
  right: 5px;
  bottom: 5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  font-size: 0.6rem;
}

.tb-empty {
  font-size: $text-sm;
  color: $text-muted;
  line-height: 1.7;

  a { color: $primary-text; }
}

.tb-card-f {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: $space-3;
  font-size: $text-xs;
  color: $text-muted;

  b { color: $primary-text; font-weight: 600; }
  a { color: $primary-text; }
}

.tb-anniv {
  display: block;
  padding: $space-4;
  border-radius: $radius-lg;
  border: 1px solid #ebd3c3;
  background: linear-gradient(150deg, #fdf3ed, #f6e6da);
  text-decoration: none;

  .tb-anniv-top {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: $text-xs;
    letter-spacing: 0.05em;
    color: $primary-text;
  }

  strong {
    display: block;
    margin: 10px 0 3px;
    font-family: $font-serif;
    font-size: $text-xl;
    font-weight: 600;
    color: #7a3a22;
  }

  p {
    font-size: $text-xs;
    color: #8a6a58;
  }
}

/* ===== 往年今天年份卡 ===== */
.tb-years {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.tb-years-sub {
  margin: -4px 0 6px;
  font-size: $text-xs;
  color: $text-muted;
}

.tb-yrow {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 11px 0;
  border: 0;
  border-top: 1px solid #f2ece3;
  background: transparent;
  color: $text-primary;
  text-align: left;
  cursor: pointer;

  &:first-of-type { border-top: 0; }
  &:hover .tb-y-arrow { color: $primary-text; transform: translateX(2px); }
}

.tb-y-year {
  flex: 0 0 48px;

  b {
    display: block;
    font-size: $text-lg;
    font-weight: 650;
    color: #4a3b2f;
    line-height: 1.15;
  }

  span { font-size: 11px; color: #b3a698; }
}

.tb-y-thumbs {
  flex: 1;
  display: flex;
  gap: 7px;
  min-width: 0;

  img {
    width: 58px;
    height: 46px;
    object-fit: cover;
    border-radius: 9px;
    box-shadow: 0 4px 10px -6px rgba(80, 50, 30, 0.5);
  }
}

.tb-y-more {
  width: 58px;
  height: 46px;
  border-radius: 9px;
  background: #f4eee6;
  color: #9a8b7c;
  font-size: $text-xs;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.tb-y-arrow {
  flex: 0 0 auto;
  color: #c9b7a6;
  transition: $transition-fast;
}

.tb-years-all {
  margin-top: auto;
  padding: 12px 0 0;
  border: 0;
  border-top: 1px dashed $border;
  background: transparent;
  color: $primary-text;
  font-size: $text-xs;
  font-weight: 600;
  cursor: pointer;
}

/* 纸卡恒为白底：深色模式下把偏浅的辅助墨色压深到可读对比度 */
:global(html[data-theme='dark']) .tb-card .tb-y-year span,
:global(html[data-theme='dark']) .tb-card .tb-y-more {
  color: $text-muted;
}

:global(html[data-theme='dark']) .tb-card .tb-y-arrow {
  color: $text-muted;
}

/* ===== 无右栏模块时：图下信息栏布局 ===== */
.today-band.tb-band--flat {
  grid-template-columns: minmax(0, 1fr);
}

.tb-feature {
  background: $bg-card;
  border: 1px solid $border;
  border-radius: $radius-xl;
  overflow: hidden;
  box-shadow: 0 18px 44px rgba(60, 40, 28, 0.14);
  cursor: pointer;
  transition: $transition;

  &:hover { box-shadow: 0 22px 52px rgba(60, 40, 28, 0.18); }
  &:hover .tb-feature-media img { transform: scale(1.015); }
}

.tb-feature-media {
  position: relative;
  height: 360px;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.5s $ease-out;
  }
}

.tb-feature-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-5;
  padding: 18px 24px 20px;
}

.tb-f-title {
  font-size: 23px;
  font-weight: 600;
  color: #33271f;
  margin-bottom: 6px;
}

.tb-f-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
  font-size: $text-xs;
  color: $text-muted;
}

.tb-f-sep {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #d2c5b8;
}

.tb-f-upload {
  margin-top: 9px;
  font-size: $text-xs;
  color: #a99b8d;

  a {
    color: $primary-text;
    font-weight: 600;
    text-decoration: none;
  }
}

.tb-f-cta {
  flex: 0 0 auto;
  height: 40px;
  padding: 0 20px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  border-radius: $radius-full;
  background: $primary;
  color: #fff;
  font-size: $text-sm;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 10px 20px -12px rgba(201, 111, 74, 0.9);
  transition: $transition-fast;

  &:hover { background: $primary-dark; }
}

@media (max-width: 900px) {
  /* 那年今天：平板/手机堆叠成上下 */
  .today-band {
    grid-template-columns: minmax(0, 1fr);
    gap: $space-4;
    padding: 0 $space-4;
  }

  .tb-hero { height: 320px; }

  .tb-feature-media { height: 280px; }

  .tb-feature-foot {
    flex-wrap: wrap;
    gap: $space-3;
    padding: 16px 18px 18px;
  }

  .tb-f-cta { margin-left: auto; }

  .tb-txt h2 { font-size: $text-2xl; }

  .tb-side { flex-direction: row; }

  .tb-card { flex: 1; }

  .tb-anniv { flex: 0 0 180px; }
}

@media (max-width: $bp-mobile) {
  /* 那年今天：手机上大图压到 240，右侧两卡上下排 */
  .today-band { margin-bottom: $space-5; }

  .tb-hero { height: 240px; border-radius: $radius-lg; }

  .tb-feature-media { height: 220px; }

  .tb-feature-foot {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }

  .tb-f-title { font-size: $text-xl; }

  .tb-f-cta {
    align-self: flex-end;
    margin-left: 0;
  }

  .tb-pill { top: 12px; left: 12px; height: 25px; font-size: 0.7rem; }

  .tb-txt {
    left: 14px;
    right: 14px;
    bottom: 14px;

    h2 { font-size: $text-xl; margin-bottom: 5px; }
  }

  .tb-meta { font-size: $text-xs; gap: 7px; }

  .tb-cta { display: none; }

  .tb-side { flex-direction: column; }

  .tb-anniv { flex: none; }
}
</style>
