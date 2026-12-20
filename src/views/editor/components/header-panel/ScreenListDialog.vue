<template>
  <ar-modal v-model:visible="visible" title="画面列表" :footer="false" width="600px">
    <form class="flex gap-2" @submit.prevent="createScreen">
      <ar-input v-model="newTitle" placeholder="新画面名称" :max-length="50" />
      <ar-input v-model="newScreenId" placeholder="标识，可不填，例如 pump-detail" :max-length="64" />
      <ar-button type="primary" html-type="submit" :disabled="!newTitle.trim()" :loading="isCreating">
        新建
      </ar-button>
    </form>
    <div class="mt-1 text-xs text-gray-400">标识用于网址和跳转，创建后不能修改。</div>
    <div v-if="createError" class="mt-1 text-xs text-red-500" role="alert">{{ createError }}</div>

    <ar-alert v-if="listError" class="mt-4" type="error">
      画面列表加载失败：{{ listError }}
      <template #action><ar-button size="small" @click="loadScreens">重试</ar-button></template>
    </ar-alert>
    <div v-else-if="isLoading" class="mt-4 text-center text-gray-400">正在加载...</div>
    <ul v-else class="mt-4 max-h-96 overflow-auto">
      <li
        v-for="screen in screens"
        :key="screen.screenId"
        class="flex items-center gap-3 border-b border-gray-100 py-2"
        :data-screen-id="screen.screenId"
      >
        <div class="min-w-0 flex-1">
          <div class="truncate">{{ screen.title }}</div>
          <div class="truncate text-xs text-gray-400">
            {{ screen.screenId }} · {{ screen.error || `${screen.nodeCount} 个图元` }}
            <template v-if="formatTime(screen.updatedAt)">
              · {{ formatTime(screen.updatedAt) }} 保存
            </template>
          </div>
        </div>
        <ar-tag v-if="screen.hasDraft" color="orange">有未保存的修改</ar-tag>
        <ar-tag v-if="editorStore.hasDocument && screen.screenId === editorStore.documentMeta.screenId" color="blue">当前</ar-tag>
        <ar-button v-else size="small" :disabled="Boolean(screen.error) && !screen.hasDraft" @click="openScreen(screen.screenId)">
          打开
        </ar-button>
        <ar-button size="small" status="danger" @click="confirmDelete(screen)">删除</ar-button>
      </li>
    </ul>
  </ar-modal>
</template>

<script setup>
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { Message, Modal } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'
import '@arco-design/web-vue/es/modal/style/css.js'
import { getScreenRepository, ScreenInUseError } from '@/runtime/screenRepository'
import { formatTime } from '@/utils/formatTime'
import { hasDraft } from '@/utils/screenDrafts'

const visible = defineModel('visible', { type: Boolean, default: false })
const route = useRoute()
const router = useRouter()
const editorStore = useEditorStore()
const screens = ref([])
const listError = ref('')
const isLoading = ref(false)
const newTitle = ref('')
const newScreenId = ref('')
const createError = ref('')
const isCreating = ref(false)

let loadToken = 0
const loadScreens = async () => {
  const token = ++loadToken
  listError.value = ''
  isLoading.value = true
  try {
    const result = await getScreenRepository().list()
    if (token === loadToken) screens.value = result.map((screen) => ({ ...screen, hasDraft: hasDraft(screen.screenId) }))
  } catch (error) {
    if (token === loadToken) listError.value = error.message
  } finally {
    if (token === loadToken) isLoading.value = false
  }
}
watch(visible, (isVisible) => {
  if (!isVisible) return
  createError.value = ''
  void loadScreens()
})

// 通过网址切换，浏览器的后退键可以回到上一个画面。
const openScreen = (screenId) => {
  visible.value = false
  // 上次打开失败时网址没有变化，需要直接打开。
  if (route.query.screenId === screenId) void editorStore.openScreen(screenId)
  else void router.push({ query: { screenId } })
}

const MAX_LISTED_SCREENS = 10
const confirmForceDelete = (screen, usedBy) => {
  const names = usedBy.slice(0, MAX_LISTED_SCREENS).map(({ title }) => `“${title}”`).join('、')
  const rest = usedBy.length > MAX_LISTED_SCREENS ? ` 等 ${usedBy.length} 个画面` : ''
  Modal.confirm({
    title: '其他画面还在使用',
    content: `${names}${rest}的跳转、Iframe 或弹窗指向“${screen.title}”，删除后将无法打开。`,
    okText: '仍然删除',
    okButtonProps: { status: 'danger' },
    cancelText: '取消',
    onOk: () => void deleteScreen(screen, { force: true }),
  })
}

const deleteScreen = async (screen, options) => {
  try {
    await editorStore.deleteScreen(screen, options)
    Message.success(`已删除“${screen.title}”`)
  } catch (error) {
    if (error instanceof ScreenInUseError) {
      confirmForceDelete(screen, error.usedBy)
      return
    }
    const isConflict = error.reason === 'conflict'
    const reason = isConflict ? '画面刚刚被修改过，请确认后再删除' : error.message
    Message.error(`没有删除：${reason}`)
  }
  void loadScreens()
}

const confirmDelete = (screen) => {
  const draftText = screen.hasDraft ? '，没有保存的修改也会丢失' : ''
  Modal.confirm({
    title: '删除画面',
    content: `确定删除“${screen.title}”（${screen.screenId}）吗？删除后无法撤销${draftText}。`,
    okText: '删除',
    okButtonProps: { status: 'danger' },
    cancelText: '取消',
    onOk: () => void deleteScreen(screen),
  })
}

const createScreen = async () => {
  const title = newTitle.value.trim()
  if (!title || isCreating.value) return
  isCreating.value = true
  createError.value = ''
  try {
    // 不能离开当前画面时，原因显示在画布上方。
    if (await editorStore.createScreen(title, newScreenId.value)) {
      newTitle.value = ''
      newScreenId.value = ''
    }
    visible.value = false
  } catch (error) {
    createError.value = `没有新建：${error.message}`
  } finally {
    isCreating.value = false
  }
}
</script>
