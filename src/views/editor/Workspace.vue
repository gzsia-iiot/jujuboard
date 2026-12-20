<template>
  <ar-layout class="w-screen h-screen">
    <ar-layout-header class="h-10 border-b border-gray-200">
      <div class="w-full h-full flex justify-between items-center px-2 bg-white shadow-blue-300">
        <HeaderLeft />
        <ToolBar
          :inert="!editorStore.canEdit"
          v-model:canvasSettingVisible="canvasSettingVisible"
          :canvasControls="editorStore.canvasControls"
          :editorActions="editorStore.editorActions"
          :editorState="editorStore.editorState"
          @check-screen="isCheckVisible = true"
        />
        <div class="w-[200px]"></div>
      </div>
    </ar-layout-header>
    <ar-layout class="overflow-hidden">
      <ar-layout-sider class="border-r border-gray-200" :inert="!editorStore.canEdit"><LeftPanel /></ar-layout-sider>
      <ar-layout-content class="bg-gray-100 relative">
        <div
          ref="canvasContainer"
          class="editor-canvas"
          role="application"
          aria-label="组态编辑器"
          @dragover.prevent
          @drop.prevent="handleDrop"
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

          <OpenScreenState v-if="!editorStore.canEdit" />

          <div class="document-notices">
            <ar-alert
              v-if="editorStore.canEdit && editorStore.openProblem"
              type="error"
              closable
              @close="editorStore.openProblem = null"
            >
              {{ editorStore.openProblem.message }}
              <template #action>
                <ar-button size="small" @click="editorStore.retryOpen">重试</ar-button>
              </template>
            </ar-alert>
            <ar-alert v-if="editorStore.draftError" type="error">{{ editorStore.draftError }}</ar-alert>
            <ar-alert v-if="editorStore.saveError" type="error">{{ editorStore.saveError }}</ar-alert>
            <ar-alert
              v-if="editorStore.restoredDraftTime"
              closable
              @close="editorStore.restoredDraftTime = ''"
            >
              已恢复还没有保存的修改（{{ editorStore.restoredDraftTime }}）
              <template #action>
                <ar-button size="small" @click="confirmDiscard">放弃修改</ar-button>
              </template>
            </ar-alert>
            <ar-alert
              v-if="editorStore.documentNotice"
              type="warning"
              closable
              @close="editorStore.documentNotice = ''"
            >
              {{ editorStore.documentNotice }}
            </ar-alert>
          </div>

          <FpsCounter class="absolute bottom-4 right-4 z-30" />
          <div v-if="canvasState.showCanvasInfo" class="canvas-info">
            Position: ({{ Math.round(editViewport.x) }}, {{ Math.round(editViewport.y) }}) |
            Scale: {{ editorStore.currentScalePercent }}%
          </div>

          <ScreenCheckPanel v-if="isCheckVisible" @close="isCheckVisible = false" />

          <DeviceCopyDialog v-if="isDeviceCopyVisible" @close="isDeviceCopyVisible = false" />

          <SaveTemplateDialog v-if="isSaveTemplateVisible" @close="isSaveTemplateVisible = false" />

          <AddDeviceDialog
            v-if="droppedTemplate"
            :template="droppedTemplate.template"
            @add="addDevice"
            @close="droppedTemplate = null"
          />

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
      <ar-layout-sider :width="350" :inert="!editorStore.canEdit">
        <div class="h-full flex flex-col">
          <div class="flex-1 overflow-hidden"><PropertyPanel /></div>
        </div>
      </ar-layout-sider>
    </ar-layout>
  </ar-layout>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { Message } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'
import { EditorEngine } from '@/core/EditorEngine'
import { createNodeFromElement } from '@/core/components/palette'
import { createTemplateNode } from '@/core/templates/createTemplate'
import { detachDevice } from '@/core/templates/expandTemplates'
import { TEMPLATE_COMPONENT } from '@/core/templates/templateComponent'
import { getCachedTemplate } from '@/core/templates/templateCache'
import { engineManager } from '@/core/engineManager'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { createUuid } from '@/utils/createUuid'
import { createEditingPresence } from '@/utils/editingPresence'
import { confirmDiscard } from './components/header-panel/confirmDiscard'
import HeaderLeft from './components/header-panel/HeaderLeft.vue'
import ToolBar from './components/header-panel/ToolBar.vue'
import LeftPanel from './component-panel/LeftPanel.vue'
import PropertyPanel from './properties/PropertyPanel.vue'
import RulerOverlay from './components/RulerOverlay.vue'
import ContextMenu from './components/ContextMenu.vue'
import ScreenCheckPanel from './components/ScreenCheckPanel.vue'
import OpenScreenState from './components/OpenScreenState.vue'
import DeviceCopyDialog from './components/DeviceCopyDialog.vue'
import AddDeviceDialog from './templates/AddDeviceDialog.vue'
import SaveTemplateDialog from './templates/SaveTemplateDialog.vue'
import CanvasDomHost from '@/components/dom/CanvasDomHost.vue'
import FpsCounter from '@/components/FpsCounter.vue'

const route = useRoute()
const router = useRouter()
const editorStore = useEditorStore()
const { canvasState, documentMeta, editViewport } = storeToRefs(editorStore)
const canvasContainer = ref(null)
const engineMount = ref(null)
const domWidgets = shallowRef([])
const isCheckVisible = ref(false)
const isDeviceCopyVisible = ref(false)
const isSaveTemplateVisible = ref(false)
/** 刚拖入画布的模板和位置，选择设备后才添加。 */
const droppedTemplate = shallowRef(null)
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
  if (!engine || !engineMount.value || !editorStore.canEdit) return
  // 图层列表中的行等其他内容也可能被拖到画布上。
  const data = event.dataTransfer.getData('application/json')
  if (!data) return
  try {
    const element = JSON.parse(data)
    const rect = engineMount.value.getBoundingClientRect()
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    if (element.templateId) {
      const template = getCachedTemplate(element.templateId)
      if (!template) throw new Error('设备模板已被删除')
      droppedTemplate.value = { template, point }
      return
    }
    engine.dropNode(createNodeFromElement(element, createUuid()), point)
  } catch (error) {
    console.error('组件拖放失败', error)
    Message.error(`添加图元失败：${error.message}`)
  }
}

const addDevice = (contextVars, isAddingMore) => {
  const { template, point } = droppedTemplate.value
  droppedTemplate.value = null
  engine?.dropNode(createTemplateNode(template, contextVars, createUuid()), point)
  // 刚添加的设备已经选中，用“复制到其他设备”选择其余设备和排列方式。
  if (isAddingMore) isDeviceCopyVisible.value = true
}

const detachDevices = () => {
  try {
    const replacements = new Map()
    for (const node of editorStore.selectedNodes) {
      if (node.component !== TEMPLATE_COMPONENT) continue
      const template = getCachedTemplate(node.templateId)
      if (!template) throw new Error(`${node.name}的模板不可用`)
      replacements.set(node.id, detachDevice(node, template))
    }
    if (!editorStore.editorActions.expandNodes(replacements)) throw new Error('设备已锁定，请先解锁')
    Message.success(`已解除 ${replacements.size} 台设备的关联，以后修改模板不会影响它们`)
  } catch (error) {
    Message.warning(`没有解除关联：${error.message}`)
  }
}

const showLockedNodesKept = (keptCount, removedCount, action) => {
  const verb = action === 'cut' ? '剪切' : '删除'
  Message.warning({
    id: 'locked-nodes-kept',
    content: removedCount
      ? `有 ${keptCount} 个图元已锁定，没有${verb}`
      : `图元已锁定，请先解锁再${verb}`,
  })
}

// 弹窗关闭后仍可能留在页面中，只有显示出来的才算打开。
const hasOpenDialog = () =>
  [...document.querySelectorAll('.arco-modal-wrapper')].some(
    (dialog) => dialog.getClientRects().length > 0,
  )

const handleContextMenuAction = (action) => {
  const actions = editorStore.editorActions
  const actionMap = {
    'pan-selection': actions.panToSelection,
    'zoom-selection': actions.zoomToSelection,
    copy: actions.copySelection,
    cut: actions.cutSelection,
    paste: actions.pasteSelection,
    duplicate: actions.duplicateSelection,
    'copy-to-devices': () => {
      isDeviceCopyVisible.value = true
    },
    'save-template': () => {
      isSaveTemplateVisible.value = true
    },
    'detach-template': detachDevices,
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

const getRouteScreenId = () => {
  const { screenId } = route.query
  return (typeof screenId === 'string' && screenId.trim()) || undefined
}
// 网址始终指向当前画面，刷新或分享链接时能回到同一画面。
const syncRouteScreenId = () => {
  // 还没有打开画面时保留网址，刷新后可以再次尝试。
  if (!editorStore.canEdit) return
  const { screenId } = documentMeta.value
  if (route.query.screenId !== screenId) {
    void router.replace({ query: { ...route.query, screenId } })
  }
}

watch(() => [documentMeta.value.screenId, editorStore.canEdit], syncRouteScreenId)
// 删除最后一个画面后，网址不能继续指向它。
watch(() => editorStore.openProblem?.reason, (reason) => {
  if (reason === 'empty' && getRouteScreenId()) void router.replace({ query: {} })
})
watch(() => route.query.screenId, async () => {
  if (!engine || route.name !== 'home') return
  const screenId = getRouteScreenId()
  // 打开失败后网址改回当前画面时不用再打开，否则会清除失败提示。
  if (editorStore.canEdit && screenId === documentMeta.value.screenId) return
  if (screenId) await editorStore.openScreen(screenId)
  // 画面不存在或当前画面无法保存时，实际画面与网址不同，需要改回来。
  syncRouteScreenId()
})

// 草稿仍在，但提醒用户修改还没有生效。
const warnBeforeUnload = (event) => {
  if (editorStore.isDirty) event.preventDefault()
}
const presence = createEditingPresence(
  () => (editorStore.hasDocument ? documentMeta.value.screenId : ''),
  () =>
    Message.warning({
      id: 'edited-elsewhere',
      content: '其他标签页也打开了这个画面。请只在一个标签页中修改，否则未保存的修改会互相替换',
      duration: 8000,
    }),
)
watch(
  () => editorStore.canEdit && documentMeta.value.screenId,
  (screenId) => {
    if (screenId) presence.announce()
  },
)

onMounted(() => {
  window.addEventListener('beforeunload', warnBeforeUnload)
  engine = new EditorEngine(engineMount.value, {
    onSelectionChange: editorStore.applySelection,
    onLayerChange: editorStore.applyLayers,
    onNodesChange: editorStore.applyNodes,
    onHistoryChange: editorStore.applyHistory,
    onActionTargetsRemoved: editorStore.applyRemovedActionTargets,
    onLockedNodesKept: showLockedNodesKept,
    onClipboardChange: editorStore.applyClipboard,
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
    isShortcutBlocked: () => !editorStore.canEdit || hasOpenDialog(),
  })
  engineManager.setEditor(engine)
  engine.setViewport(0, 0, 1)
  void editorStore.openScreen(getRouteScreenId())
  resizeObserver = new ResizeObserver(([entry]) => {
    viewportSize.width = entry.contentRect.width
    viewportSize.height = entry.contentRect.height
  })
  resizeObserver.observe(canvasContainer.value)
})

onUnmounted(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  presence.dispose()
  editorStore.closeDocument()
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
.document-notices {
  position: absolute;
  top: 32px;
  left: 50%;
  z-index: 30;
  width: min(640px, calc(100% - 64px));
  transform: translateX(-50%);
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
