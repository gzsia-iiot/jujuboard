<template>
  <ar-layout class="w-screen h-screen">
    <ar-layout-header class="h-10">
      <div class="w-full h-full flex justify-between items-center px-2 bg-white shadow-blue-300">
        <HeaderLeft></HeaderLeft>
        <ToolBar
          v-model:canvasSettingVisible="canvasSettingVisible"
          :getStage="getStage"
          :getMainLayer="getMainLayer"
          :canvasControls="canvasControls"
          :editorActions="editorActions"
          :editorState="editorActionState"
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
          :style="feedbackStyleVars"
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
          @mousemove="handleCanvasMouseMove"
          @mouseup="handleCanvasMouseUp"
          @touchstart="handleTouchStart"
          @touchmove="handleTouchMove"
          @touchend="handleTouchEnd"
          @touchcancel="handleTouchEnd"
          @mouseleave="handleCanvasMouseLeave"
        >
          <RulerOverlay
            :visible="canvasState.showRulers"
            :ruler-size="RULER_SIZE"
            :container-width="editorViewportState.width"
            :container-height="editorViewportState.height"
            :viewport-state="viewportState"
            :pointer-guide="pointerGuide"
            :snap-guides="dragSnapGuides"
            :feedback-visibility="visualFeedbackVisibility"
            :is-guide-highlighted="isGuideHighlighted"
          />

          <div ref="stageViewport" class="absolute stage-viewport" :style="stageViewportStyle">
            <div class="canvas-background" :style="[canvasAreaStyle, canvasBackgroundStyle]"></div>
            <div
              v-if="canvasState.showGrid"
              class="canvas-grid"
              :style="[canvasAreaStyle, canvasGridStyle]"
            ></div>

            <div
              v-if="hasVisibleRulers && visualFeedbackVisibility.showPointerVertical"
              class="pointer-guide pointer-guide-vertical"
              :class="{ active: isGuideHighlighted }"
              :style="{ left: `${pointerGuide.viewportX}px` }"
            ></div>

            <div
              v-if="hasVisibleRulers && visualFeedbackVisibility.showPointerHorizontal"
              class="pointer-guide pointer-guide-horizontal"
              :class="{ active: isGuideHighlighted }"
              :style="{ top: `${pointerGuide.viewportY}px` }"
            ></div>

            <div
              v-if="visualFeedbackVisibility.showSelectionBox"
              class="absolute selection-box"
              :style="selectionBoxStyle"
            ></div>

            <div
              v-for="guide in visibleDragSnapGuides"
              :key="guide.key"
              class="guide-line"
              :class="guide.axis === 'x' ? 'vertical' : 'horizontal'"
              :style="
                guide.axis === 'x'
                  ? { left: `${guide.viewportPosition}px` }
                  : { top: `${guide.viewportPosition}px` }
              "
            >
              <span
                class="guide-line-label"
                :class="guide.axis === 'x' ? 'vertical' : 'horizontal'"
              >
                {{ guide.label }}
              </span>
            </div>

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
              @wheel="handleStageWheel"
              @mousedown="handleStageMouseDown"
              @mousemove="handleStageMouseMove"
              @mouseup="handleStageMouseUp"
              @dragstart="handleStageDragStart"
              @dragend="handleStageDragEnd"
              @transform="handleStageTransform"
              @contextmenu="handleStageContextMenu"
            >
              <konva-layer ref="mainLayer">
                <component
                  v-for="(item, index) in nodeList"
                  :is="getElementComponent(item.component)"
                  :key="item.id"
                  :config="getNodeRenderConfig(item)"
                  :index="index"
                  @click="handleNodeClick"
                  @dblclick="handleNodeDblClick"
                  @dragstart="handleNodeDragstart"
                  @dragmove="handleNodeDragmove"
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
          </div>

          <div
            v-if="showCanvasInfo"
            class="absolute bottom-4 left-4 bg-black bg-opacity-70 text-white text-xs px-2 py-1 rounded pointer-events-none canvas-info-overlay"
          >
            {{ canvasInfoText }}
          </div>

          <!-- Loading indicator -->
          <div v-if="!isReady" class="canvas-loading">
            <ar-spin />
          </div>

          <ContextMenu
            v-model:visible="contextMenu.visible"
            :x="contextMenu.x"
            :y="contextMenu.y"
            :selection-count="selectedIds.length"
            :editor-state="editorActionState"
            @action="handleContextMenuAction"
          />
        </div>
      </ar-layout-content>
      <ar-layout-sider :width="350">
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
import { ref, watch, onMounted, computed, nextTick, useTemplateRef, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import HeaderLeft from './components/header-panel/HeaderLeft.vue'
import ComponentPanel from './component-panel/ComponentPanel.vue'
import PropertyPanel from './properties/PropertyPanel.vue'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import { useEditorSelectionStore } from '@/store/modules/useEditorSelection'
import { useRealtimeDataStore } from '@/store/modules/useRealtimeData'
import { useEditorShortcuts } from './composables/useEditorShortcuts'
import { useCanvas } from './composables/useCanvas.js'
import {
  createBoundsSnapStops,
  findNearestSnapGuide,
  getSnapThresholdForScale,
} from './composables/snapGuides.js'
import {
  createFeedbackStyleVars,
  resolveFeedbackMode,
  resolveFeedbackVisibility,
} from './composables/feedbackVisuals.js'
import Transformer from './components/Transformer.vue'
import ToolBar from './components/header-panel/ToolBar.vue'
import RulerOverlay from './components/RulerOverlay.vue'
import ContextMenu from './components/ContextMenu.vue'
import { getUUID } from '@/utils'
import { createBoardDocument, saveBoardDocumentToRegistry } from '@/utils/boardDocuments'
import { createNodeRenderConfig, createRuntimeContext } from '@/utils/runtimeContext'
import { cloneNodeSnapshot } from './utils/cloneNodeSnapshot'

/**
 * 编辑器主装配模块。
 * 负责把画布、选区、右键菜单、属性面板和工具栏接成完整编辑态。
 * 不负责封装底层画布控制、节点命令细节或持久化协议实现本身。
 */

const nodeStore = useEditorNodesStore()
const router = useRouter()
const realtimeDataStore = useRealtimeDataStore()
const {
  addNodeWithHistory,
  updateNodeWithHistory,
  removeNodesWithHistory,
  changeNodeLayerWithHistory,
  findNode,
  isNodeLocked,
} = nodeStore
const { nodeList, unlockedNodeIds } = storeToRefs(nodeStore)

// 使用选区 store
const selectionStore = useEditorSelectionStore()
const { selectedIds } = storeToRefs(selectionStore)

// 使用编辑器设置 store
const settingsStore = useEditorSettingsStore()
const {
  sidebarSettings,
  documentMeta,
  viewportState: editorViewportState,
} = storeToRefs(settingsStore)

const isReady = ref(false)
const isDragOver = ref(false)
const isNodeDragging = ref(false)
const clipboardState = ref({
  nodes: [],
  pasteCount: 0,
})
const selectionMode = ref('expanded')
const canvasContainer = ref(null)
const stageViewport = ref(null)
const RULER_SIZE = 24
const selectionBox = ref({
  active: false,
  additive: false,
  moved: false,
  originClient: { x: 0, y: 0 },
  currentClient: { x: 0, y: 0 },
})
const suppressStageClick = ref(false)
const createEmptyPointerGuide = () => ({
  visible: false,
  showVertical: true,
  showHorizontal: true,
  viewportX: 0,
  viewportY: 0,
  canvasX: 0,
  canvasY: 0,
  xLabel: '',
  yLabel: '',
  mode: 'pointer',
})
const pointerGuide = ref(createEmptyPointerGuide())
const dragSnapGuides = ref([])
const multiDragState = ref({
  active: false,
  leadNodeId: null,
  leadStart: { x: 0, y: 0 },
  initialPositions: {},
  initialBounds: null,
})
const viewportState = ref({
  x: 0,
  y: 0,
  scale: 1,
})
const contextMenu = ref({
  visible: false,
  x: 0,
  y: 0,
  targetNodeId: '',
})

// 使用 store 中的画布设置状态
const canvasSettingVisible = computed({
  get: () => sidebarSettings.canvasSettingVisible,
  set: (value) => settingsStore.toggleCanvasSettings(),
})

const currentRuntimeContext = computed(() =>
  createRuntimeContext({
    mode: 'editor',
    screenId: documentMeta.value.screenId,
    visitedScreenIds: [documentMeta.value.screenId],
  }),
)
const hasSelection = computed(() => selectedIds.value.length > 0)
const hasSingleSelection = computed(() => selectedIds.value.length === 1)
const hasClipboard = computed(() => clipboardState.value.nodes.length > 0)

const cloneNodeData = (node) => cloneNodeSnapshot(node)

const getNodeRecordById = (id) => nodeList.value.find((node) => node.id === id) ?? null

const getExpandedNodeIds = (ids = []) => {
  const normalizedIds = [...new Set(ids.filter(Boolean))]
  if (!normalizedIds.length) return []

  const groupIds = normalizedIds
    .map((id) => getNodeRecordById(id)?.groupId)
    .filter((groupId) => typeof groupId === 'string' && groupId)

  if (!groupIds.length) {
    return normalizedIds
  }

  return nodeList.value
    .filter((node) => normalizedIds.includes(node.id) || groupIds.includes(node.groupId))
    .map((node) => node.id)
}

const isDirectSelectionMode = () => selectionMode.value === 'direct'

const normalizeSelectableIds = (ids = [], options = {}) => {
  const normalizedIds = [...new Set(ids.filter(Boolean))]

  if (options.allowLocked) {
    return normalizedIds
  }

  return normalizedIds.filter((id) => !isNodeLocked(id))
}

const resolveSelectionIds = (ids = [], options = {}) => {
  const normalizedIds = normalizeSelectableIds(ids, options)
  if (!normalizedIds.length) return []

  if (options.direct ?? isDirectSelectionMode()) {
    return normalizedIds
  }

  return normalizeSelectableIds(getExpandedNodeIds(normalizedIds), options)
}

const sortNodeIdsByLayer = (ids = [], order = 'asc') => {
  const indexMap = new Map(nodeList.value.map((node, index) => [node.id, index]))

  return [...new Set(ids.filter((id) => indexMap.has(id)))].sort((left, right) => {
    const delta = indexMap.get(left) - indexMap.get(right)
    return order === 'desc' ? -delta : delta
  })
}

const setSelectedNodeIds = (ids = [], options = {}) => {
  const direct = Boolean(options.direct)
  const nextSelectedIds = resolveSelectionIds(ids, {
    direct,
    allowLocked: options.allowLocked,
  })

  selectionMode.value = direct ? 'direct' : 'expanded'
  selectionStore.setSelectedIds(nextSelectedIds)
}

const getSelectionNodeIds = () => sortNodeIdsByLayer(resolveSelectionIds(selectedIds.value))

const getSelectedNodeRecords = () => {
  return getSelectionNodeIds()
    .map((id) => findNode(id))
    .filter(Boolean)
}

const selectionPresentation = computed(() => {
  const selectedNodes = getSelectedNodeRecords()
  const selectionCount = selectedNodes.length
  const groupIds = [...new Set(selectedNodes.map((node) => node.groupId).filter(Boolean))]
  const hasGroupedNodes = groupIds.length > 0
  const isDirectGroupSelection = isDirectSelectionMode() && hasGroupedNodes
  const isExpandedGroupSelection =
    !isDirectSelectionMode() &&
    hasGroupedNodes &&
    selectedNodes.every(
      (node) => typeof node.groupId === 'string' && groupIds.includes(node.groupId),
    )

  if (isExpandedGroupSelection) {
    return {
      visible: true,
      kind: 'group',
      badge: groupIds.length === 1 ? '整组已选中' : `已选 ${groupIds.length} 个编组`,
      hint: '双击组内元素可切换到组内选择',
      selectionScope: 'group',
    }
  }

  if (isDirectGroupSelection) {
    return {
      visible: true,
      kind: 'group-items',
      badge: selectionCount === 1 ? '组内元素' : `组内元素 x${selectionCount}`,
      hint: '当前只操作组内元素',
      selectionScope: 'group-items',
    }
  }

  if (selectionCount > 0) {
    return {
      visible: true,
      kind: 'elements',
      badge: selectionCount === 1 ? '单个元素' : `已选 ${selectionCount} 个元素`,
      hint: hasGroupedNodes ? '当前操作范围只限选中元素' : '当前操作范围只限选中元素',
      selectionScope: 'elements',
    }
  }

  return {
    visible: false,
    kind: 'elements',
    badge: '',
    hint: '',
    selectionScope: 'none',
  }
})

const canGroupSelection = computed(() => getSelectedNodeRecords().length > 1)
const canUngroupSelection = computed(() => selectionPresentation.value.selectionScope === 'group')

const buildCurrentBoardDocument = () => {
  return createBoardDocument({
    meta: documentMeta.value,
    nodes: nodeList.value,
    canvasState: settingsStore.canvasState,
    themeSettings: settingsStore.themeSettings,
  })
}

watch(
  [nodeList, documentMeta, () => settingsStore.canvasState, () => settingsStore.themeSettings],
  () => {
    saveBoardDocumentToRegistry(buildCurrentBoardDocument())
  },
  {
    deep: true,
    immediate: true,
  },
)

// Template refs
const stageRef = useTemplateRef('stage')
const mainLayerRef = useTemplateRef('mainLayer')
const uiLayerRef = useTemplateRef('uiLayer')

const getStage = () => {
  return stageRef.value?.getNode()
}
const getMainLayer = () => {
  return mainLayerRef.value?.getNode()
}
const getUILayer = () => {
  return uiLayerRef.value?.getNode()
}

const setStageCursor = (cursor = '') => {
  const stage = getStage()
  const container = stage?.container?.()

  if (container) {
    container.style.cursor = cursor
  }
}

const syncViewportState = () => {
  const stage = getStage()
  if (!stage) return

  const position = stage.position()
  const nextScale = stage.scaleX()

  viewportState.value = {
    x: Number.isFinite(position.x) ? position.x : 0,
    y: Number.isFinite(position.y) ? position.y : 0,
    scale: Number.isFinite(nextScale) && nextScale > 0 ? nextScale : 1,
  }
}

// useCanvas 是当前唯一的画布控制入口，统一处理视口和交互逻辑。
const canvas = useCanvas(getStage)
const {
  canvasState,
  interactionState,
  showCanvasBounds,
  canvasBoundsStyle,
  canvasAreaStyle,
  canvasBackgroundStyle,
  canvasGridStyle,
  canvasInfoText,
  centerCanvas,
  updateContainerSize,
  stageToCanvas,
  canvasToStage,
  clampToCanvas,
  snapToGrid,
  MIN_SCALE,
  MAX_SCALE,
  // 交互事件
  handleMouseDown,
  handleMouseMove,
  handleMouseUp,
  handleTouchStart,
  handleTouchMove,
  handleTouchEnd,
  handleWheel,
  handleDragOver,
  handleDragEnter,
  handleDragLeave,
  handleDrop: handleCanvasDrop,
} = canvas

// 现有工具栏和快捷键仍通过 canvasControls 访问画布能力。
const canvasControls = canvas

// 当前工具和选择状态
const currentTool = ref('select')
const isSelectMode = computed(() => currentTool.value === 'select')
const hasVisibleRulers = computed(() => canvasState.showRulers)
const stageViewportStyle = computed(() => ({
  left: `${hasVisibleRulers.value ? RULER_SIZE : 0}px`,
  top: `${hasVisibleRulers.value ? RULER_SIZE : 0}px`,
  right: '0',
  bottom: '0',
}))

// 动态计算 stage 配置
const stageConfig = computed(() => {
  const containerWidth = Math.max(100, editorViewportState.value.width || 1200)
  const containerHeight = Math.max(100, editorViewportState.value.height || 800)

  return {
    width: containerWidth,
    height: containerHeight,
    draggable: false,
  }
})

// 画布信息显示控制
const showCanvasInfo = computed(() => canvasState.showCanvasInfo)
const isGuideHighlighted = computed(() => selectionBox.value.active || isNodeDragging.value)
const shouldShowSelectionGuide = computed(() => selectionBox.value.active)
const visualFeedbackMode = computed(() =>
  resolveFeedbackMode({
    selectionBoxActive: selectionBox.value.active,
    nodeDragging: isNodeDragging.value,
    snapGuideCount: dragSnapGuides.value.length,
  }),
)
const visualFeedbackVisibility = computed(() =>
  resolveFeedbackVisibility({
    mode: visualFeedbackMode.value,
    pointerGuide: pointerGuide.value,
    snapGuides: dragSnapGuides.value,
  }),
)
const feedbackStyleVars = computed(() => createFeedbackStyleVars(visualFeedbackMode.value))
const visibleDragSnapGuides = computed(() =>
  visualFeedbackVisibility.value.showSnapGuides ? dragSnapGuides.value : [],
)

const clearDragSnapGuides = () => {
  dragSnapGuides.value = []
}

const setPointerGuide = (nextGuide = {}) => {
  pointerGuide.value = {
    ...createEmptyPointerGuide(),
    ...nextGuide,
  }
}

const clearPointerGuide = () => {
  setPointerGuide()
}

const buildSnapLabel = (match) => `${match.source.label}对齐${match.target.label}`

const buildGuideViewportPosition = (axis, canvasValue) => {
  const stagePoint = canvasToStage(axis === 'x' ? canvasValue : 0, axis === 'y' ? canvasValue : 0)
  return axis === 'x' ? stagePoint.x : stagePoint.y
}

const buildCanvasSnapCandidates = () => ({
  x: createBoundsSnapStops(
    {
      x: 0,
      y: 0,
      width: Math.max(1, canvasState.width || 1),
      height: 0,
    },
    'x',
    {
      kind: 'canvas',
      labels: {
        start: '画布左边缘',
        center: '画布水平中心',
        end: '画布右边缘',
      },
    },
  ),
  y: createBoundsSnapStops(
    {
      x: 0,
      y: 0,
      width: 0,
      height: Math.max(1, canvasState.height || 1),
    },
    'y',
    {
      kind: 'canvas',
      labels: {
        start: '画布上边缘',
        center: '画布垂直中心',
        end: '画布下边缘',
      },
    },
  ),
})

const buildElementSnapCandidates = (excludeIds = []) => {
  const mainLayer = getMainLayer()
  if (!mainLayer) {
    return { x: [], y: [] }
  }

  const excludedIdSet = new Set(excludeIds)

  return nodeList.value.reduce(
    (candidates, item) => {
      if (excludedIdSet.has(item.id) || item.properties?.visible === false) {
        return candidates
      }

      const node = mainLayer.findOne(`#${item.id}`)
      const bounds = getNodeCanvasBounds(node)
      if (!bounds) {
        return candidates
      }

      const labelPrefix = item.name || item.component || '元素'
      candidates.x.push(
        ...createBoundsSnapStops(bounds, 'x', {
          kind: 'element',
          sourceId: item.id,
          labels: {
            start: `${labelPrefix} 左边缘`,
            center: `${labelPrefix} 水平中心`,
            end: `${labelPrefix} 右边缘`,
          },
        }),
      )
      candidates.y.push(
        ...createBoundsSnapStops(bounds, 'y', {
          kind: 'element',
          sourceId: item.id,
          labels: {
            start: `${labelPrefix} 上边缘`,
            center: `${labelPrefix} 垂直中心`,
            end: `${labelPrefix} 下边缘`,
          },
        }),
      )

      return candidates
    },
    { x: [], y: [] },
  )
}

const resolveDraggedBounds = (bounds, options = {}) => {
  if (!bounds) {
    return {
      bounds: null,
      matches: { x: null, y: null },
    }
  }

  const threshold = getSnapThresholdForScale(viewportState.value.scale || 1)
  const canvasCandidates = buildCanvasSnapCandidates()
  const elementCandidates = buildElementSnapCandidates(options.excludeIds)
  const xMatch = findNearestSnapGuide({
    bounds,
    axis: 'x',
    threshold,
    candidates: [...canvasCandidates.x, ...elementCandidates.x],
  })
  const yMatch = findNearestSnapGuide({
    bounds,
    axis: 'y',
    threshold,
    candidates: [...canvasCandidates.y, ...elementCandidates.y],
  })

  const nextBounds = {
    ...bounds,
    x: xMatch ? xMatch.snappedStart : bounds.x,
    y: yMatch ? yMatch.snappedStart : bounds.y,
  }
  const clamped = clampToCanvas(nextBounds.x, nextBounds.y, nextBounds.width, nextBounds.height)

  return {
    bounds: {
      ...nextBounds,
      x: clamped.x,
      y: clamped.y,
    },
    matches: {
      x: xMatch,
      y: yMatch,
    },
  }
}

const updatePointerGuide = (clientX, clientY, options = {}) => {
  clearDragSnapGuides()

  if (!hasVisibleRulers.value) {
    clearPointerGuide()
    return
  }

  if (!shouldShowSelectionGuide.value && !options.force) {
    clearPointerGuide()
    return
  }

  const rect = stageViewport.value?.getBoundingClientRect()
  if (!rect) return

  let viewportX = clientX - rect.left
  let viewportY = clientY - rect.top
  const insideViewport =
    viewportX >= 0 && viewportX <= rect.width && viewportY >= 0 && viewportY <= rect.height

  if (!insideViewport && !options.clamp) {
    clearPointerGuide()
    return
  }

  viewportX = Math.max(0, Math.min(rect.width, viewportX))
  viewportY = Math.max(0, Math.min(rect.height, viewportY))

  const canvasPoint = stageToCanvas(viewportX, viewportY)

  setPointerGuide({
    visible: true,
    showVertical: options.showVertical ?? true,
    showHorizontal: options.showHorizontal ?? true,
    viewportX,
    viewportY,
    canvasX: canvasPoint.x,
    canvasY: canvasPoint.y,
  })
}

const updateNodeDragGuide = (node) => {
  if (!isNodeDragging.value || !node) {
    clearDragSnapGuides()
    clearPointerGuide()
    return
  }

  if (selectedIds.value.length > 1 && selectionStore.isSelected(node.id())) {
    updateSelectionDragGuide()
    return
  }

  const bounds = getNodeCanvasBounds(node)
  updateBoundsDragGuide(bounds)
}

const updateBoundsDragGuide = (bounds, options = {}) => {
  if (!isNodeDragging.value || !bounds) {
    clearDragSnapGuides()
    clearPointerGuide()
    return
  }

  const matchedX = options.matches?.x || null
  const matchedY = options.matches?.y || null
  const canvasX = matchedX?.guideValue ?? bounds.x
  const canvasY = matchedY?.guideValue ?? bounds.y
  const viewportPoint = canvasToStage(canvasX, canvasY)

  dragSnapGuides.value = [matchedX, matchedY].filter(Boolean).map((match) => ({
    key: `${match.axis}-${match.guideValue}-${match.target.label}`,
    axis: match.axis,
    viewportPosition: buildGuideViewportPosition(match.axis, match.guideValue),
    canvasPosition: match.guideValue,
    label: buildSnapLabel(match),
    targetLabel: match.target.label,
  }))

  setPointerGuide({
    visible: hasVisibleRulers.value,
    showVertical: true,
    showHorizontal: true,
    viewportX: viewportPoint.x,
    viewportY: viewportPoint.y,
    canvasX,
    canvasY,
    xLabel: matchedX?.target.label || '',
    yLabel: matchedY?.target.label || '',
    mode: dragSnapGuides.value.length ? 'snap' : 'drag',
  })
}

const updateSelectionDragGuide = () => {
  const bounds = getSelectionBounds()
  updateBoundsDragGuide(bounds)
}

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
const getEventNode = (event) => {
  return event.currentTarget || event.target || null
}

const getEventNodeId = (event) => {
  return getEventNode(event)?.id?.() || ''
}

const handleNodeClick = (event) => {
  event.cancelBubble = true // 阻止事件冒泡

  const nodeId = getEventNodeId(event)
  const nodeRecord = findNode(nodeId)

  if (!nodeId) return

  if (nodeRecord?.locked) {
    setSelectedNodeIds([nodeId], { direct: true, allowLocked: true })
    return
  }

  if (event.evt?.shiftKey || event.evt?.metaKey || event.evt?.ctrlKey) {
    const groupedIds = resolveSelectionIds([nodeId])
    const nextSelectedIds = new Set(normalizeSelectableIds(selectedIds.value))
    const shouldSelect = !groupedIds.every((id) => nextSelectedIds.has(id))

    groupedIds.forEach((id) => {
      if (shouldSelect) {
        nextSelectedIds.add(id)
      } else {
        nextSelectedIds.delete(id)
      }
    })

    selectionMode.value = 'expanded'
    selectionStore.setSelectedIds([...nextSelectedIds])
  } else {
    setSelectedNodeIds([nodeId])
  }
}

const handleNodeDblClick = (event) => {
  event.cancelBubble = true

  const nodeId = getEventNodeId(event)
  if (!nodeId) return

  const nodeRecord = findNode(nodeId)
  if (nodeRecord?.locked) return

  const activeSelectionIds = getSelectionNodeIds()
  const isExpandedGroupSelected =
    selectionPresentation.value.selectionScope === 'group' && activeSelectionIds.includes(nodeId)

  if (!isExpandedGroupSelected || !nodeRecord?.groupId) {
    return
  }

  setSelectedNodeIds([nodeId], { direct: true })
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
    selectionMode.value = 'expanded'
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
  const rect = stageViewport.value?.getBoundingClientRect()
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
  const hitIds = nodeList.value
    .filter((item) => {
      if (isNodeLocked(item.id)) return false

      const node = mainLayer.findOne(`#${item.id}`)
      if (!node) return false

      return containsRect(selectionRect, node.getClientRect())
    })
    .map((item) => item.id)

  if (selectionBox.value.additive) {
    setSelectedNodeIds([...selectedIds.value, ...hitIds])
    return
  }

  setSelectedNodeIds(hitIds)
}

const handleDocumentMouseMove = (event) => {
  if (!selectionBox.value.active) return

  selectionBox.value.currentClient = toContainerPoint(event.clientX, event.clientY)
  updatePointerGuide(event.clientX, event.clientY, { clamp: true })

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
  clearPointerGuide()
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

  updatePointerGuide(event.evt.clientX, event.evt.clientY, { force: true, clamp: true })

  document.addEventListener('mousemove', handleDocumentMouseMove)
  document.addEventListener('mouseup', handleDocumentMouseUp)
}

const getSelectedNodes = () => {
  const mainLayer = getMainLayer()
  if (!mainLayer) return []

  return getSelectionNodeIds()
    .map((id) => mainLayer.findOne(`#${id}`))
    .filter(Boolean)
}

const getNodeCanvasBounds = (node) => {
  const mainLayer = getMainLayer()
  if (!node || !mainLayer) return null

  const rect = node.getClientRect({ relativeTo: mainLayer })
  if (!Number.isFinite(rect.x) || !Number.isFinite(rect.y)) {
    return null
  }

  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  }
}

const getSelectionBounds = () => {
  const nodes = getSelectedNodes()
  if (nodes.length === 0) return null

  return nodes.reduce((bounds, node) => {
    const rect = getNodeCanvasBounds(node)
    if (!rect) {
      return bounds
    }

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

const getSelectionLayoutItems = () => {
  return getSelectedNodes()
    .map((node) => {
      const bounds = getNodeCanvasBounds(node)
      if (!bounds) return null

      return {
        id: node.id(),
        x: node.x(),
        y: node.y(),
        bounds,
        offsetX: bounds.x - node.x(),
        offsetY: bounds.y - node.y(),
        centerX: bounds.x + bounds.width / 2,
        centerY: bounds.y + bounds.height / 2,
      }
    })
    .filter(Boolean)
}

const distributeSelectionByAxis = (items, axis) => {
  if (items.length < 3) return []

  const isHorizontal = axis === 'x'
  const sortedItems = [...items].sort((left, right) => {
    if (isHorizontal) {
      return left.bounds.x - right.bounds.x
    }
    return left.bounds.y - right.bounds.y
  })

  const firstItem = sortedItems[0]
  const lastItem = sortedItems[sortedItems.length - 1]
  const availableSpan = isHorizontal
    ? lastItem.bounds.x + lastItem.bounds.width - firstItem.bounds.x
    : lastItem.bounds.y + lastItem.bounds.height - firstItem.bounds.y
  const occupiedSpan = sortedItems.reduce((sum, item) => {
    return sum + (isHorizontal ? item.bounds.width : item.bounds.height)
  }, 0)
  const gap = (availableSpan - occupiedSpan) / (sortedItems.length - 1)

  if (!Number.isFinite(gap)) return []

  let cursor = isHorizontal
    ? firstItem.bounds.x + firstItem.bounds.width
    : firstItem.bounds.y + firstItem.bounds.height

  return sortedItems.slice(1, -1).map((item) => {
    const nextBoundsPosition = cursor + gap
    cursor = nextBoundsPosition + (isHorizontal ? item.bounds.width : item.bounds.height)

    return {
      id: item.id,
      newProps: isHorizontal
        ? { x: nextBoundsPosition - item.offsetX }
        : { y: nextBoundsPosition - item.offsetY },
    }
  })
}

const applySelectionLayout = (actionKey) => {
  const items = getSelectionLayoutItems()
  if (items.length < 2) return false

  const selectionBounds = items.reduce((bounds, item) => {
    if (!bounds) {
      return { ...item.bounds }
    }

    const minX = Math.min(bounds.x, item.bounds.x)
    const minY = Math.min(bounds.y, item.bounds.y)
    const maxX = Math.max(bounds.x + bounds.width, item.bounds.x + item.bounds.width)
    const maxY = Math.max(bounds.y + bounds.height, item.bounds.y + item.bounds.height)

    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    }
  }, null)

  let updates = []

  switch (actionKey) {
    case 'align-left':
      updates = items.map((item) => ({
        id: item.id,
        newProps: { x: selectionBounds.x - item.offsetX },
      }))
      break
    case 'align-right':
      updates = items.map((item) => ({
        id: item.id,
        newProps: {
          x: selectionBounds.x + selectionBounds.width - item.bounds.width - item.offsetX,
        },
      }))
      break
    case 'align-top':
      updates = items.map((item) => ({
        id: item.id,
        newProps: { y: selectionBounds.y - item.offsetY },
      }))
      break
    case 'align-bottom':
      updates = items.map((item) => ({
        id: item.id,
        newProps: {
          y: selectionBounds.y + selectionBounds.height - item.bounds.height - item.offsetY,
        },
      }))
      break
    case 'align-center-horizontal': {
      const centerX = selectionBounds.x + selectionBounds.width / 2
      updates = items.map((item) => ({
        id: item.id,
        newProps: { x: centerX - item.bounds.width / 2 - item.offsetX },
      }))
      break
    }
    case 'align-center-vertical': {
      const centerY = selectionBounds.y + selectionBounds.height / 2
      updates = items.map((item) => ({
        id: item.id,
        newProps: { y: centerY - item.bounds.height / 2 - item.offsetY },
      }))
      break
    }
    case 'distribute-horizontal':
      updates = distributeSelectionByAxis(items, 'x')
      break
    case 'distribute-vertical':
      updates = distributeSelectionByAxis(items, 'y')
      break
    default:
      return false
  }

  const filteredUpdates = updates.filter(({ id, newProps }) => {
    const item = items.find((candidate) => candidate.id === id)
    if (!item) return false

    return Object.entries(newProps).some(([key, value]) => value !== item[key])
  })

  if (!filteredUpdates.length) return false

  nodeStore.updateNodesWithHistory(filteredUpdates)
  return true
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

const closeContextMenu = () => {
  contextMenu.value.visible = false
}

const resolveNodeIdFromKonvaTarget = (target) => {
  const stage = getStage()
  const mainLayer = getMainLayer()
  let current = target

  while (current && current !== stage && current !== mainLayer) {
    const id = current.id?.()
    if (id && findNode(id)) {
      return id
    }

    current = current.getParent?.() ?? null
  }

  return ''
}

const applyDeleteSelection = () => {
  const targetIds = getSelectionNodeIds()
  if (!targetIds.length) return false

  removeNodesWithHistory(targetIds)
  selectionStore.clear()
  return true
}

const applyDuplicateSelection = () => {
  const targetNodes = getSelectedNodeRecords()
  if (!targetNodes.length) return false

  const groupIdMap = new Map()
  const duplicatedNodes = targetNodes.map((node) => {
    if (node.groupId && !groupIdMap.has(node.groupId)) {
      groupIdMap.set(node.groupId, getUUID())
    }

    return {
      ...cloneNodeData(node),
      id: getUUID(),
      x: (Number.isFinite(node.x) ? node.x : 0) + 20,
      y: (Number.isFinite(node.y) ? node.y : 0) + 20,
      groupId: node.groupId ? groupIdMap.get(node.groupId) : undefined,
      name: node.name ? `${node.name} Copy` : node.name,
    }
  })

  const newNodeIds = nodeStore.restoreNodesWithHistory(duplicatedNodes)
  if (!newNodeIds.length) return false

  clipboardState.value.pasteCount = 0
  setSelectedNodeIds(newNodeIds)
  return true
}

const applyLayerChange = (direction) => {
  const targetIds = getSelectionNodeIds()
  if (!targetIds.length) return false

  const orderedIds =
    direction === 'up' ? sortNodeIdsByLayer(targetIds, 'desc') : sortNodeIdsByLayer(targetIds)

  orderedIds.forEach((id) => {
    changeNodeLayerWithHistory(id, direction)
  })

  return true
}

const copySelection = () => {
  const targetNodes = getSelectedNodeRecords()
  if (!targetNodes.length) return false

  clipboardState.value = {
    nodes: targetNodes.map((node) => cloneNodeData(node)),
    pasteCount: 0,
  }

  return true
}

const pasteSelection = () => {
  if (!clipboardState.value.nodes.length) return false

  const nextPasteCount = clipboardState.value.pasteCount + 1
  const offset = nextPasteCount * 24
  const groupIdMap = new Map()
  const pastedNodes = clipboardState.value.nodes.map((node) => {
    if (node.groupId && !groupIdMap.has(node.groupId)) {
      groupIdMap.set(node.groupId, getUUID())
    }

    const clonedNode = cloneNodeData(node)

    return {
      ...clonedNode,
      id: getUUID(),
      x: (Number.isFinite(clonedNode.x) ? clonedNode.x : 0) + offset,
      y: (Number.isFinite(clonedNode.y) ? clonedNode.y : 0) + offset,
      groupId: clonedNode.groupId ? groupIdMap.get(clonedNode.groupId) : undefined,
    }
  })

  const newNodeIds = nodeStore.restoreNodesWithHistory(pastedNodes)
  if (!newNodeIds.length) return false

  clipboardState.value.pasteCount = nextPasteCount
  setSelectedNodeIds(newNodeIds)
  return true
}

const selectAllNodes = () => {
  if (!unlockedNodeIds.value.length) return false

  setSelectedNodeIds(unlockedNodeIds.value)
  return true
}

const toggleLockSelection = () => {
  const targetNodes = getSelectedNodeRecords()
  if (!targetNodes.length) return false

  const shouldLock = targetNodes.some((node) => !node.locked)
  nodeStore.updateNodesWithHistory(
    targetNodes.map((node) => ({
      id: node.id,
      newProps: { locked: shouldLock },
    })),
  )
  return true
}

const groupSelection = () => {
  const targetNodes = getSelectedNodeRecords()
  if (targetNodes.length < 2) return false

  const groupId = getUUID()
  nodeStore.updateNodesWithHistory(
    targetNodes.map((node) => ({
      id: node.id,
      newProps: { groupId },
    })),
  )
  setSelectedNodeIds(targetNodes.map((node) => node.id))
  return true
}

const ungroupSelection = () => {
  const targetNodes = getSelectedNodeRecords()
  const targetGroupIds = [...new Set(targetNodes.map((node) => node.groupId).filter(Boolean))]
  if (!targetGroupIds.length) return false

  const ungroupTargets = nodeList.value.filter((node) => targetGroupIds.includes(node.groupId))
  nodeStore.updateNodesWithHistory(
    ungroupTargets.map((node) => ({
      id: node.id,
      newProps: { groupId: undefined },
    })),
  )
  setSelectedNodeIds(ungroupTargets.map((node) => node.id))
  return true
}

const saveDocument = () => {
  nodeStore.setSavePoint()
  saveBoardDocumentToRegistry(buildCurrentBoardDocument())
  return true
}

const openPreview = () => {
  const screenId =
    typeof documentMeta.value?.screenId === 'string' ? documentMeta.value.screenId.trim() : ''

  saveBoardDocumentToRegistry(buildCurrentBoardDocument())

  const previewTarget = router.resolve({
    name: 'preview',
    query: screenId ? { screenId } : undefined,
  })

  // 通过 <a target="_blank"> 触发打开新标签，避免被浏览器判定为弹窗而拦截，
  // 同时不会修改当前编辑器路由。
  const link = document.createElement('a')
  link.href = previewTarget.href
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  return true
}

const editorActionState = computed(() => ({
  hasSelection: hasSelection.value,
  selectionCount: getSelectedNodeRecords().length,
  canAlignSelection: getSelectedNodeRecords().length > 1,
  canDistributeSelection: getSelectedNodeRecords().length > 2,
  hasClipboard: hasClipboard.value,
  canGroup: canGroupSelection.value,
  canUngroup: canUngroupSelection.value,
  selectionBadge: selectionPresentation.value.badge,
  selectionHint: selectionPresentation.value.hint,
  selectionScope: selectionPresentation.value.selectionScope,
  isExpandedGroupSelection: selectionPresentation.value.selectionScope === 'group',
  isDirectGroupSelection: selectionPresentation.value.selectionScope === 'group-items',
  duplicateLabel:
    selectionPresentation.value.selectionScope === 'group'
      ? '重复整组'
      : selectionPresentation.value.selectionScope === 'group-items'
        ? '重复组内元素'
        : '重复元素',
  lockLabel:
    selectionPresentation.value.selectionScope === 'group'
      ? '锁定 / 解锁整组'
      : selectionPresentation.value.selectionScope === 'group-items'
        ? '锁定 / 解锁组内元素'
        : '锁定 / 解锁元素',
  groupLabel: '编组',
  ungroupLabel:
    selectionPresentation.value.selectionScope === 'group' ? '取消编组' : '取消编组（需整组选中）',
  deleteLabel:
    selectionPresentation.value.selectionScope === 'group'
      ? '删除整组'
      : selectionPresentation.value.selectionScope === 'group-items'
        ? '删除组内元素'
        : '删除元素',
  layerUpLabel:
    selectionPresentation.value.selectionScope === 'group' ? '整组上移一层' : '上移一层',
  layerDownLabel:
    selectionPresentation.value.selectionScope === 'group' ? '整组下移一层' : '下移一层',
  layerTopLabel:
    selectionPresentation.value.selectionScope === 'group' ? '整组置于顶层' : '置于顶层',
  layerBottomLabel:
    selectionPresentation.value.selectionScope === 'group' ? '整组置于底层' : '置于底层',
}))

const editorActions = {
  undo: () => nodeStore.undo(),
  redo: () => nodeStore.redo(),
  save: saveDocument,
  openPreview,
  copySelection,
  pasteSelection,
  duplicateSelection: applyDuplicateSelection,
  deleteSelection: applyDeleteSelection,
  selectAll: selectAllNodes,
  toggleLockSelection,
  groupSelection,
  ungroupSelection,
  alignSelectionLeft: () => applySelectionLayout('align-left'),
  alignSelectionRight: () => applySelectionLayout('align-right'),
  alignSelectionTop: () => applySelectionLayout('align-top'),
  alignSelectionBottom: () => applySelectionLayout('align-bottom'),
  alignSelectionCenterHorizontally: () => applySelectionLayout('align-center-horizontal'),
  alignSelectionCenterVertically: () => applySelectionLayout('align-center-vertical'),
  distributeSelectionHorizontally: () => applySelectionLayout('distribute-horizontal'),
  distributeSelectionVertically: () => applySelectionLayout('distribute-vertical'),
  moveSelectionForward: () => applyLayerChange('up'),
  moveSelectionBackward: () => applyLayerChange('down'),
  bringSelectionToFront: () => applyLayerChange('top'),
  sendSelectionToBack: () => applyLayerChange('bottom'),
  zoomToSelection,
  panToSelection,
  zoomToFit: canvasControls.zoomToFit,
}

const handleContextMenuAction = (actionKey) => {
  if (!actionKey) return

  switch (actionKey) {
    case 'pan-selection':
      panToSelection()
      break
    case 'zoom-selection':
      zoomToSelection()
      break
    case 'copy':
      copySelection()
      break
    case 'paste':
      pasteSelection()
      break
    case 'duplicate':
      applyDuplicateSelection()
      break
    case 'select-all':
      selectAllNodes()
      break
    case 'toggle-lock':
      toggleLockSelection()
      break
    case 'group':
      groupSelection()
      break
    case 'ungroup':
      ungroupSelection()
      break
    case 'align-left':
    case 'align-right':
    case 'align-top':
    case 'align-bottom':
    case 'align-center-horizontal':
    case 'align-center-vertical':
    case 'distribute-horizontal':
    case 'distribute-vertical':
      applySelectionLayout(actionKey)
      break
    case 'layer-up':
      applyLayerChange('up')
      break
    case 'layer-down':
      applyLayerChange('down')
      break
    case 'layer-top':
      applyLayerChange('top')
      break
    case 'layer-bottom':
      applyLayerChange('bottom')
      break
    case 'clear-selection':
      selectionStore.clear()
      break
    case 'delete':
      applyDeleteSelection()
      break
    case 'zoom-fit':
      canvasControls.zoomToFit()
      break
    case 'zoom-actual':
      canvasControls.zoomToActualSize()
      break
    case 'canvas-top-left':
      canvasControls.panToPosition(0, 0)
      break
    case 'center-canvas':
      centerCanvas()
      break
  }

  closeContextMenu()
}

// 使用快捷键处理
useEditorShortcuts({
  undo: editorActions.undo,
  redo: editorActions.redo,
  save: editorActions.save,
  copySelection,
  pasteSelection,
  duplicateSelection: applyDuplicateSelection,
  deleteSelection: applyDeleteSelection,
  selectAll: selectAllNodes,
  toggleLockSelection,
  groupSelection,
  ungroupSelection,
  moveSelectionForward: editorActions.moveSelectionForward,
  moveSelectionBackward: editorActions.moveSelectionBackward,
  bringSelectionToFront: editorActions.bringSelectionToFront,
  sendSelectionToBack: editorActions.sendSelectionToBack,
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
  return createNodeRenderConfig(
    node,
    currentRuntimeContext.value,
    isNodeDraggable.value && !node.locked,
    realtimeDataStore.values,
  )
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

const getNodeDragMetrics = (node) => {
  const bounds = getNodeCanvasBounds(node)
  if (!bounds) {
    const size = getNodeCanvasSize(node)
    return {
      width: size.width,
      height: size.height,
      offsetX: 0,
      offsetY: 0,
    }
  }

  return {
    width: bounds.width,
    height: bounds.height,
    offsetX: bounds.x - node.x(),
    offsetY: bounds.y - node.y(),
  }
}

const applySingleNodeDragSnap = (node) => {
  if (!node) {
    return null
  }

  const { width, height, offsetX, offsetY } = getNodeDragMetrics(node)
  const rawBounds = {
    x: node.x() + offsetX,
    y: node.y() + offsetY,
    width,
    height,
  }
  const resolved = resolveDraggedBounds(rawBounds, { excludeIds: [node.id()] })
  if (!resolved.bounds) {
    return null
  }

  node.position({
    x: resolved.bounds.x - offsetX,
    y: resolved.bounds.y - offsetY,
  })
  updateBoundsDragGuide(resolved.bounds, { matches: resolved.matches })
  return resolved
}

const startMultiDrag = (leadNode) => {
  const initialPositions = getSelectedNodes().reduce((positions, node) => {
    positions[node.id()] = {
      x: node.x(),
      y: node.y(),
    }
    return positions
  }, {})

  multiDragState.value = {
    active: true,
    leadNodeId: leadNode.id(),
    leadStart: {
      x: leadNode.x(),
      y: leadNode.y(),
    },
    initialPositions,
    initialBounds: getSelectionBounds(),
  }
}

const updateMultiDrag = (leadNode) => {
  if (!multiDragState.value.active || multiDragState.value.leadNodeId !== leadNode.id()) {
    return
  }

  const deltaX = leadNode.x() - multiDragState.value.leadStart.x
  const deltaY = leadNode.y() - multiDragState.value.leadStart.y

  let appliedDeltaX = deltaX
  let appliedDeltaY = deltaY

  if (multiDragState.value.initialBounds) {
    const resolved = resolveDraggedBounds(
      {
        ...multiDragState.value.initialBounds,
        x: multiDragState.value.initialBounds.x + deltaX,
        y: multiDragState.value.initialBounds.y + deltaY,
      },
      { excludeIds: getSelectionNodeIds() },
    )

    if (resolved.bounds) {
      appliedDeltaX = resolved.bounds.x - multiDragState.value.initialBounds.x
      appliedDeltaY = resolved.bounds.y - multiDragState.value.initialBounds.y
      updateBoundsDragGuide(resolved.bounds, { matches: resolved.matches })
    }
  }

  getSelectedNodes().forEach((node) => {
    const initial = multiDragState.value.initialPositions[node.id()]
    if (!initial) return

    node.position({
      x: initial.x + appliedDeltaX,
      y: initial.y + appliedDeltaY,
    })
  })

  getStage()?.batchDraw()
}

const finishMultiDrag = () => {
  if (!multiDragState.value.active) return

  const updates = getSelectedNodes().map((node) => ({
    id: node.id(),
    newProps: {
      x: node.x(),
      y: node.y(),
    },
  }))

  nodeStore.updateNodesWithHistory(updates)

  multiDragState.value = {
    active: false,
    leadNodeId: null,
    leadStart: { x: 0, y: 0 },
    initialPositions: {},
    initialBounds: null,
  }
}

// 拖拽处理
const handleCanvasMouseMove = (event) => {
  handleMouseMove(event)
  syncViewportState()

  if (shouldShowSelectionGuide.value) {
    updatePointerGuide(event.clientX, event.clientY, { clamp: true })
  }
}

const handleCanvasMouseUp = (event) => {
  handleMouseUp(event)
  syncViewportState()

  if (shouldShowSelectionGuide.value) {
    updatePointerGuide(event.clientX, event.clientY, { clamp: true })
  } else {
    clearDragSnapGuides()
    clearPointerGuide()
  }
}

const handleCanvasMouseLeave = () => {
  clearDragSnapGuides()
  clearPointerGuide()
}

const openContextMenu = (event, targetNodeId = '') => {
  if (!event) return

  if (targetNodeId && !selectionStore.isSelected(targetNodeId)) {
    setSelectedNodeIds([targetNodeId])
  }

  contextMenu.value = {
    visible: true,
    x: event.clientX,
    y: event.clientY,
    targetNodeId,
  }
}

const handleStageContextMenu = (event) => {
  event.evt.preventDefault()
  event.evt.stopPropagation()
  // const clickedOnEmpty = event.target === event.target.getStage()
  // if (!clickedOnEmpty && editor.isSelectTool) {

  //   console.log(event.evt.altKey)
  //   const node = event.evt.altKey ? event.target : findTopGroup(event.target)
  //   const nodeId = node?.id();
  //   if (nodeId) {
  //     editor.handleNodePress(nodeId);
  //   }
  // }

  const targetNodeId = resolveNodeIdFromKonvaTarget(event.target)
  openContextMenu(event?.evt, targetNodeId)
}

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
  const eventNode = getEventNode(e)
  const nodeId = getEventNodeId(e)
  if (!nodeId || !eventNode) return

  if (isNodeLocked(nodeId)) {
    eventNode.stopDrag?.()
    setSelectedNodeIds([nodeId], { direct: true, allowLocked: true })
    return
  }

  if (selectedIds.value.length > 1 && selectionStore.isSelected(nodeId)) {
    stopMarqueeSelection()
    isNodeDragging.value = true
    setStageCursor('grabbing')
    startMultiDrag(eventNode)
    updateSelectionDragGuide()
    return
  }

  stopMarqueeSelection()
  isNodeDragging.value = true
  setStageCursor('grabbing')

  if (!selectionStore.isSelected(nodeId)) {
    selectionStore.select(nodeId)
  }

  updateNodeDragGuide(eventNode)
}

const handleNodeDragmove = (e) => {
  const eventNode = getEventNode(e)
  const nodeId = getEventNodeId(e)
  if (!eventNode) return

  if (selectedIds.value.length > 1 && selectionStore.isSelected(nodeId)) {
    updateMultiDrag(eventNode)
    return
  }

  applySingleNodeDragSnap(eventNode)
}

const handleNodeDragend = (e) => {
  const eventNode = getEventNode(e)
  const nodeId = getEventNodeId(e)
  if (!eventNode) return

  if (selectedIds.value.length > 1 && selectionStore.isSelected(nodeId)) {
    isNodeDragging.value = false
    setStageCursor('')
    clearDragSnapGuides()
    clearPointerGuide()
    finishMultiDrag()
    return
  }

  isNodeDragging.value = false
  setStageCursor('')
  clearDragSnapGuides()
  clearPointerGuide()

  // 使用带历史记录的更新节点方法
  if (nodeId) {
    let newX = eventNode.x()
    let newY = eventNode.y()

    // 先把最终位置写回当前 Konva 节点，避免等待 store 同步重渲染时出现一次跳动。
    eventNode.x(newX)
    eventNode.y(newY)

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
  syncViewportState()
  const clientX = event.evt?.clientX
  const clientY = event.evt?.clientY

  if (shouldShowSelectionGuide.value && Number.isFinite(clientX) && Number.isFinite(clientY)) {
    updatePointerGuide(clientX, clientY, { clamp: true })
  }
}

const handleStageMouseUp = (event) => {
  if (selectionBox.value.active) {
    handleDocumentMouseUp()
  }

  syncViewportState()
}

const handleStageDragStart = (event) => {
  // Stage 开始拖拽时
}

const handleStageDragEnd = (event) => {
  // Stage 拖拽结束时
}

const handleStageTransform = (event) => {
  syncViewportState()
}

const handleStageWheel = (event) => {
  handleWheel(event)
  syncViewportState()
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
  if (stageViewport.value || canvasContainer.value) {
    const target = stageViewport.value ?? canvasContainer.value
    const rect = target.getBoundingClientRect()
    settingsStore.updateContainerSize(rect.width, rect.height)

    const stage = getStage()
    if (stage) {
      canvasControls.panToPosition(stage.x(), stage.y())
      syncViewportState()
    }
  }
}

// 窗口调整大小事件
const handleResize = () => {
  handleContainerResize()
}

watch(hasVisibleRulers, (visible) => {
  if (!visible) {
    clearPointerGuide()
  }
})

watch(
  () => [canvasState.width, canvasState.height],
  () => {
    const stage = getStage()
    if (!stage) return

    canvasControls.panToPosition(stage.x(), stage.y())
    syncViewportState()
  },
)

// 组件方法暴露
defineExpose({
  getStage,
  getMainLayer,
  getUILayer,
  canvasControls,
  canvas,
})

let resizeObserver = null
let detachStageContextMenu = null

onMounted(() => {
  isReady.value = true
  handleContainerResize()

  // 添加事件监听
  window.addEventListener('resize', handleResize)

  if (typeof ResizeObserver !== 'undefined' && canvasContainer.value) {
    resizeObserver = new ResizeObserver(() => {
      handleContainerResize()
    })
    resizeObserver.observe(stageViewport.value ?? canvasContainer.value)
  }

  nextTick(() => {
    const stage = getStage()

    if (stage) {
      canvasControls.panToPosition(0, 0)
    }

    syncViewportState()
  })
})

onUnmounted(() => {
  // 清理事件监听
  window.removeEventListener('resize', handleResize)
  resizeObserver?.disconnect()
  stopMarqueeSelection()
  isNodeDragging.value = false
  setStageCursor('')
})
</script>

<style scoped>
.drag-over {
  border: 2px dashed #3b82f6;
  background-color: rgba(59, 130, 246, 0.05);
}

.canvas-background {
  box-shadow: 0 0 0 1px #d1d5db;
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
  border: 1px dashed rgba(var(--editor-feedback-selection-rgb, 59, 130, 246), 0.95);
  background-color: rgba(var(--editor-feedback-selection-rgb, 59, 130, 246), 0.1);
  pointer-events: none;
  z-index: var(--editor-feedback-selection-z, 20);
}

.stage-viewport {
  position: absolute;
  overflow: hidden;
}

.pointer-guide {
  position: absolute;
  pointer-events: none;
  z-index: var(--editor-feedback-pointer-z, 21);
  opacity: 0.7;
}

.pointer-guide.active {
  opacity: 0.9;
}

.pointer-guide-vertical {
  top: 0;
  bottom: 0;
  width: 1px;
  background-image: repeating-linear-gradient(
    to bottom,
    rgba(var(--editor-feedback-line-rgb, 59, 130, 246), 0.28) 0 6px,
    transparent 6px 11px
  );
}

.pointer-guide-horizontal {
  left: 0;
  right: 0;
  height: 1px;
  background-image: repeating-linear-gradient(
    to right,
    rgba(var(--editor-feedback-line-rgb, 59, 130, 246), 0.28) 0 6px,
    transparent 6px 11px
  );
}

.pointer-guide-vertical.active {
  background-image: repeating-linear-gradient(
    to bottom,
    rgba(var(--editor-feedback-line-strong-rgb, 37, 99, 235), 0.42) 0 6px,
    transparent 6px 11px
  );
}

.pointer-guide-horizontal.active {
  background-image: repeating-linear-gradient(
    to right,
    rgba(var(--editor-feedback-line-strong-rgb, 37, 99, 235), 0.42) 0 6px,
    transparent 6px 11px
  );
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
  pointer-events: none;
  z-index: var(--editor-feedback-guide-z, 22);
  opacity: 0.92;
}

.guide-line.horizontal {
  height: 1px;
  width: 100%;
  background-image: repeating-linear-gradient(
    to right,
    rgba(var(--editor-feedback-line-rgb, 14, 165, 233), 0.52) 0 6px,
    transparent 6px 10px
  );
}

.guide-line.vertical {
  width: 1px;
  height: 100%;
  background-image: repeating-linear-gradient(
    to bottom,
    rgba(var(--editor-feedback-line-rgb, 14, 165, 233), 0.52) 0 6px,
    transparent 6px 10px
  );
}

.guide-line-label {
  position: absolute;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(var(--editor-feedback-chip-rgb, 8, 145, 178), 0.95);
  color: var(--editor-feedback-chip-text, #ecfeff);
  font-size: 10px;
  line-height: 1;
  white-space: nowrap;
}

.guide-line-label.vertical {
  top: 8px;
  left: 6px;
}

.guide-line-label.horizontal {
  top: 6px;
  left: 8px;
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
