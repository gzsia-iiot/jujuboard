import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { engineManager } from '@/core/engineManager'
import type { CanvasSchema, LayerItem, NodeSchema, ViewportState } from '@/core/types'

export const useEditorStore = defineStore('scadaEditor', () => {
  // === 轻量 UI 状态 ===
  const isPreviewing = ref(false)
  const previewSchema = shallowRef<CanvasSchema | null>(null)

  const selectedIds = ref(new Set<string>())
  const activeNodeForm = ref<NodeSchema | null>(null)
  const layerTree = shallowRef<LayerItem[]>([])
  const canUndo = ref(false)
  const canRedo = ref(false)

  // 混合渲染所需：视口状态 + 少量的 DOM 组件列表
  const editViewport = ref<ViewportState>({ x: 0, y: 0, scale: 1 })
  const editDomWidgets = shallowRef<NodeSchema[]>([])

  // === 门面 Actions（供顶部栏、属性栏、图层栏调用） ===
  function undo() {
    engineManager.getEditor()?.undo()
  }
  function redo() {
    engineManager.getEditor()?.redo()
  }
  function deleteSelected() {
    engineManager.getEditor()?.removeSelectedNodes()
  }
  function selectFromLayer(id: string) {
    engineManager.getEditor()?.selectNodes([id])
  }
  function updateActiveProps(props: Partial<NodeSchema>) {
    if (!activeNodeForm.value) return
    Object.assign(activeNodeForm.value, props)
    engineManager.getEditor()?.updateNodeProps(activeNodeForm.value.id, props)
  }
  function addWidget(schema: NodeSchema) {
    engineManager.getEditor()?.addNode(schema)
  }

  // 切换预览：导出真实 Schema 交给独立的 RuntimeEngine 弹窗运行
  function openPreview() {
    const schema = engineManager.getEditor()?.exportSchema()
    if (!schema) return
    previewSchema.value = schema
    isPreviewing.value = true
  }
  function closePreview() {
    isPreviewing.value = false
    previewSchema.value = null
  }

  return {
    isPreviewing,
    previewSchema,
    selectedIds,
    activeNodeForm,
    layerTree,
    canUndo,
    canRedo,
    editViewport,
    editDomWidgets,
    undo,
    redo,
    deleteSelected,
    selectFromLayer,
    updateActiveProps,
    addWidget,
    openPreview,
    closePreview,
  }
})
