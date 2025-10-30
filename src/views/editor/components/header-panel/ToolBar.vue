<template>
  <div class="w-full h-full flex items-center justify-between px-4">
    <!-- 中间：缩放控制 -->
    <div class="flex items-center">
      <ar-dropdown @select="handleZoomSelect" :popup-max-height="false">
        <div>{{ formatter }} <icon-down /></div>
        <template #content>
          <ar-doption value="zoom-in" class="min-w-[160px]">放大 + </ar-doption>
          <ar-doption value="zoom-out">缩小 - </ar-doption>
          <ar-doption value="zoom-fit">适合窗口</ar-doption>
          <ar-doption value="zoom-actual">实际大小</ar-doption>
          <ar-doption value="25">25%</ar-doption>
          <ar-doption value="50">50%</ar-doption>
          <ar-doption value="75">75%</ar-doption>
          <ar-doption value="100">100%</ar-doption>
          <ar-doption value="125">125%</ar-doption>
          <ar-doption value="150">150%</ar-doption>
          <ar-doption value="200">200%</ar-doption>
          <ar-doption value="400">400%</ar-doption>
        </template>
      </ar-dropdown>
    </div>

    <!-- 右侧：其他工具 -->
    <div class="flex items-center gap-2">
      <ar-tooltip content="画布设置">
        <ar-button
          shape="circle"
          size="small"
          :type="canvasSettingVisible ? 'primary' : 'secondary'"
          @click="handleToggleSettings"
        >
          <icon-settings />
        </ar-button>
      </ar-tooltip>

      <ar-tooltip content="全屏模式">
        <ar-button size="small" shape="circle" @click="handleToggleFullscreen">
          <icon-fullscreen-exit v-if="isFullscreen" />
          <icon-fullscreen v-else />
        </ar-button>
      </ar-tooltip>
    </div>
  </div>
</template>
<script setup>
import { onMounted, onUnmounted, computed, ref } from 'vue'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import { IconDown } from '@arco-design/web-vue/es/icon'

const canvasSettingVisible = defineModel('canvasSettingVisible', { default: false })

// 新增 props 用于获取 stage 实例和画布控制方法
const props = defineProps({
  getStage: {
    type: Function,
    default: null,
  },
  getMainLayer: {
    type: Function,
    default: null,
  },
  canvasControls: {
    type: Object,
    default: null,
  },
})

// 使用编辑器设置 store
const settingsStore = useEditorSettingsStore()
const { MIN_SCALE, MAX_SCALE, SCALE_STEP } = settingsStore
const scale = computed(() => settingsStore.scale)

// 使用节点管理 store
const nodeStore = useEditorNodesStore()

// 直接使用 store 的响应式计算属性
const { canUndo, canRedo, hasUnsavedChanges, historyInfo } = nodeStore

// 撤销操作
const handleUndo = () => {
  if (canUndo) {
    nodeStore.undo()
  }
}

// 重做操作
const handleRedo = () => {
  if (canRedo) {
    nodeStore.redo()
  }
}

// 保存操作
const handleSave = () => {
  nodeStore.setSavePoint()
  // 这里可以添加实际的保存逻辑
  console.log('Project saved')
}

// 键盘快捷键
const handleKeydown = (e) => {
  // 检查是否在输入框中
  if (
    e.target.tagName === 'INPUT' ||
    e.target.tagName === 'TEXTAREA' ||
    e.target.isContentEditable
  ) {
    return
  }

  const isCtrlOrCmd = e.ctrlKey || e.metaKey

  if (isCtrlOrCmd) {
    switch (e.key.toLowerCase()) {
      case 'z':
        e.preventDefault()
        if (e.shiftKey) {
          handleRedo()
        } else {
          handleUndo()
        }
        break
      case 'y':
        e.preventDefault()
        handleRedo()
        break
      case 's':
        e.preventDefault()
        handleSave()
        break
      case '=':
      case '+':
        // Ctrl/Cmd + = 或 + 键放大
        e.preventDefault()
        zoomIn()
        break
      case '-':
        // Ctrl/Cmd + - 键缩小
        e.preventDefault()
        zoomOut()
        break
      case '0':
        // Ctrl/Cmd + 0 重置到100%
        e.preventDefault()
        zoomToActualSize()
        break
    }
  }
}

// 格式化函数
const formatter = computed(() => {
  // 直接使用store中的scale值
  const scale = settingsStore.scale
  if (!isFinite(scale) || scale <= 0) {
    return '100%' // 默认值
  }
  return `${Math.round(scale * 100)}%`
})

// 缩放操作方法
const zoomIn = () => {
  const newScale = Math.min(MAX_SCALE, scale + SCALE_STEP)
  settingsStore.setScale(newScale)
}

const zoomOut = () => {
  const newScale = Math.max(MIN_SCALE, scale - SCALE_STEP)
  settingsStore.setScale(newScale)
}

const zoomToFit = () => {
  if (props.canvasControls?.zoomToFit) {
    props.canvasControls.zoomToFit()
  }
}

const zoomToActualSize = () => {
  settingsStore.setScale(1)
}

const setScalePercent = (percent) => {
  const newScale = percent / 100
  if (isFinite(newScale) && newScale > 0) {
    settingsStore.setScale(newScale)
  }
}

// 处理下拉选择事件
const handleZoomSelect = (value) => {
  switch (value) {
    case 'zoom-in':
      zoomIn()
      break
    case 'zoom-out':
      zoomOut()
      break
    case 'zoom-fit':
      zoomToFit()
      break
    case 'zoom-actual':
      zoomToActualSize()
      break
    default:
      // 设置具体的缩放比例
      const scalePercent = parseFloat(value)
      if (!isNaN(scalePercent) && scalePercent > 0) {
        setScalePercent(scalePercent)
      } else {
        console.warn('Invalid scale percentage:', value)
      }
  }
}

const isFullscreen = ref(false)
const handleToggleFullscreen = () => {
  isFullscreen.value = !isFullscreen.value
  if (isFullscreen.value) {
    document.documentElement.requestFullscreen?.()
  } else {
    document.exitFullscreen?.()
  }
}

const handleToggleSettings = () => {
  canvasSettingVisible.value = !canvasSettingVisible.value
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})
</script>
