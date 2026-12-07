<template>
  <ar-layout class="w-screen h-screen">
    <ar-layout-header class="h-10 border-b border-gray-200">
      <div class="w-full h-full flex justify-between items-center px-2 bg-white shadow-blue-300">
        <HeaderLeft />
        <ToolBar
          v-model:canvasSettingVisible="canvasSettingVisible"
          :canvasControls="editorStore.canvasControls"
          :editorActions="editorStore.editorActions"
          :editorState="editorStore.editorState"
        />
        <div class="w-[200px]"></div>
      </div>
    </ar-layout-header>
    <ar-layout class="overflow-hidden">
      <ar-layout-sider class="border-r border-gray-200"><ComponentPanel /></ar-layout-sider>
      <ar-layout-content class="bg-gray-100 relative">
        <div
          ref="canvasContainer"
          class="editor-canvas"
          role="application"
          aria-label="组态编辑器"
          @dragover.prevent
          @drop="handleDrop"
        >
          <RulerOverlay
            :visible="canvasState.showRulers"
            :ruler-size="24"
            :container-width="viewportSize.width"
            :container-height="viewportSize.height"
            :viewport-state="editViewport"
            :pointer-guide="pointerGuide"
            :snap-guides="snapGuideProjection"
            :feedback-visibility="{ showSnapGuides: snapGuideProjection.length > 0 }"
            :is-guide-highlighted="snapGuideProjection.length > 0"
          />

          <div class="stage-viewport" :style="stageViewportStyle">
            <div ref="engineMount" class="engine-mount"></div>
            <CanvasDomHost :widgets="domWidgets" :screen-id="documentMeta.screenId" />
          </div>

          <FpsCounter class="absolute bottom-4 right-4 z-30" />
          <div v-if="canvasState.showCanvasInfo" class="canvas-info">
            Position: ({{ Math.round(editViewport.x) }}, {{ Math.round(editViewport.y) }}) |
            Scale: {{ editorStore.currentScalePercent }}%
          </div>

          <ContextMenu
            v-model:visible="contextMenu.visible"
            :x="contextMenu.x"
            :y="contextMenu.y"
            :selection-count="editorStore.selectionCount"
            :editor-state="editorStore.editorState"
            @action="handleContextMenuAction"
          />
        </div>
      </ar-layout-content>
      <ar-layout-sider :width="350">
        <div class="h-full flex flex-col">
          <div class="flex-1 overflow-hidden"><PropertyPanel /></div>
        </div>
      </ar-layout-sider>
    </ar-layout>
  </ar-layout>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef } from 'vue'
import { storeToRefs } from 'pinia'
import { EditorEngine } from '@/core/EditorEngine'
import { engineManager } from '@/core/engineManager'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { createBoardDocument, getBoardDocumentFromRegistry } from '@/utils/boardDocuments'
import HeaderLeft from './components/header-panel/HeaderLeft.vue'
import ToolBar from './components/header-panel/ToolBar.vue'
import ComponentPanel from './component-panel/ComponentPanel.vue'
import PropertyPanel from './properties/PropertyPanel.vue'
import RulerOverlay from './components/RulerOverlay.vue'
import ContextMenu from './components/ContextMenu.vue'
import CanvasDomHost from '@/components/dom/CanvasDomHost.vue'
import FpsCounter from '@/components/FpsCounter.vue'

const editorStore = useEditorStore()
const { canvasState, documentMeta, editViewport } = storeToRefs(editorStore)
const canvasContainer = ref(null)
const engineMount = ref(null)
const domWidgets = shallowRef([])
const dragSnapGuides = shallowRef([])
const viewportSize = reactive({ width: 0, height: 0 })
const contextMenu = reactive({ visible: false, x: 0, y: 0 })
const pointerGuide = { xLabel: '', yLabel: '', canvasX: 0, canvasY: 0 }
let engine = null
let resizeObserver = null

const canvasSettingVisible = computed({
  get: () => editorStore.sidebarSettings.canvasSettingVisible,
  set: (value) => {
    editorStore.sidebarSettings.canvasSettingVisible = value
  },
})
const stageViewportStyle = computed(() => ({
  left: canvasState.value.showRulers ? '24px' : '0',
  top: canvasState.value.showRulers ? '24px' : '0',
}))
const snapGuideProjection = computed(() => {
  if (!engine) return []
  return dragSnapGuides.value.map((guide, index) => ({
    ...guide,
    key: `${guide.axis}-${guide.guideValue}-${index}`,
    viewportPosition: guide.axis === 'x'
      ? engine.canvasToStage({ x: guide.guideValue, y: 0 }).x
      : engine.canvasToStage({ x: 0, y: guide.guideValue }).y,
  }))
})

const upsertDomWidget = (widget) => {
  const index = domWidgets.value.findIndex((item) => item.schema.id === widget.schema.id)
  if (index === -1) domWidgets.value = [...domWidgets.value, widget]
  else domWidgets.value = domWidgets.value.map((item, itemIndex) => itemIndex === index ? widget : item)
}

const handleDrop = (event) => {
  if (!engine || !engineMount.value) return
  try {
    const element = JSON.parse(event.dataTransfer.getData('application/json'))
    const rect = engineMount.value.getBoundingClientRect()
    engine.dropNode({
      ...element,
      id: crypto.randomUUID(),
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 1,
      scaleX: 1,
      scaleY: 1,
      locked: false,
      properties: { visible: true },
      events: [],
      actions: [],
      animates: [],
    }, {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    })
  } catch (error) {
    console.error('组件拖放失败', error)
  }
}

const handleContextMenuAction = (action) => {
  const actions = editorStore.editorActions
  const actionMap = {
    'pan-selection': actions.panToSelection,
    'zoom-selection': actions.zoomToSelection,
    copy: actions.copySelection,
    paste: actions.pasteSelection,
    duplicate: actions.duplicateSelection,
    'select-all': actions.selectAll,
    'toggle-lock': actions.toggleLockSelection,
    group: actions.groupSelection,
    ungroup: actions.ungroupSelection,
    'layer-up': actions.moveSelectionForward,
    'layer-down': actions.moveSelectionBackward,
    'layer-top': actions.bringSelectionToFront,
    'layer-bottom': actions.sendSelectionToBack,
    'clear-selection': actions.clearSelection,
    delete: actions.deleteSelection,
    'zoom-fit': editorStore.canvasControls.zoomToFit,
    'zoom-actual': editorStore.canvasControls.zoomToActualSize,
    'canvas-top-left': () => editorStore.canvasControls.panToPosition(0, 0),
    'center-canvas': editorStore.canvasControls.zoomToFit,
  }
  actionMap[action]?.()
  contextMenu.visible = false
}

onMounted(() => {
  engine = new EditorEngine(engineMount.value, {
    onSelectionChange: editorStore.applySelection,
    onLayerChange: editorStore.applyLayers,
    onNodesChange: editorStore.applyNodes,
    onHistoryChange: editorStore.applyHistory,
    onActiveNodeChange: (node) => {
      editorStore.activeNodeForm = node
    },
    onViewportChange: editorStore.applyViewport,
    onDomWidgetsChange: editorStore.applyDomWidgets,
    onDomWidgetChange: upsertDomWidget,
    onDomWidgetRemove: (id) => {
      domWidgets.value = domWidgets.value.filter((widget) => widget.schema.id !== id)
    },
    onSnapGuidesChange: (guides) => {
      dragSnapGuides.value = guides
    },
    onContextMenu: ({ x, y }) => {
      contextMenu.x = x
      contextMenu.y = y
      contextMenu.visible = true
    },
    onSave: editorStore.saveDocument,
  })
  engineManager.setEditor(engine)
  const saved = getBoardDocumentFromRegistry(editorStore.documentMeta.screenId)
  editorStore.loadDocument(saved ?? createBoardDocument({
    meta: editorStore.documentMeta,
    canvasState: editorStore.canvasState,
    themeSettings: editorStore.themeSettings,
  }))
  engine.setViewport(0, 0, 1)
  resizeObserver = new ResizeObserver(([entry]) => {
    viewportSize.width = entry.contentRect.width
    viewportSize.height = entry.contentRect.height
  })
  resizeObserver.observe(canvasContainer.value)
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  engineManager.setEditor(null)
  engine?.destroy()
  engine = null
})
</script>

<style scoped>
.editor-canvas {
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
  touch-action: none;
  user-select: none;
}
.stage-viewport {
  position: absolute;
  right: 0;
  bottom: 0;
  overflow: hidden;
}
.engine-mount {
  position: absolute;
  inset: 0;
}
.canvas-info {
  position: absolute;
  left: 16px;
  bottom: 16px;
  z-index: 30;
  padding: 6px 8px;
  border-radius: 4px;
  color: #ffffff;
  background: rgba(0, 0, 0, 0.7);
  font-size: 12px;
  pointer-events: none;
}
</style>
