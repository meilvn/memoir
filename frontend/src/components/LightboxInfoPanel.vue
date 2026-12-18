<template>
  <!-- 信息抽屉：默认收起，点右上「信息」才展开 -->
  <aside class="lb-panel" aria-label="这张回忆的信息">
    <div class="lbp-kicker">
      {{ current?.mediaType === 'VIDEO' ? 'VIDEO' : 'PHOTO' }}
      <template v-if="current?.width"> · {{ current.width }} × {{ current.height }}</template>
    </div>
    <h2 class="lbp-date serif">{{ formatDate(current?.takenAt) }}</h2>
    <p class="lbp-sub">
      <span v-if="yearsAgoLabel" class="lbp-ago">{{ yearsAgoLabel }}</span>
      <span>{{ uploadMeta }}</span>
    </p>

    <div class="lbp-hr" />

    <div v-if="placeText" class="lbp-field">
      <span class="lbp-ic"><AppIcon name="pin" :size="11" /></span>
      <div>
        <p class="lbp-lab">地点</p>
        <p class="lbp-val">{{ placeText }}</p>
      </div>
    </div>

    <div class="lbp-field">
      <span class="lbp-ic"><AppIcon name="user" :size="11" /></span>
      <div>
        <p class="lbp-lab">出镜的人</p>
        <div v-if="people.length" class="lbp-chips">
          <button
            v-for="p in people"
            :key="p.id"
            class="lbp-chip"
            @click="emit('go-person', p.id)"
          >
            <i />
            {{ p.name || '家人' }}
          </button>
          <router-link to="/people" class="lbp-chip ghost">全部人物</router-link>
        </div>
        <p v-else class="lbp-val dim">还没有标记人物，去「出镜家人」里认一认</p>
      </div>
    </div>

    <div class="lbp-field">
      <span class="lbp-ic"><AppIcon name="edit" :size="11" /></span>
      <div class="lbp-field-grow">
        <p class="lbp-lab">它讲了什么</p>
        <div v-if="loading" class="lbp-note skeleton">正在读这张的备注…</div>
        <div v-else-if="note?.content" class="lbp-note">
          {{ note.content }}
          <button class="lbp-edit" @click="emit('go-detail')">编辑</button>
        </div>
        <button v-else class="lbp-note empty" @click="emit('go-detail')">＋ 写一句这张照片的故事</button>
      </div>
    </div>

    <div class="lbp-acts">
      <button class="lbp-act main" @click="emit('write-story')">
        <AppIcon name="book" :size="13" />写进故事
      </button>
      <button class="lbp-act" @click="emit('go-detail')">
        <AppIcon name="folder" :size="13" />加入相册
      </button>
      <button class="lbp-act" @click="emit('copy-link')">
        <AppIcon name="user" :size="13" />喊家人来看
      </button>
    </div>

    <div class="lbp-talk">
      <div class="lbp-talk-head">
        <span>家人的回应</span>
        <em>{{ comments.length || '还没有' }}{{ comments.length ? ' 条' : '' }}</em>
      </div>
      <div v-if="comments.length" class="lbp-msgs">
        <div v-for="c in comments" :key="c.id" class="lbp-msg">
          <span class="lbp-av">{{ (c.author?.nickname || '家').slice(0, 1) }}</span>
          <div class="lbp-bub">
            <b>{{ c.author?.nickname || '家人' }} · {{ shortDate(c.createdAt) }}</b>
            {{ c.content }}
            <button v-if="canDelete(c)" class="lbp-del" title="删除" @click="emit('delete-comment', c)">
              <AppIcon name="trash" :size="11" />
            </button>
          </div>
        </div>
      </div>
      <p v-else class="lbp-nomsg">说句话，这条回忆就不再只有你记得。</p>
      <form class="lbp-input" @submit.prevent="emit('submit-comment')">
        <input
          :value="commentDraft"
          type="text"
          maxlength="200"
          placeholder="说点什么…"
          :disabled="commentSending"
          @input="emit('draft-change', $event.target.value)"
        />
        <button class="lbp-send" type="submit" :disabled="!commentDraft.trim() || commentSending">
          <AppIcon name="send" :size="12" />
        </button>
      </form>
    </div>
  </aside>
</template>

<script setup>
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  current: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  note: { type: Object, default: null },
  people: { type: Array, default: () => [] },
  comments: { type: Array, default: () => [] },
  commentDraft: { type: String, default: '' },
  commentSending: { type: Boolean, default: false },
  canDelete: { type: Function, default: () => false },
})
const emit = defineEmits([
  'go-person',
  'go-detail',
  'write-story',
  'copy-link',
  'submit-comment',
  'delete-comment',
  'draft-change',
])

const placeText = computed(() => {
  const loc = props.current?.location
  if (!loc) return ''
  const parts = [loc.city, loc.district, loc.place || loc.name].filter(Boolean)
  if (parts.length) return parts.join(' · ')
  return loc.country || ''
})

const yearsAgoLabel = computed(() => {
  const t = props.current?.takenAt
  if (!t) return ''
  const y = new Date(t).getFullYear()
  const now = new Date().getFullYear()
  const diff = now - y
  if (diff <= 0) return '今年'
  return `${diff} 年前的今天`
})

const uploadMeta = computed(() => {
  const t = props.current?.takenAt
  if (!t) return ''
  const d = new Date(t)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const who = props.current?.uploader?.nickname || props.current?.uploader?.username
  return who ? `${hh}:${mm} · 由${who}上传` : `${hh}:${mm}`
})

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

function shortDate(v) {
  if (!v) return ''
  const d = new Date(v)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return `今天 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}
</script>

<style scoped lang="scss">
/* ===== 信息抽屉（暖调玻璃，和照片同一层，不刺眼） ===== */
.lb-panel {
  width: 368px;
  flex: 0 0 auto;
  margin: $space-2 0 $space-3;
  padding: 20px;
  border-radius: 18px;
  overflow-y: auto;
  background: linear-gradient(180deg, rgba(46, 35, 27, 0.96), rgba(34, 26, 20, 0.97));
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(22px);
  color: #f7f1ea;
  animation: lb-panel-in 0.24s $ease-out;
  scrollbar-width: thin;
}

@keyframes lb-panel-in {
  from { opacity: 0; transform: translateX(16px); }
  to { opacity: 1; transform: translateX(0); }
}

.lbp-kicker {
  font-size: 10.5px;
  letter-spacing: 0.18em;
  color: rgba(255, 255, 255, 0.56);
  margin-bottom: 9px;
}

.lbp-date {
  font-size: 24px;
  font-weight: 600;
  letter-spacing: 0.5px;
  color: #fbf5ee;
}

.lbp-sub {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 7px;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.66);
}

.lbp-ago {
  padding: 2px 8px;
  border-radius: $radius-full;
  background: rgba(201, 111, 74, 0.18);
  color: #efb79b;
  font-weight: 600;
  font-size: 11px;
}

.lbp-hr {
  height: 1px;
  background: rgba(255, 255, 255, 0.09);
  margin: 13px 0;
}

.lbp-field {
  display: flex;
  gap: 10px;
  margin-bottom: 11px;
}

.lbp-field-grow { flex: 1; min-width: 0; }

.lbp-ic {
  width: 22px;
  height: 22px;
  flex: 0 0 auto;
  margin-top: 1px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.07);
  color: #dda98e;
}

.lbp-lab {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.06em;
  color: rgba(255, 255, 255, 0.64);
  margin-bottom: 5px;
}

.lbp-val {
  font-size: 13.5px;
  line-height: 1.55;
  color: #f1eae2;

  &.dim { color: rgba(255, 255, 255, 0.5); font-size: 12.5px; }
}

.lbp-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.lbp-chip {
  height: 23px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: $radius-full;
  border: 1px solid rgba(255, 255, 255, 0.13);
  background: rgba(255, 255, 255, 0.05);
  color: #f1eae2;
  font-size: 12px;
  cursor: pointer;
  transition: $transition-fast;

  i {
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.22);
    background-size: cover;
    background-position: center;
  }

  &:hover { background: rgba(255, 255, 255, 0.1); }

  &.ghost { color: rgba(255, 255, 255, 0.62); }
}

.lbp-note {
  position: relative;
  width: 100%;
  text-align: left;
  padding: 11px 58px 11px 12px;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.05);
  font-family: $font-serif;
  font-size: 13.5px;
  line-height: 1.75;
  color: #f2ebe3;

  &.skeleton { color: rgba(255, 255, 255, 0.45); font-family: $font-sans; font-size: 12.5px; }

  &.empty {
    padding: 11px 12px;
    font-family: $font-sans;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.55);
    cursor: pointer;
    border-style: dashed;

    &:hover { color: #efb79b; border-color: rgba(201, 111, 74, 0.5); }
  }
}

.lbp-edit {
  position: absolute;
  right: 10px;
  top: 11px;
  border: 0;
  background: none;
  color: #e0a98c;
  font-family: $font-sans;
  font-size: 10.5px;
  letter-spacing: 0.04em;
  cursor: pointer;
}

.lbp-acts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 3px;
}

.lbp-act {
  height: 35px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.05);
  color: #f1eae2;
  font-size: 12.5px;
  cursor: pointer;
  transition: $transition-fast;

  &:hover { background: rgba(255, 255, 255, 0.1); }

  &.main {
    grid-column: 1 / -1;
    background: var(--primary);
    border-color: transparent;
    color: #fff;
    font-weight: 600;
    box-shadow: 0 8px 20px rgba(201, 111, 74, 0.32);

    &:hover { background: var(--primary-dark); }
  }
}

.lbp-talk { margin-top: 14px; }

.lbp-talk-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 9px;
  font-size: 12px;
  font-weight: 600;
  color: #efe7de;

  em { font-style: normal; font-size: 10.5px; font-weight: 400; color: rgba(255, 255, 255, 0.5); }
}

.lbp-msgs { display: flex; flex-direction: column; gap: 8px; }

.lbp-msg { display: flex; gap: 8px; }

.lbp-av {
  width: 23px;
  height: 23px;
  flex: 0 0 auto;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(201, 111, 74, 0.22);
  color: #efb79b;
  font-size: 10px;
}

.lbp-bub {
  position: relative;
  flex: 1;
  min-width: 0;
  padding: 7px 10px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.06);
  font-size: 12.5px;
  line-height: 1.55;
  color: #f1eae2;

  b { display: block; margin-bottom: 1px; font-size: 11px; font-weight: 500; color: rgba(255, 255, 255, 0.62); }
}

.lbp-del {
  position: absolute;
  right: 6px;
  top: 6px;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: rgba(255, 255, 255, 0.35);
  cursor: pointer;
  opacity: 0;
  transition: $transition-fast;

  &:hover { color: #efb79b; background: rgba(255, 255, 255, 0.08); }
}

.lbp-msg:hover .lbp-del { opacity: 1; }

.lbp-nomsg {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.42);
  margin-bottom: 9px;
}

.lbp-input {
  height: 36px;
  display: flex;
  align-items: center;
  padding: 0 5px 0 13px;
  border-radius: $radius-full;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: none;
    color: #f7f1ea;
    font-size: 12.5px;
    outline: none;

    &::placeholder { color: rgba(255, 255, 255, 0.4); }
  }
}

.lbp-send {
  width: 27px;
  height: 27px;
  flex: 0 0 auto;
  border: 0;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: $transition-fast;

  &:disabled { opacity: 0.4; cursor: default; }
}

@media (max-width: 640px) {
  /* 手机上信息面板改成底部抽屉，只占下半屏，图片仍然看得到 */
  .lb-panel {
    width: auto;
    margin: 0;
    max-height: 56vh;
    border-radius: 18px 18px 0 0;
    border-bottom: 0;
    padding: 16px 16px 18px;
    animation: lb-sheet-in 0.24s $ease-out;
  }

  @keyframes lb-sheet-in {
    from { transform: translateY(24px); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }

  .lbp-date { font-size: 20px; }
}
</style>
