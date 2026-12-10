import { ref } from 'vue'
import { familiesApi, API_BASE, peekSignedUrl } from '@/api'
import { prefetchSignedUrls, signOne } from '@/composables/useSignedUrl'
import { useAuthStore } from '@/stores/auth'

// 按登录用户缓存家庭成员映射，供详情页/故事卡片展示记录者署名
const membersMap = ref({})
const loadedForUser = ref('')
const signedTick = ref(0)
let inflight = null

export function useFamilyMembers() {
  const authStore = useAuthStore()

  function seedSelf() {
    const u = authStore.user
    if (!u?.id) return
    membersMap.value = {
      ...membersMap.value,
      [u.id]: {
        userId: u.id,
        name: u.nickname || u.username || '我',
        avatarUrl: u.avatarUrl || '',
      },
    }
  }

  async function ensureLoaded() {
    const uid = authStore.user?.id || ''
    if (!uid) return
    seedSelf()
    if (loadedForUser.value === uid) return
    if (inflight) return inflight

    inflight = familiesApi
      .getMyFamily()
      .then(async (res) => {
        const next = { ...membersMap.value }
        const avatarPaths = []
        for (const m of res?.members || []) {
          const id = m.userId || m.id
          if (!id) continue
          const name = m.nickname || m.username || '家人'
          next[id] = { userId: id, name, avatarUrl: m.avatarUrl || '' }
          if (m.avatarUrl && !/^https?:\/\//i.test(m.avatarUrl)) {
            avatarPaths.push(m.avatarUrl)
          }
        }
        membersMap.value = next
        loadedForUser.value = uid
        if (avatarPaths.length) {
          await prefetchSignedUrls(avatarPaths)
          signedTick.value++
        }
      })
      .catch(() => {
        loadedForUser.value = uid
      })
      .finally(() => {
        inflight = null
      })

    return inflight
  }

  function resolveAvatar(path) {
    void signedTick.value
    if (!path) return ''
    if (/^https?:\/\//i.test(path)) return path
    const hit = peekSignedUrl(path)
    if (hit) return `${API_BASE}${hit}`
    signOne(path).then((s) => {
      if (s) signedTick.value++
    })
    return ''
  }

  function getAuthor(userId, fallbackUser = null) {
    if (fallbackUser && (fallbackUser.nickname || fallbackUser.username)) {
      const name = fallbackUser.nickname || fallbackUser.username
      return {
        name,
        initial: name[0] || '家',
        avatarUrl: resolveAvatar(fallbackUser.avatarUrl),
        isMe: (fallbackUser.id || userId) === authStore.user?.id,
      }
    }
    if (!userId) return null
    const hit = membersMap.value[userId]
    if (!hit) return null
    return {
      name: hit.name,
      initial: hit.name?.[0] || '家',
      avatarUrl: resolveAvatar(hit.avatarUrl),
      isMe: userId === authStore.user?.id,
    }
  }

  return { ensureLoaded, getAuthor }
}
