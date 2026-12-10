import { ref } from 'vue'

// 当前页动态面包屑标题（如具体相册名、照片拍摄日期），路由切换时由 AppBreadcrumb 自动重置
const dynamicTitle = ref('')

export function useBreadcrumb() {
  function setCrumbTitle(title) {
    dynamicTitle.value = title ? String(title).trim() : ''
  }

  function clearCrumbTitle() {
    dynamicTitle.value = ''
  }

  return { dynamicTitle, setCrumbTitle, clearCrumbTitle }
}
