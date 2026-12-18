import { ref } from 'vue'
import { useToast } from 'vue-toastification'
import { notesApi, peopleApi } from '@/api'
import { useAuthStore } from '@/stores/auth'

// 灯箱信息抽屉的数据加载、家人回应提交与删除
export function useLightboxInfo(current) {
  const toast = useToast()
  const authStore = useAuthStore()
  const infoLoading = ref(false)
  const infoNote = ref(null)
  const infoPeople = ref([])
  const infoComments = ref([])
  const commentDraft = ref('')
  const commentSending = ref(false)
  let infoToken = 0

  async function loadInfo() {
    const m = current.value
    if (!m) return
    const token = ++infoToken
    infoLoading.value = true
    infoNote.value = null
    infoPeople.value = []
    infoComments.value = []
    try {
      const [note, people, comments] = await Promise.allSettled([
        notesApi.findByMedia(m.id),
        peopleApi.getMediaPeople(m.id),
        notesApi.getComments(m.id),
      ])
      if (token !== infoToken) return
      if (note.status === 'fulfilled') infoNote.value = note.value
      if (people.status === 'fulfilled') {
        const list = Array.isArray(people.value) ? people.value : (people.value?.faces || people.value?.people || [])
        infoPeople.value = list
          .map((f) => f.person || f)
          .filter((p) => p && (p.name || p.id))
      }
      if (comments.status === 'fulfilled') {
        infoComments.value = Array.isArray(comments.value) ? comments.value : []
      }
    } finally {
      if (token === infoToken) infoLoading.value = false
    }
  }

  function canDelete(c) {
    const me = authStore.user?.id
    return !!me && (c.userId === me || authStore.user?.role === 'ADMIN')
  }

  async function submitComment() {
    const m = current.value
    const text = commentDraft.value.trim()
    if (!m || !text || commentSending.value) return
    commentSending.value = true
    try {
      const saved = await notesApi.addComment(m.id, text)
      if (saved) infoComments.value.push(saved)
      commentDraft.value = ''
    } catch (e) {
      toast.error(e?.message || '留言失败，稍后再试')
    } finally {
      commentSending.value = false
    }
  }

  async function deleteComment(c) {
    try {
      await notesApi.removeComment(c.id)
      infoComments.value = infoComments.value.filter((x) => x.id !== c.id)
    } catch (e) {
      toast.error(e?.message || '删除失败')
    }
  }

  return {
    infoLoading,
    infoNote,
    infoPeople,
    infoComments,
    commentDraft,
    commentSending,
    loadInfo,
    canDelete,
    submitComment,
    deleteComment,
  }
}
