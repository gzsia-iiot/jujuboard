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
          :class="{
            'drag-over': isDragOver,
            'node-dragging': isNodeDragging,
            panning: interactionState.isPanning,
            spacepan: interactionState.isSpacePressed,
          }"
          @drop="handleDrop"
          @dragover="handleDragOver"
          @dragenter="handleDragEnterLocal"
          @dragleave="handleDragLeaveLocal"
          @mousedown="handleMouseDown"
          @mousemove="handleMouseMove"
          @mouseup="handleMouseUp"
          @touchstart="handleTouchStart"
          @touchmove="handleTouchMove"
          @touchend="handleTouchEnd"
          @touchcancel="handleTouchEnd"
          @contextmenu="handleContextMenu"
        >
          <div class="absolute inset-0" :style="canvasBackgroundStyle"></div>

          <div
            v-if="selectionBox.active"
            class="absolute selection-box"
            :style="selectionBoxStyle"
          ></div>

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
                :config="getNodeRenderConfig(item)"
                :index="index"
                @click="handleNodeClick"
                @dragstart="handleNodeDragstart"
                @dragend="handleNodeDragend"
              ></component>
            </konva-layer>

            <konva-layer ref="uiLayer">
              <Transformer
                :selectedNodeIds="selectedIds"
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
        <CanvasSettings />
      </ar-layout-sider>
      <ar-layout-sider v-else width="280">
        <div class="h-full flex flex-col">
          <div class="flex-1 overflow-hidden">
            <PropertyPanel></PropertyPanel>
          </div>
        </div>
      </ar-layout-sider>
    </ar-layout>
  </ar-layout>
</template>

<script setup>
import { ref, onMounted, computed, nextTick, useTemplateRef, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import HeaderLeft from './components/header-panel/HeaderLeft.vue'
import ComponentPanel from './component-panel/ComponentPanel.vue'
import PropertyPanel from './properties/PropertyPanel.vue'
import CanvasSettings from './components/CanvasSettings.vue'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import { useEditorSelectionStore } from '@/store/modules/useEditorSelection'
import { useEditorShortcuts } from './composables/useEditorShortcuts'
import { useCanvas } from './composables/useCanvas.js'
import Transformer from './components/Transformer.vue'
import ToolBar from './components/header-panel/ToolBar.vue'

// 使用带历史记录的节点管理 store
const nodeStore = useEditorNodesStore()
const { nodeList, addNodeWithHistory, updateNodeWithHistory } = nodeStore

// 使用选区 store
const selectionStore = useEditorSelectionStore()
const { selectedIds } = storeToRefs(selectionStore)

// 使用编辑器设置 store
const settingsStore = useEditorSettingsStore()
const { sidebarSettings } = storeToRefs(settingsStore)

const isReady = ref(false)
const isDragOver = ref(false)
const isNodeDragging = ref(false)
const canvasContainer = ref(null)
const selectionBox = ref({
  active: false,
  additive: false,
  moved: false,
  originClient: { x: 0, y: 0 },
  currentClient: { x: 0, y: 0 },
})
const suppressStageClick = ref(false)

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
  interactionState,
  showCanvasBounds,
  canvasBoundsStyle,
  canvasBackgroundStyle,
  canvasInfoText,
  centerCanvas,
  updateContainerSize,
  clampToCanvas,
  snapToGrid,
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  MIN_SCALE,
  MAX_SCALE,
  // 交互事件
  handleMouseDown,
  handleMouseMove,
  handleMouseUp,
  handleTouchStart,
  handleTouchMove,
  handleTouchEnd,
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

// 动态计算 stage 配置
const stageConfig = computed(() => {
  // 确保容器尺寸和缩放值都是有效数字
  const containerWidth = Math.max(100, canvasState.containerWidth || 1200)
  const containerHeight = Math.max(100, canvasState.containerHeight || 800)

  return {
    width: containerWidth,
    height: containerHeight,
    draggable: false,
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
const selectionBoxStyle = computed(() => {
  const left = Math.min(selectionBox.value.originClient.x, selectionBox.value.currentClient.x)
  const top = Math.min(selectionBox.value.originClient.y, selectionBox.value.currentClient.y)
  const width = Math.abs(selectionBox.value.currentClient.x - selectionBox.value.originClient.x)
  const height = Math.abs(selectionBox.value.currentClient.y - selectionBox.value.originClient.y)

  return {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
  }
})

// 节点点击处理
const handleNodeClick = (event) => {
  event.cancelBubble = true // 阻止事件冒泡

  const nodeId = event.target.id()

  if (!nodeId) return

  if (event.evt?.shiftKey || event.evt?.metaKey || event.evt?.ctrlKey) {
    selectionStore.toggle(nodeId)
  } else {
    selectionStore.select(nodeId)
  }
}

// 舞台点击处理
const handleStageClick = (event) => {
  if (suppressStageClick.value) {
    suppressStageClick.value = false
    return
  }

  if (
    event.target === getStage() ||
    event.target === getMainLayer() ||
    event.target === getUILayer()
  ) {
    selectionStore.clear()
  }
}

const isMarqueeAvailable = (event) => {
  return (
    isSelectMode.value &&
    !interactionState.isPanning &&
    !interactionState.isSpacePressed &&
    event.evt?.button === 0 &&
    (event.target === getStage() ||
      event.target === getMainLayer() ||
      event.target === getUILayer())
  )
}

const toContainerPoint = (clientX, clientY) => {
  const rect = canvasContainer.value?.getBoundingClientRect()
  if (!rect) {
    return { x: clientX, y: clientY }
  }

  return {
    x: clientX - rect.left,
    y: clientY - rect.top,
  }
}

const getSelectionViewportRect = () => {
  const left = Math.min(selectionBox.value.originClient.x, selectionBox.value.currentClient.x)
  const top = Math.min(selectionBox.value.originClient.y, selectionBox.value.currentClient.y)
  const right = Math.max(selectionBox.value.originClient.x, selectionBox.value.currentClient.x)
  const bottom = Math.max(selectionBox.value.originClient.y, selectionBox.value.currentClient.y)

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  }
}

const containsRect = (containerRect, targetRect) => {
  return (
    targetRect.x >= containerRect.x &&
    targetRect.y >= containerRect.y &&
    targetRect.x + targetRect.width <= containerRect.x + containerRect.width &&
    targetRect.y + targetRect.height <= containerRect.y + containerRect.height
  )
}

const stopMarqueeSelection = () => {
  document.removeEventListener('mousemove', handleDocumentMouseMove)
  document.removeEventListener('mouseup', handleDocumentMouseUp)

  selectionBox.value.active = false
  selectionBox.value.moved = false
}

const applyMarqueeSelection = () => {
  const mainLayer = getMainLayer()
  if (!mainLayer) return

  const selectionRect = getSelectionViewportRect()
  const hitIds = nodeList
    .filter((item) => {
      const node = mainLayer.findOne(`#${item.id}`)
      if (!node) return false

      return containsRect(selectionRect, node.getClientRect())
    })
    .map((item) => item.id)

  if (selectionBox.value.additive) {
    selectionStore.setSelectedIds([...selectedIds.value, ...hitIds])
    return
  }

  selectionStore.setSelectedIds(hitIds)
}

const handleDocumentMouseMove = (event) => {
  if (!selectionBox.value.active) return

  selectionBox.value.currentClient = toContainerPoint(event.clientX, event.clientY)

  if (!selectionBox.value.moved) {
    const distance = Math.hypot(
      selectionBox.value.currentClient.x - selectionBox.value.originClient.x,
      selectionBox.value.currentClient.y - selectionBox.value.originClient.y,
    )

    if (distance >= 4) {
      selectionBox.value.moved = true
      suppressStageClick.value = true
    }
  }
}

const handleDocumentMouseUp = () => {
  if (!selectionBox.value.active) return

  if (selectionBox.value.moved) {
    applyMarqueeSelection()
  }

  stopMarqueeSelection()
}

const startMarqueeSelection = (event) => {
  const originClient = toContainerPoint(event.evt.clientX, event.evt.clientY)

  selectionBox.value = {
    active: true,
    additive: Boolean(event.evt.shiftKey || event.evt.metaKey || event.evt.ctrlKey),
    moved: false,
    originClient,
    currentClient: originClient,
  }

  document.addEventListener('mousemove', handleDocumentMouseMove)
  document.addEventListener('mouseup', handleDocumentMouseUp)
}

const getSelectedNodes = () => {
  const mainLayer = getMainLayer()
  if (!mainLayer) return []

  return selectedIds.value.map((id) => mainLayer.findOne(`#${id}`)).filter(Boolean)
}

const getSelectionBounds = () => {
  const nodes = getSelectedNodes()
  if (nodes.length === 0) return null

  return nodes.reduce((bounds, node) => {
    const rect = node.getClientRect()
    if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) {
      return bounds
    }

    if (!bounds) {
      return {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      }
    }

    const minX = Math.min(bounds.x, rect.x)
    const minY = Math.min(bounds.y, rect.y)
    const maxX = Math.max(bounds.x + bounds.width, rect.x + rect.width)
    const maxY = Math.max(bounds.y + bounds.height, rect.y + rect.height)

    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    }
  }, null)
}

const zoomToSelection = () => {
  const bounds = getSelectionBounds()
  if (!bounds) return false

  return canvasControls.zoomToRect(bounds, { padding: 120, maxScale: 2.5 })
}

const panToSelection = () => {
  const bounds = getSelectionBounds()
  if (!bounds) return false

  return canvasControls.panToRect(bounds)
}

// 使用快捷键处理
useEditorShortcuts({
  zoomToSelection,
  panToSelection,
  zoomToFit: canvasControls.zoomToFit,
})

// 组件类型获取
const getElementComponent = (type) => {
  // 根据类型返回对应的组件, 暂时还不需要改变
  return type
}

const isNodeDraggable = computed(() => {
  return isSelectMode.value && !interactionState.isPanning && !interactionState.isSpacePressed
})

const getNodeRenderConfig = (node) => {
  return {
    ...node,
    draggable: isNodeDraggable.value,
  }
}

const getNodeCanvasSize = (node) => {
  const attrs = node.getAttrs?.() ?? {}

  if (Number.isFinite(attrs.width) && Number.isFinite(attrs.height)) {
    return { width: attrs.width, height: attrs.height }
  }

  if (Number.isFinite(attrs.radius)) {
    const diameter = attrs.radius * 2
    return { width: diameter, height: diameter }
  }

  if (Number.isFinite(attrs.outerRadius)) {
    const diameter = attrs.outerRadius * 2
    return { width: diameter, height: diameter }
  }

  return { width: 0, height: 0 }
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
  const nodeId = e.target.id()
  if (!nodeId) return

  stopMarqueeSelection()
  isNodeDragging.value = true

  if (!selectionStore.isSelected(nodeId)) {
    selectionStore.select(nodeId)
  }
}

const handleNodeDragend = (e) => {
  isNodeDragging.value = false

  // 使用带历史记录的更新节点方法
  const nodeId = e.target.id()
  if (nodeId) {
    let newX = e.target.x()
    let newY = e.target.y()
    const { width, height } = getNodeCanvasSize(e.target)

    const clamped = clampToCanvas(newX, newY, width, height)
    newX = clamped.x
    newY = clamped.y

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
  if (!isMarqueeAvailable(event)) return

  startMarqueeSelection(event)
}

const handleStageMouseMove = (event) => {
  // 处理 stage 上的特殊鼠标移动事件
}

const handleStageMouseUp = (event) => {
  if (selectionBox.value.active) {
    handleDocumentMouseUp()
  }
}

const handleStageDragStart = (event) => {
  // Stage 开始拖拽时
}

const handleStageDragEnd = (event) => {
  // Stage 拖拽结束时
}

const handleStageTransform = (event) => {
  // 视口变换统一由 canvas composable 管理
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

    const stage = getStage()
    if (stage) {
      canvasControls.panToPosition(stage.x(), stage.y())
    }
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

let resizeObserver = null

onMounted(() => {
  isReady.value = true
  handleContainerResize()

  // 添加事件监听
  window.addEventListener('resize', handleResize)

  if (typeof ResizeObserver !== 'undefined' && canvasContainer.value) {
    resizeObserver = new ResizeObserver(() => {
      handleContainerResize()
    })
    resizeObserver.observe(canvasContainer.value)
  }

  nextTick(() => {
    centerCanvas()
  })
})

onUnmounted(() => {
  // 清理事件监听
  window.removeEventListener('resize', handleResize)
  resizeObserver?.disconnect()
  stopMarqueeSelection()
  isNodeDragging.value = false
})
</script>

<style scoped>
.drag-over {
  border: 2px dashed #3b82f6;
  background-color: rgba(59, 130, 246, 0.05);
}

/* 画布容器样式 */
.canvas-container {
  cursor: default;
  touch-action: none;
  user-select: none;
}

.canvas-container.spacepan {
  cursor: grab;
}

.canvas-container.panning {
  cursor: grabbing;
}

.canvas-container.node-dragging {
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
    touch-action: none;
  }
}

/* 选择框样式 */
.selection-box {
  border: 1px dashed #3b82f6;
  background-color: rgba(59, 130, 246, 0.1);
  pointer-events: none;
  z-index: 20;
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
