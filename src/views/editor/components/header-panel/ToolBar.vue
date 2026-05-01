<template>
  <div class="w-full h-full flex items-center justify-between px-4">
    <!-- 中间：缩放控制 -->
    <div class="flex items-center">
      <ar-space>
        <ar-button @click="handleUndo" :disabled="!canUndo">
          <template #icon>
            <icon-undo />
          </template>
        </ar-button>
        <ar-button @click="handleRedo" :disabled="!canRedo">
          <template #icon>
            <icon-redo />
          </template>
        </ar-button>
      </ar-space>

      <ar-space class="ml-2">
        <ar-dropdown @select="handleZoomSelect" :popup-max-height="false">
          <ar-button>
            <ar-space class="flex justify-center items-center px-2">
              {{ formatter }} <icon-down />
            </ar-space>
          </ar-button>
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
      </ar-space>
    </div>

    <!-- 右侧：其他工具 -->
    <div class="flex items-center gap-2">
      <ar-tooltip content="变量中心">
        <ar-button
          shape="circle"
          size="small"
          :type="variableCenterVisible ? 'primary' : 'secondary'"
          @click="handleToggleVariableCenter"
        >
          <icon-tags />
        </ar-button>
      </ar-tooltip>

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
import { storeToRefs } from 'pinia'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorHistoryStore } from '@/store/modules/useEditorHistory'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import { IconDown, IconUndo, IconRedo } from '@arco-design/web-vue/es/icon'

const canvasSettingVisible = defineModel('canvasSettingVisible', { default: false })
const variableCenterVisible = defineModel('variableCenterVisible', { default: false })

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
const scaleValue = computed(() => settingsStore.scale)

// 使用节点管理 store
const nodeStore = useEditorNodesStore()

// 使用历史记录 store
const historyStore = useEditorHistoryStore()
const { canUndo, canRedo } = storeToRefs(historyStore)

// 撤销操作
const handleUndo = () => {
  historyStore.undo()
}

// 重做操作
const handleRedo = () => {
  historyStore.redo()
}

// 保存操作
const handleSave = () => {
  nodeStore.setSavePoint()
  // 这里可以添加实际的保存逻辑
  console.log('Project saved')
}

// 格式化函数
const formatter = computed(() => {
  // 直接使用store中的scale值
  const currentScale = scaleValue.value
  if (!isFinite(currentScale) || currentScale <= 0) {
    return '100%' // 默认值
  }
  return `${Math.round(currentScale * 100)}%`
})

// 缩放操作方法
const zoomIn = () => {
  if (props.canvasControls?.zoomIn) {
    props.canvasControls.zoomIn()
    return
  }

  const newScale = Math.min(MAX_SCALE, scaleValue.value + SCALE_STEP)
  settingsStore.setScale(newScale)
}

const zoomOut = () => {
  if (props.canvasControls?.zoomOut) {
    props.canvasControls.zoomOut()
    return
  }

  const newScale = Math.max(MIN_SCALE, scaleValue.value - SCALE_STEP)
  settingsStore.setScale(newScale)
}

const zoomToFit = () => {
  if (props.canvasControls?.zoomToFit) {
    props.canvasControls.zoomToFit()
  }
}

const zoomToActualSize = () => {
  if (props.canvasControls?.zoomToActualSize) {
    props.canvasControls.zoomToActualSize()
    return
  }

  settingsStore.setScale(1)
}

const setScalePercent = (percent) => {
  const newScale = percent / 100
  if (isFinite(newScale) && newScale > 0) {
    if (props.canvasControls?.setScale) {
      props.canvasControls.setScale(newScale)
      return
    }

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

const handleToggleVariableCenter = () => {
  variableCenterVisible.value = !variableCenterVisible.value
}

onMounted(() => {})

onUnmounted(() => {})
</script>
