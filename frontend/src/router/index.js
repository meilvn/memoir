import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const routes = [
  {
    path: '/',
    name: 'Home',
    component: () => import('@/views/HomeView.vue'),
    meta: { title: '首页' },
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录', guest: true },
  },
  {
    path: '/register',
    name: 'Register',
    component: () => import('@/views/RegisterView.vue'),
    meta: { title: '注册', guest: true },
  },
  {
    path: '/forgot-password',
    name: 'ForgotPassword',
    component: () => import('@/views/ForgotPasswordView.vue'),
    meta: { title: '找回密码', guest: true },
  },
  {
    path: '/reset-password',
    name: 'ResetPassword',
    component: () => import('@/views/ResetPasswordView.vue'),
    meta: { title: '重置密码', guest: true },
  },
  {
    path: '/gallery',
    name: 'Gallery',
    component: () => import('@/views/GalleryView.vue'),
    meta: { title: '回忆画廊', requiresAuth: true, keepAlive: true },
  },
  {
    path: '/albums',
    name: 'Albums',
    component: () => import('@/views/AlbumsView.vue'),
    meta: { title: '我的相册', requiresAuth: true },
  },
  {
    path: '/albums/:id',
    name: 'AlbumDetail',
    component: () => import('@/views/AlbumDetailView.vue'),
    meta: {
      title: '相册详情',
      requiresAuth: true,
      breadcrumb: [
        { label: '首页', to: '/' },
        { label: '我的相册', to: '/albums' },
      ],
    },
  },
  {
    path: '/gallery/:year/:month/:day',
    name: 'DateMedia',
    component: () => import('@/views/DateMediaView.vue'),
    meta: {
      title: '日期媒体',
      requiresAuth: true,
      breadcrumb: [
        { label: '首页', to: '/' },
        { label: '回忆画廊', to: '/gallery' },
      ],
    },
  },
  {
    path: '/media/:id',
    name: 'MediaDetail',
    component: () => import('@/views/MediaDetailView.vue'),
    meta: {
      title: '媒体详情',
      requiresAuth: true,
      // 详情页一屏锁视口：只允许右侧信息栏滚动，页面本身不再出现第二个滚动条
      fitViewport: true,
      breadcrumb: [
        { label: '首页', to: '/' },
        { label: '回忆画廊', to: '/gallery' },
      ],
    },
  },
  {
    path: '/stories',
    name: 'Stories',
    component: () => import('@/views/StoriesView.vue'),
    meta: { title: '回忆故事', requiresAuth: true },
  },
  {
    path: '/timeline',
    name: 'Timeline',
    component: () => import('@/views/TimelineView.vue'),
    meta: { title: '时间线', requiresAuth: true },
  },
  {
    path: '/stats',
    name: 'Stats',
    component: () => import('@/views/StatsView.vue'),
    meta: { title: '回忆洞察', requiresAuth: true },
  },
  {
    path: '/upload',
    name: 'Upload',
    component: () => import('@/views/UploadView.vue'),
    meta: { title: '上传回忆', requiresAuth: true },
  },
  {
    path: '/settings',
    name: 'Settings',
    component: () => import('@/views/SettingsView.vue'),
    meta: { title: '设置', requiresAuth: true },
  },
  {
    path: '/trash',
    name: 'Trash',
    component: () => import('@/views/TrashView.vue'),
    meta: {
      title: '回收站',
      requiresAuth: true,
      breadcrumb: [{ label: '首页', to: '/' }],
    },
  },
  {
    path: '/join',
    name: 'JoinFamily',
    component: () => import('@/views/JoinFamilyView.vue'),
    meta: {
      title: '加入家庭组',
      requiresAuth: true,
      breadcrumb: [{ label: '首页', to: '/' }],
    },
  },
  {
    path: '/year-review',
    name: 'YearReview',
    component: () => import('@/views/YearReviewView.vue'),
    meta: {
      title: '年度回忆报告',
      requiresAuth: true,
      breadcrumb: [
        { label: '首页', to: '/' },
        { label: '回忆洞察', to: '/stats' },
      ],
    },
  },
  {
    path: '/places',
    name: 'Places',
    component: () => import('@/views/PlacesView.vue'),
    meta: {
      title: '家庭足迹',
      requiresAuth: true,
      breadcrumb: [
        { label: '首页', to: '/' },
        { label: '回忆洞察', to: '/stats' },
      ],
    },
  },
  {
    path: '/milestones',
    name: 'Milestones',
    component: () => import('@/views/MilestonesView.vue'),
    meta: {
      title: '家庭纪念日',
      requiresAuth: true,
      breadcrumb: [
        { label: '首页', to: '/' },
        { label: '回忆洞察', to: '/stats' },
      ],
    },
  },
  {
    path: '/people',
    name: 'People',
    component: () => import('@/views/PeopleView.vue'),
    meta: {
      title: '出镜家人',
      requiresAuth: true,
      breadcrumb: [
        { label: '首页', to: '/' },
        { label: '回忆洞察', to: '/stats' },
      ],
    },
  },
  {
    path: '/people/:id',
    name: 'PersonDetail',
    component: () => import('@/views/PersonDetailView.vue'),
    meta: {
      title: '家人相册',
      requiresAuth: true,
      breadcrumb: [
        { label: '首页', to: '/' },
        { label: '出镜家人', to: '/people' },
      ],
    },
  },
  {
    path: '/travel-map',
    name: 'TravelMap',
    component: () => import('@/views/TravelMapView.vue'),
    meta: {
      title: '3D 旅行地图',
      requiresAuth: true,
    },
  },
  {
    path: '/travel-map/:city',
    name: 'TravelCity',
    component: () => import('@/views/TravelCityView.vue'),
    meta: {
      title: '城市旅行回忆',
      requiresAuth: true,
      breadcrumb: [
        { label: '首页', to: '/' },
        { label: '旅行地图', to: '/travel-map' },
      ],
    },
  },
  {
    path: '/slideshow',
    name: 'Slideshow',
    component: () => import('@/views/SlideshowView.vue'),
    meta: {
      title: '客厅电视放映室',
      requiresAuth: true,
      fullscreen: true,
    },
  },
  {
    path: '/admin/users',
    name: 'AdminUsers',
    component: () => import('@/views/admin/AdminUsersView.vue'),
    meta: {
      title: '用户管理',
      requiresAuth: true,
      requiresAdmin: true,
      breadcrumb: [{ label: '首页', to: '/' }],
    },
  },
  {
    path: '/admin/families',
    name: 'AdminFamilies',
    component: () => import('@/views/admin/AdminFamiliesView.vue'),
    meta: {
      title: '家庭组管理',
      requiresAuth: true,
      requiresAdmin: true,
      breadcrumb: [{ label: '首页', to: '/' }],
    },
  },
  {
    path: '/admin/logs',
    name: 'AdminLogs',
    component: () => import('@/views/admin/LogsView.vue'),
    meta: {
      title: '操作日志',
      requiresAuth: true,
      requiresAdmin: true,
      breadcrumb: [{ label: '首页', to: '/' }],
    },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: '页面未找到' },
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    // 同一组件内部切换（如详情页点“同故事照片”）保留当前滚动位置
    if (to.name === from.name) return {}
    return { top: 0, behavior: 'smooth' }
  },
})

router.beforeEach((to) => {
  document.title = `${to.meta.title || '回忆录'} - 家庭回忆录`
  const authStore = useAuthStore()
  if (to.meta.requiresAuth && !authStore.token) {
    return { name: 'Login', query: { redirect: to.fullPath } }
  }
  if (to.meta.requiresAdmin && authStore.user?.role !== 'ADMIN') {
    return { name: 'Home' }
  }
  if (to.meta.guest && authStore.token) {
    return { name: 'Home' }
  }
})

export default router
