<template>
  <div class="canvas-toolbar flex items-center gap-2 px-3 py-2 bg-white border-b border-gray-200">
    <!-- 缩放控件 -->
    <div class="flex items-center gap-2">
      <ar-button-group size="small">
        <ar-button @click="zoomOut" :disabled="scale <= MIN_SCALE">
          <icon-minus />
        </ar-button>
        <ar-dropdown @select="handleZoomSelect" :popup-max-height="false">
          <ar-button class="min-w-[80px]">
            {{ Math.round(scale * 100) }}%
            <icon-down />
          </ar-button>
          <template #content>
            <ar-doption value="zoom-fit">适合窗口</ar-doption>
            <ar-doption value="zoom-actual">实际大小 (100%)</ar-doption>
            <ar-divider :margin="4" />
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
        <ar-button @click="zoomIn" :disabled="scale >= MAX_SCALE">
          <icon-plus />
        </ar-button>
      </ar-button-group>
    </div>

    <ar-divider direction="vertical" />

    <!-- 视图控制 -->
    <div class="flex items-center gap-1">
      <ar-tooltip content="居中显示">
        <ar-button size="small" @click="centerCanvas">
          <icon-eye />
        </ar-button>
      </ar-tooltip>

      <ar-tooltip content="适合窗口">
        <ar-button size="small" @click="zoomToFit">
          <icon-fullscreen />
        </ar-button>
      </ar-tooltip>

      <ar-tooltip content="实际大小">
        <ar-button size="small" @click="zoomToActualSize"> </ar-button>
      </ar-tooltip>
    </div>

    <ar-divider direction="vertical" />

    <!-- 网格和对齐控制 -->
    <div class="flex items-center gap-1">
      <ar-tooltip content="显示网格">
        <ar-button
          size="small"
          :type="canvasState.showGrid ? 'primary' : 'secondary'"
          @click="toggleGrid"
        >
          <!-- <icon-grid /> -->
        </ar-button>
      </ar-tooltip>

      <ar-tooltip content="网格对齐">
        <ar-button
          size="small"
          :type="canvasState.snapToGrid ? 'primary' : 'secondary'"
          @click="toggleSnapToGrid"
        >
          <icon-attachment />
        </ar-button>
      </ar-tooltip>

      <ar-tooltip content="显示标尺">
        <ar-button
          size="small"
          :type="canvasState.showRulers ? 'primary' : 'secondary'"
          @click="toggleRulers"
        >
          <!-- <icon-ruler /> -->
          标尺
        </ar-button>
      </ar-tooltip>
    </div>

    <ar-divider direction="vertical" />

    <!-- 画布信息 -->
    <div class="flex items-center gap-2 text-xs text-gray-500">
      <span>{{ canvasState.width }}×{{ canvasState.height }}</span>
      <span v-if="canvasState.showCanvasInfo">
        | 位置: ({{ Math.round(stagePosition.x) }}, {{ Math.round(stagePosition.y) }})
      </span>
    </div>

    <!-- 右侧工具 -->
    <div class="ml-auto flex items-center gap-1"></div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import {
  IconMinus,
  IconPlus,
  IconDown,
  IconEye,
  IconFullscreen,
  IconFullscreenExit,
  IconAttachment,
  // IconRuler,
  IconSettings,
} from '@arco-design/web-vue/es/icon'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'

const props = defineProps({
  getStage: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits([
  'zoomIn',
  'zoomOut',
  'setScale',
  'zoomToFit',
  'zoomToActualSize',
  'centerCanvas',
  'toggleSettings',
  'toggleFullscreen',
])

// 使用编辑器设置 store
const settingsStore = useEditorSettingsStore()
const { scale, canvasState, MIN_SCALE, MAX_SCALE } = settingsStore

const showSettings = ref(false)
const isFullscreen = ref(false)

// 计算舞台位置
const stagePosition = computed(() => {
  const stage = props.getStage?.()
  if (!stage) return { x: 0, y: 0 }
  return stage.position()
})

// 事件处理
const zoomIn = () => emit('zoomIn')
const zoomOut = () => emit('zoomOut')
const zoomToFit = () => emit('zoomToFit')
const zoomToActualSize = () => emit('zoomToActualSize')
const centerCanvas = () => emit('centerCanvas')

const toggleGrid = () => settingsStore.toggleGrid()
const toggleSnapToGrid = () => settingsStore.toggleSnapToGrid()
const toggleRulers = () => settingsStore.toggleRulers()

const toggleSettings = () => {
  showSettings.value = !showSettings.value
  emit('toggleSettings', showSettings.value)
}

const handleZoomSelect = (value) => {
  switch (value) {
    case 'zoom-fit':
      zoomToFit()
      break
    case 'zoom-actual':
      zoomToActualSize()
      break
    default:
      const scale = parseInt(value) / 100
      emit('setScale', scale)
  }
}
</script>

<style scoped>
.canvas-toolbar {
  user-select: none;
  backdrop-filter: blur(8px);
}

.canvas-toolbar .arco-btn {
  border-radius: 4px;
}

.canvas-toolbar .arco-divider-vertical {
  height: 20px;
  margin: 0 8px;
}
</style>
