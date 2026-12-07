import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { useRouter } from 'vue-router'
import { engineManager } from '@/core/engineManager'
import type { BoardDocument, BoardNode, LayerItem, ViewportState } from '@/core/types'
import {
  createBoardDocument,
  createDefaultDocumentMeta,
  DEFAULT_CANVAS_STATE,
  DEFAULT_THEME_SETTINGS,
  normalizeBoardDocument,
  saveBoardDocumentToRegistry,
} from '@/utils/boardDocuments'

export const useEditorStore = defineStore('editor', () => {
  const documentMeta = reactive(createDefaultDocumentMeta())
  const canvasState = reactive({ ...DEFAULT_CANVAS_STATE })
  const themeSettings = reactive({ ...DEFAULT_THEME_SETTINGS })
  const sidebarSettings = reactive({ canvasSettingVisible: false })

  const selectedIds = ref<string[]>([])
  const activeNodeForm = ref<BoardNode | null>(null)
  const layerTree = shallowRef<LayerItem[]>([])
  const nodeList = shallowRef<BoardNode[]>([])
  const canUndo = ref(false)
  const canRedo = ref(false)
  const hasClipboard = ref(false)
  const editViewport = ref<ViewportState>({ x: 0, y: 0, scale: 1 })
  const editDomWidgets = shallowRef<BoardNode[]>([])

  const firstId = computed(() => selectedIds.value[0])
  const selectionCount = computed(() => selectedIds.value.length)
  const isEmpty = computed(() => selectionCount.value === 0)
  const selectedNodes = computed(() =>
    selectedIds.value
      .map((id) => nodeList.value.find((node) => node.id === id))
      .filter((node): node is BoardNode => Boolean(node)),
  )
  const currentScalePercent = computed(() => Math.round(editViewport.value.scale * 100))
  const editorState = computed(() => ({
    hasSelection: selectionCount.value > 0,
    selectionCount: selectionCount.value,
    canAlignSelection: selectionCount.value > 1,
    canDistributeSelection: selectionCount.value > 2,
    hasClipboard: hasClipboard.value,
    canGroup: selectionCount.value > 1,
    canUngroup: selectedNodes.value.some((node) => Boolean(node.groupId)),
  }))

  const applyDocumentState = (document: BoardDocument) => {
    Object.assign(documentMeta, document.meta)
    Object.assign(canvasState, document.settings.canvasState)
    Object.assign(themeSettings, document.settings.themeSettings)
  }

  const loadDocument = (rawDocument: unknown) => {
    const document = normalizeBoardDocument(rawDocument)
    applyDocumentState(document)
    engineManager.getEditor()?.loadDocument(document)
    return document
  }

  const exportDocument = () => {
    return (
      engineManager.getEditor()?.exportDocument() ??
      createBoardDocument({ meta: documentMeta, nodes: nodeList.value, canvasState, themeSettings })
    )
  }

  const saveDocument = () => {
    const document = exportDocument()
    saveBoardDocumentToRegistry(document)
    return document
  }

  const importDocument = (rawDocument: unknown) => {
    const document = loadDocument(rawDocument)
    saveBoardDocumentToRegistry(document)
    return document
  }

  const router = useRouter()
  const openPreview = () => {
    const boardDocument = saveDocument()
    const target = router.resolve({
      name: 'preview',
      query: { screenId: boardDocument.meta.screenId },
    })
    const link = document.createElement('a')
    link.href = target.href
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const editorActions = {
    undo: () => engineManager.getEditor()?.undo(),
    redo: () => engineManager.getEditor()?.redo(),
    copySelection: () => {
      hasClipboard.value = engineManager.getEditor()?.copySelection() ?? false
      return hasClipboard.value
    },
    pasteSelection: () => engineManager.getEditor()?.pasteSelection(),
    duplicateSelection: () => engineManager.getEditor()?.duplicateSelection(),
    deleteSelection: () => engineManager.getEditor()?.removeSelectedNodes(),
    selectAll: () => engineManager.getEditor()?.selectAllNodes(),
    toggleLockSelection: () => engineManager.getEditor()?.toggleLockSelection(),
    groupSelection: () => engineManager.getEditor()?.groupSelection(),
    ungroupSelection: () => engineManager.getEditor()?.ungroupSelection(),
    moveSelectionForward: () => engineManager.getEditor()?.changeSelectionLayer('up'),
    moveSelectionBackward: () => engineManager.getEditor()?.changeSelectionLayer('down'),
    bringSelectionToFront: () => engineManager.getEditor()?.changeSelectionLayer('top'),
    sendSelectionToBack: () => engineManager.getEditor()?.changeSelectionLayer('bottom'),
    alignSelectionLeft: () => engineManager.getEditor()?.alignSelection('left'),
    alignSelectionRight: () => engineManager.getEditor()?.alignSelection('right'),
    alignSelectionTop: () => engineManager.getEditor()?.alignSelection('top'),
    alignSelectionBottom: () => engineManager.getEditor()?.alignSelection('bottom'),
    alignSelectionCenterHorizontally: () =>
      engineManager.getEditor()?.alignSelection('center-horizontal'),
    alignSelectionCenterVertically: () =>
      engineManager.getEditor()?.alignSelection('center-vertical'),
    distributeSelectionHorizontally: () => engineManager.getEditor()?.distributeSelection('x'),
    distributeSelectionVertically: () => engineManager.getEditor()?.distributeSelection('y'),
    zoomToSelection: () => engineManager.getEditor()?.zoomToSelection(),
    panToSelection: () => engineManager.getEditor()?.panToSelection(),
    clearSelection: () => engineManager.getEditor()?.clearSelection(),
    saveDocument,
    openPreview,
  }

  const canvasControls = {
    zoomIn: () => {
      const viewport = editViewport.value
      engineManager.getEditor()?.setViewport(viewport.x, viewport.y, viewport.scale + 0.1)
    },
    zoomOut: () => {
      const viewport = editViewport.value
      engineManager.getEditor()?.setViewport(viewport.x, viewport.y, viewport.scale - 0.1)
    },
    zoomToFit: () => engineManager.getEditor()?.zoomToFit(),
    zoomToActualSize: () => engineManager.getEditor()?.zoomToActualSize(),
    setScale: (scale: number) => {
      const viewport = editViewport.value
      engineManager.getEditor()?.setViewport(viewport.x, viewport.y, scale)
    },
    panToPosition: (x: number, y: number) => {
      const viewport = editViewport.value
      engineManager.getEditor()?.setViewport(x, y, viewport.scale)
    },
  }

  const findNode = (id: string) => nodeList.value.find((node) => node.id === id)
  const updateNode = (id: string, props: Partial<BoardNode>) =>
    engineManager.getEditor()?.previewNodeProps(id, props)
  const updateNodeWithHistory = (id: string, props: Partial<BoardNode>) =>
    engineManager.getEditor()?.commitNodeProps(id, props)
  const updateNodesWithHistory = (updates: Array<{ id: string; newProps: Partial<BoardNode> }>) =>
    engineManager.getEditor()?.commitNodesWithHistory(
      updates.map(({ id, newProps }) => ({ id, props: newProps })),
    )
  const selectFromLayer = (id: string) => engineManager.getEditor()?.selectNodes([id])
  const addWidget = (schema: BoardNode) => engineManager.getEditor()?.addNode(schema)

  watch([nodeList, documentMeta, canvasState, themeSettings], () => {
    saveBoardDocumentToRegistry(exportDocument())
  }, { deep: true })

  watch(
    [documentMeta, canvasState, themeSettings],
    () => {
      engineManager.getEditor()?.updateDocumentSettings({ meta: documentMeta, canvasState, themeSettings })
    },
    { deep: true },
  )

  return {
    documentMeta,
    canvasState,
    themeSettings,
    sidebarSettings,
    selectedIds,
    activeNodeForm,
    layerTree,
    nodeList,
    canUndo,
    canRedo,
    hasClipboard,
    editViewport,
    editDomWidgets,
    firstId,
    selectionCount,
    isEmpty,
    selectedNodes,
    currentScalePercent,
    editorState,
    editorActions,
    canvasControls,
    loadDocument,
    importDocument,
    exportDocument,
    saveDocument,
    openPreview,
    findNode,
    updateNode,
    updateNodeWithHistory,
    updateNodesWithHistory,
    updateActiveProps: (props: Partial<BoardNode>) => {
      if (firstId.value) updateNode(firstId.value, props)
    },
    selectFromLayer,
    addWidget,
    applySelection: (ids: Set<string>, activeNode: BoardNode | null) => {
      selectedIds.value = [...ids]
      activeNodeForm.value = activeNode
    },
    applyLayers: (layers: LayerItem[]) => {
      layerTree.value = layers
    },
    applyNodes: (nodes: BoardNode[]) => {
      nodeList.value = nodes
    },
    applyHistory: (undo: boolean, redo: boolean) => {
      canUndo.value = undo
      canRedo.value = redo
    },
    applyViewport: (viewport: ViewportState) => {
      editViewport.value = viewport
    },
    applyDomWidgets: (widgets: BoardNode[]) => {
      editDomWidgets.value = widgets
    },
  }
})
