<template>
  <ar-layout class="w-screen h-screen">
    <ar-layout-header class="h-10">
      <div class="w-full h-full flex justify-between items-center px-2 bg-gray-50">
        <HeaderLeft></HeaderLeft>
        <ToolBar
          v-model:canvasSettingVisible="canvasSettingVisible"
          :getStage="getStage"
          :getMainLayer="getMainLayer"
          :canvasControls="canvasControls"
        ></ToolBar>
        <div class="w-[200px]"></div>
      </div>
    </ar-layout-header>
    <ar-layout class="overflow-hidden">
      <ar-layout-sider>
        <ComponentPanel></ComponentPanel>
      </ar-layout-sider>
      <ar-layout-content class="bg-gray-100 relative">
        <div
          ref="canvasContainer"
          class="w-full h-full overflow-hidden relative canvas-container"
          :class="{ 'drag-over': isDragOver, panning: canvasState.isPanning }"
          @drop="handleDrop"
          @dragover="handleDragOver"
          @dragenter="handleDragEnterLocal"
          @dragleave="handleDragLeaveLocal"
          @mousedown="handleMouseDown"
          @mousemove="handleMouseMove"
          @mouseup="handleMouseUp"
          @contextmenu="handleContextMenu"
        >
          <!-- <div class="absolute inset-0 bg-gray-50" :style="canvasBackgroundStyle"></div> -->

          <!-- Canvas bounds indicator -->
          <!-- <div
            v-if="showCanvasBounds"
            class="absolute border-2 border-blue-300 bg-white shadow-lg pointer-events-none canvas-bounds"
            :style="canvasBoundsStyle"
          ></div> -->

          <konva-stage
            v-if="isReady"
            ref="stage"
            :config="stageConfig"
            @click="handleStageClick"
            @wheel="handleWheel"
            @mousedown="handleStageMouseDown"
            @mousemove="handleStageMouseMove"
            @mouseup="handleStageMouseUp"
            @dragstart="handleStageDragStart"
            @dragend="handleStageDragEnd"
            @transform="handleStageTransform"
          >
            <konva-layer ref="mainLayer">
              <component
                v-for="(item, index) in nodeList"
                :is="getElementComponent(item.component)"
                :key="item.id"
                :config="item"
                :index="index"
                @click="handleNodeClick"
                @dragstart="handleNodeDragstart"
                @dragend="handleNodeDragend"
              ></component>
            </konva-layer>

            <konva-layer ref="uiLayer">
              <Transformer
                :selectedNodeIds="selectedNodeIds"
                :getStage="getStage"
                :getMainLayer="getMainLayer"
              />
            </konva-layer>
          </konva-stage>

          <div
            v-if="showCanvasInfo"
            class="absolute bottom-4 left-4 bg-black bg-opacity-70 text-white text-xs px-2 py-1 rounded pointer-events-none canvas-info-overlay"
          >
            {{ canvasInfoText }}
          </div>

          <!-- 缩放提示 -->
          <div
            class="absolute bottom-4 right-4 bg-black bg-opacity-50 text-white text-xs px-2 py-1 rounded pointer-events-none zoom-hint"
          >
            按住 Ctrl/Cmd + 滚轮缩放
          </div>

          <!-- Loading indicator -->
          <div v-if="!isReady" class="canvas-loading">
            <ar-spin />
          </div>
        </div>
      </ar-layout-content>
      <ar-layout-sider v-if="canvasSettingVisible" width="280">
        <CanvasSettings
          :get-stage="getStage"
          @center-canvas="canvasControls.centerCanvas"
          @zoom-to-fit="canvasControls.zoomToFit"
          @zoom-to-actual-size="canvasControls.zoomToActualSize"
          @reset-canvas="canvasControls.resetCanvas"
        />
      </ar-layout-sider>
      <ar-layout-sider v-else>
        <div class="h-full flex flex-col">
          <div class="flex-1">
            <PropertyPanel></PropertyPanel>
          </div>
        </div>
      </ar-layout-sider>
    </ar-layout>
  </ar-layout>
</template>

<script setup>
import { ref, onMounted, computed, nextTick, useTemplateRef, onUnmounted, watch } from 'vue'
import HeaderLeft from './components/header-panel/HeaderLeft.vue'
import ComponentPanel from './component-panel/ComponentPanel.vue'
import PropertyPanel from './property-panel/PropertyPanel.vue'
import CanvasSettings from './components/CanvasSettings.vue'
import CanvasToolbar from './components/CanvasToolbar.vue'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import { useEditorShortcuts } from './composables/useEditorShortcuts'
import { useCanvas } from './composables/useCanvas.js'
import Transformer from './components/Transformer.vue'
import ToolBar from './components/header-panel/ToolBar.vue'

// 使用带历史记录的节点管理 store
const nodeStore = useEditorNodesStore()
const { nodeList, addNodeWithHistory, updateNodeWithHistory } = nodeStore

// 使用编辑器设置 store
const settingsStore = useEditorSettingsStore()
const { sidebarSettings, scale } = settingsStore

// 使用快捷键处理
useEditorShortcuts()

const isReady = ref(false)
const isDragOver = ref(false)
const canvasContainer = ref(null)

// 使用 store 中的画布设置状态
const canvasSettingVisible = computed({
  get: () => sidebarSettings.canvasSettingVisible,
  set: (value) => settingsStore.toggleCanvasSettings(),
})

// Template refs
const stageRef = useTemplateRef('stage')
const mainLayerRef = useTemplateRef('mainLayer')
const backgroundLayerRef = useTemplateRef('backgroundLayer')
const uiLayerRef = useTemplateRef('uiLayer')

const getStage = () => {
  return stageRef.value?.getNode()
}
const getMainLayer = () => {
  return mainLayerRef.value?.getNode()
}
const getBackgroundLayer = () => {
  return backgroundLayerRef.value?.getNode()
}
const getUILayer = () => {
  return uiLayerRef.value?.getNode()
}

// 使用画布 composable（合并了控制和交互功能）
const canvas = useCanvas(getStage, getMainLayer)
const {
  canvasState,
  showCanvasBounds,
  canvasBoundsStyle,
  canvasBackgroundStyle,
  canvasInfoText,
  centerCanvas,
  updateContainerSize,
  stageToCanvas,
  snapToGrid,
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  MIN_SCALE,
  MAX_SCALE,
  // 交互事件
  handleMouseDown,
  handleMouseMove,
  handleMouseUp,
  handleContextMenu,
  handleWheel,
  handleDragOver,
  handleDragEnter,
  handleDragLeave,
  handleDrop: handleCanvasDrop,
} = canvas

// 为了向后兼容，保持 canvasControls 引用
const canvasControls = canvas

// 当前工具和选择状态
const currentTool = ref('select')
const isSelectMode = computed(() => currentTool.value === 'select')
const selectedNodeIds = ref([])

// 动态计算 stage 配置
const stageConfig = computed(() => {
  // 确保容器尺寸和缩放值都是有效数字
  const containerWidth = Math.max(100, canvasState.containerWidth || 1200)
  const containerHeight = Math.max(100, canvasState.containerHeight || 800)
  const scaleValue = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale || 1))

  return {
    width: containerWidth,
    height: containerHeight,
    draggable: true, // 允许拖拽以支持平移
    scaleX: scaleValue,
    scaleY: scaleValue,
  }
})

// 背景矩形配置
const backgroundRectConfig = computed(() => ({
  x: 0,
  y: 0,
  width: CANVAS_WIDTH || 1920,
  height: CANVAS_HEIGHT || 1080,
  fill: '#ffffff',
  stroke: '#e5e7eb',
  strokeWidth: 1,
}))

// 画布信息显示控制
const showCanvasInfo = computed(() => canvasState.showCanvasInfo)

// 节点点击处理
const handleNodeClick = (event) => {
  event.cancelBubble = true // 阻止事件冒泡

  const nodeId = event.target.id()
  console.log('handleNodeClick', event.target.id())

  if (!nodeId) return

  if (nodeId) {
    selectedNodeIds.value = [nodeId]
  }
}

// 舞台点击处理
const handleStageClick = (event) => {
  console.log(event.target)
  selectedNodeIds.value = []
}

// 组件类型获取
const getElementComponent = (type) => {
  // 根据类型返回对应的组件, 暂时还不需要改变
  return type
}

// 拖拽处理
const handleDragEnterLocal = (event) => {
  handleDragEnter(event)
  isDragOver.value = true
}

const handleDragLeaveLocal = (event) => {
  handleDragLeave(event)
  // 只有当鼠标真正离开容器时才取消高亮
  if (!event.currentTarget.contains(event.relatedTarget)) {
    isDragOver.value = false
  }
}

const handleDrop = (event) => {
  isDragOver.value = false

  handleCanvasDrop(event, (elementData, position) => {
    // 使用带历史记录的添加节点方法
    addNodeWithHistory(elementData, position)
  })
}

// 节点拖拽处理
const handleNodeDragstart = (e) => {
  // 节点开始拖拽
}

const handleNodeDragend = (e) => {
  // 使用带历史记录的更新节点方法
  const nodeId = e.target.id()
  if (nodeId) {
    let newX = e.target.x()
    let newY = e.target.y()

    // 网格对齐
    if (canvasState.snapToGrid) {
      const snapped = snapToGrid(newX, newY)
      newX = snapped.x
      newY = snapped.y

      // 更新节点位置到对齐后的位置
      e.target.x(newX)
      e.target.y(newY)
    }

    updateNodeWithHistory(nodeId, {
      x: newX,
      y: newY,
    })
  }
}

// Stage 事件处理 - 简化版本，主要交互已经在 composable 中处理
const handleStageMouseDown = (event) => {
  // 处理 stage 上的特殊鼠标按下事件
}

const handleStageMouseMove = (event) => {
  // 处理 stage 上的特殊鼠标移动事件
}

const handleStageMouseUp = (event) => {
  // 处理 stage 上的特殊鼠标释放事件
}

const handleStageDragStart = (event) => {
  // Stage 开始拖拽时
}

const handleStageDragEnd = (event) => {
  // Stage 拖拽结束时
}

const handleStageTransform = (event) => {
  // 当 stage 变换（包括缩放）时，同步状态到 store
  const stage = getStage()
  if (stage) {
    const currentScale = stage.scaleX()
    // 确保缩放值是有效数字
    if (isFinite(currentScale) && currentScale > 0 && Math.abs(currentScale - scale) > 0.001) {
      settingsStore.setScale(currentScale)
    }
  }
}

const handleToggleFullscreen = (isFullscreen) => {
  if (isFullscreen) {
    document.documentElement.requestFullscreen?.()
  } else {
    document.exitFullscreen?.()
  }
}

// 容器尺寸监听
const handleContainerResize = () => {
  if (canvasContainer.value) {
    const rect = canvasContainer.value.getBoundingClientRect()
    settingsStore.updateContainerSize(rect.width, rect.height)
  }
}

// 窗口调整大小事件
const handleResize = () => {
  handleContainerResize()
}

// 组件方法暴露
defineExpose({
  getStage,
  getMainLayer,
  getBackgroundLayer,
  getUILayer,
  canvasControls,
  canvas,
})

// 监听store中scale的变化，更新stage缩放
watch(
  () => settingsStore.scale,
  (newScale) => {
    console.log('watch', newScale)
    const stage = getStage()
    if (!stage) return

    // 检查当前stage的缩放值是否与store中的值不同
    const currentScale = stage.scaleX()
    if (Math.abs(currentScale - newScale) > 0.001) {
      // 以画布中心为基准进行缩放
      const containerWidth = canvasState.containerWidth || 1200
      const containerHeight = canvasState.containerHeight || 800
      const centerPoint = {
        x: containerWidth / 2,
        y: containerHeight / 2,
      }

      const oldScale = currentScale

      // 计算以中心点为基准的新位置
      const mousePointTo = {
        x: (centerPoint.x - stage.x()) / oldScale,
        y: (centerPoint.y - stage.y()) / oldScale,
      }

      // 设置新的缩放
      stage.scale({ x: newScale, y: newScale })

      // 计算新的位置
      const newPos = {
        x: centerPoint.x - mousePointTo.x * newScale,
        y: centerPoint.y - mousePointTo.y * newScale,
      }

      // 验证新位置并应用
      if (isFinite(newPos.x) && isFinite(newPos.y)) {
        stage.position(newPos)
      }
    }
  },
  { immediate: false },
)

onMounted(() => {
  isReady.value = true
  handleContainerResize()

  // 添加事件监听
  window.addEventListener('resize', handleResize)

  nextTick(() => {
    centerCanvas()
  })
})

onUnmounted(() => {
  // 清理事件监听
  window.removeEventListener('resize', handleResize)
})
</script>

<style scoped>
.drag-over {
  border: 2px dashed #3b82f6;
  background-color: rgba(59, 130, 246, 0.05);
}

/* 画布容器样式 */
.canvas-container {
  cursor: grab;
  user-select: none;
}

.canvas-container.panning {
  cursor: grabbing;
}

.canvas-container.drawing {
  cursor: crosshair;
}

/* 网格背景 */
.grid-background {
  background-image:
    linear-gradient(to right, #e5e7eb 1px, transparent 1px),
    linear-gradient(to bottom, #e5e7eb 1px, transparent 1px);
  background-size: 20px 20px;
}

/* 画布边界指示器 */
/* .canvas-bounds {
  box-shadow: 0 0 0 1px rgba(59, 130, 246, 0.3);
  border-radius: 4px;
} */

/* 缩放级别指示器 */
.zoom-indicator {
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.2);
}

/* 工具栏样式 */
.toolbar-floating {
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.1);
}

/* 响应式调整 */
@media (max-width: 768px) {
  .canvas-container {
    touch-action: manipulation;
  }
}

/* 选择框样式 */
.selection-box {
  border: 1px dashed #3b82f6;
  background-color: rgba(59, 130, 246, 0.1);
  pointer-events: none;
}

/* 画布信息覆盖层 */
.canvas-info-overlay {
  font-family:
    'SF Mono', Monaco, 'Cascadia Code', 'Roboto Mono', Consolas, 'Courier New', monospace;
  backdrop-filter: blur(4px);
}

/* 缩放提示 */
.zoom-hint {
  font-family:
    'SF Mono', Monaco, 'Cascadia Code', 'Roboto Mono', Consolas, 'Courier New', monospace;
  backdrop-filter: blur(4px);
  opacity: 0.7;
  transition: opacity 0.3s ease;
}

.zoom-hint:hover {
  opacity: 1;
}

/* 自定义滚动条 */
.canvas-container::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

.canvas-container::-webkit-scrollbar-track {
  background: #f1f1f1;
}

.canvas-container::-webkit-scrollbar-thumb {
  background: #c1c1c1;
  border-radius: 4px;
}

.canvas-container::-webkit-scrollbar-thumb:hover {
  background: #a8a8a8;
}

/* 辅助线样式 */
.guide-line {
  position: absolute;
  background-color: #3b82f6;
  pointer-events: none;
  z-index: 1000;
}

.guide-line.horizontal {
  height: 1px;
  width: 100%;
}

.guide-line.vertical {
  width: 1px;
  height: 100%;
}

/* 画布性能优化 */
.konva-content {
  image-rendering: -webkit-optimize-contrast;
  image-rendering: crisp-edges;
}

/* 禁用文本选择 */
.canvas-container * {
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  user-select: none;
}

/* 焦点状态 */
.canvas-container:focus {
  outline: none;
}

/* 加载状态 */
.canvas-loading {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 100;
}
</style>
