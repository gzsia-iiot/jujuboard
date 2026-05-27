import { ref, readonly, computed } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import { getUUID } from '@/utils'
import { useEditorHistoryStore } from '@/store/modules/useEditorHistory'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import {
  AddNodeCommand,
  RestoreNodesCommand,
  RemoveNodeCommand,
  RemoveNodesCommand,
  UpdateNodeCommand,
  UpdateNodesCommand,
  DuplicateNodeCommand,
  ChangeNodeLayerCommand,
} from '@/views/editor/commands/NodeCommands'

// 常量定义
const DEFAULT_NODE_PROPS = {
  rotation: 0,
  opacity: 1,
  scaleX: 1,
  scaleY: 1,
  locked: false,
  properties: { visible: true },
  events: [],
  actions: [],
  animates: [],
}

const DEFAULT_POSITION = { x: 100, y: 100 }
const DUPLICATE_OFFSET = { x: 20, y: 20 }

const DEFAULT_STYLE_CATEGORIES = new Set(['基础图形'])
const DEFAULT_STROKE_COMPONENTS = new Set([
  'arc-line',
  'arc-tags',
  'arc-iframe',
  'arc-modal-iframe',
])

const mergeDefaultStyleProps = (element, themeSettings) => {
  const nextElement = { ...element }
  const useDefaultShapeStyles = DEFAULT_STYLE_CATEGORIES.has(element.category)
  const useDefaultStroke = useDefaultShapeStyles || DEFAULT_STROKE_COMPONENTS.has(element.component)

  if (!useDefaultShapeStyles && !useDefaultStroke) {
    return nextElement
  }

  if (useDefaultShapeStyles && Object.prototype.hasOwnProperty.call(element, 'fill')) {
    nextElement.fill = themeSettings.defaultFill
  }

  if (useDefaultStroke && Object.prototype.hasOwnProperty.call(element, 'stroke')) {
    nextElement.stroke = themeSettings.defaultStroke
  }

  if (useDefaultStroke && Object.prototype.hasOwnProperty.call(element, 'strokeWidth')) {
    nextElement.strokeWidth = themeSettings.defaultStrokeWidth
  }

  return nextElement
}

// 工具函数
const createNodeData = (element, position = DEFAULT_POSITION, themeSettings) => ({
  ...mergeDefaultStyleProps(element, themeSettings),
  id: getUUID(),
  x: position.x,
  y: position.y,
  ...DEFAULT_NODE_PROPS,
})

const calculateNewLayerIndex = (currentIndex, direction, maxIndex) => {
  const actions = {
    up: () => Math.min(currentIndex + 1, maxIndex),
    down: () => Math.max(currentIndex - 1, 0),
    top: () => maxIndex,
    bottom: () => 0,
  }
  return actions[direction]?.() ?? currentIndex
}

/**
 * 节点领域 store。
 * 负责节点数据、节点级增删改查，以及对外暴露统一的历史代理入口。
 * 不负责画布视口、编辑器布局状态和历史栈内部管理细节。
 */
export const useEditorNodesStore = defineStore('editor-nodes', () => {
  const nodes = ref([])

  const historyStore = useEditorHistoryStore()
  const settingsStore = useEditorSettingsStore()
  const { canUndo, canRedo, hasUnsavedChanges, historyInfo } = storeToRefs(historyStore)

  // 基础查询
  const findNode = (id) => nodes.value.find((n) => n.id === id)
  const findNodeIndex = (id) => nodes.value.findIndex((n) => n.id === id)
  const isNodeLocked = (nodeOrId) => {
    const node = typeof nodeOrId === 'string' ? findNode(nodeOrId) : nodeOrId
    return Boolean(node?.locked)
  }

  // 计算属性
  const nodeCount = computed(() => nodes.value.length)
  const hasNodes = computed(() => nodeCount.value > 0)
  const nodeIds = computed(() => nodes.value.map((n) => n.id))
  const lockedNodeIds = computed(() =>
    nodes.value.filter((node) => isNodeLocked(node)).map((n) => n.id),
  )
  const unlockedNodeIds = computed(() =>
    nodes.value.filter((node) => !isNodeLocked(node)).map((node) => node.id),
  )

  // 基础节点操作
  const createNode = (element, position) =>
    createNodeData(element, position, settingsStore.themeSettings)

  const addNode = (element, position) => {
    const newNode = createNode(element, position)
    nodes.value.push(newNode)
    return newNode
  }

  const removeNode = (id) => {
    const index = findNodeIndex(id)
    return index > -1 ? nodes.value.splice(index, 1)[0] : null
  }

  const updateNode = (id, newProps) => {
    const node = findNode(id)
    if (node) {
      Object.assign(node, newProps)
    }
    return node
  }

  const moveNodeToIndex = (id, newIndex) => {
    const oldIndex = findNodeIndex(id)
    if (oldIndex > -1 && newIndex >= 0 && newIndex < nodes.value.length) {
      const [node] = nodes.value.splice(oldIndex, 1)
      nodes.value.splice(newIndex, 0, node)
      return true
    }
    return false
  }

  const changeNodeLayer = (id, direction) => {
    const currentIndex = findNodeIndex(id)
    if (currentIndex === -1) return currentIndex

    const newIndex = calculateNewLayerIndex(currentIndex, direction, nodes.value.length - 1)
    if (newIndex !== currentIndex) {
      moveNodeToIndex(id, newIndex)
    }
    return newIndex
  }

  const duplicateNode = (id) => {
    const sourceNode = findNode(id)
    if (!sourceNode) return null

    const duplicatedNode = {
      ...sourceNode,
      id: getUUID(),
      x: sourceNode.x + DUPLICATE_OFFSET.x,
      y: sourceNode.y + DUPLICATE_OFFSET.y,
      name: `${sourceNode.name} Copy`,
    }
    nodes.value.push(duplicatedNode)
    return duplicatedNode
  }

  const restoreNode = (nodeData, index = nodes.value.length) => {
    const safeIndex = Number.isInteger(index)
      ? Math.max(0, Math.min(index, nodes.value.length))
      : nodes.value.length
    nodes.value.splice(safeIndex, 0, nodeData)
    return nodeData
  }

  const clearAllNodes = () => nodes.value.splice(0)

  const importNodes = (nodeDataList) => {
    if (!Array.isArray(nodeDataList)) return

    clearAllNodes()
    nodeDataList.forEach((nodeData) => {
      // 确保每个节点都有唯一的ID
      const importedNode = {
        ...nodeData,
        id: getUUID(),
      }
      nodes.value.push(importedNode)
    })
  }

  // 命令管理器接口
  const commandManager = {
    nodeList: readonly(nodes),
    createNode,
    addNode,
    removeNode,
    updateNode,
    getNode: findNode,
    getNodeIndex: findNodeIndex,
    setNodeIndex: moveNodeToIndex,
    restoreNode,
    duplicateNode,
    changeNodeLayer,
  }

  // 带历史记录的操作
  const addNodeWithHistory = (element, position) => {
    const command = new AddNodeCommand(commandManager, { element, position })
    historyStore.executeCommand(command)
    return command.nodeId
  }

  const removeNodeWithHistory = (id) => {
    const command = new RemoveNodeCommand(commandManager, id)
    historyStore.executeCommand(command)
  }

  const removeNodesWithHistory = (ids = []) => {
    const validIds = [...new Set(ids.filter(Boolean))]
    if (!validIds.length) return

    if (validIds.length === 1) {
      removeNodeWithHistory(validIds[0])
      return
    }

    const command = new RemoveNodesCommand(commandManager, validIds)
    historyStore.executeCommand(command)
  }

  const updateNodeWithHistory = (id, newProps) => {
    const command = new UpdateNodeCommand(commandManager, id, newProps)
    historyStore.executeCommand(command)
  }

  const updateNodesWithHistory = (updates = []) => {
    const validUpdates = updates.filter((item) => item?.id && item?.newProps)
    if (!validUpdates.length) return

    if (validUpdates.length === 1) {
      updateNodeWithHistory(validUpdates[0].id, validUpdates[0].newProps)
      return
    }

    const command = new UpdateNodesCommand(commandManager, validUpdates)
    historyStore.executeCommand(command)
  }

  const restoreNodesWithHistory = (nodeDataList = []) => {
    const validNodeDataList = nodeDataList.filter(Boolean)
    if (!validNodeDataList.length) return []

    const command = new RestoreNodesCommand(commandManager, validNodeDataList)
    historyStore.executeCommand(command)
    return command.restoredIds
  }

  const duplicateNodeWithHistory = (id) => {
    const command = new DuplicateNodeCommand(commandManager, id)
    historyStore.executeCommand(command)
    return command.newNodeId
  }

  const changeNodeLayerWithHistory = (id, direction) => {
    const command = new ChangeNodeLayerCommand(commandManager, id, direction)
    historyStore.executeCommand(command)
  }

  const undo = () => historyStore.undo()

  const redo = () => historyStore.redo()

  const setSavePoint = () => historyStore.setSavePoint()

  const clearHistory = () => historyStore.clearHistory()

  const getHistoryInfo = () => historyStore.getHistoryInfo()

  const getHistory = () => historyStore.getHistory()

  return {
    // 状态
    nodeList: readonly(nodes),
    nodeCount,
    hasNodes,
    nodeIds,
    lockedNodeIds,
    unlockedNodeIds,
    canUndo,
    canRedo,
    hasUnsavedChanges,
    historyInfo,

    // 基础操作
    createNode,
    addNode,
    updateNode,
    removeNode,
    findNode,
    getNode: findNode, // 兼容性别名
    isNodeLocked,
    clearAllNodes,
    importNodes,

    // 图层操作
    changeNodeLayer,
    duplicateNode,

    // 历史记录操作
    addNodeWithHistory,
    updateNodeWithHistory,
    updateNodesWithHistory,
    removeNodeWithHistory,
    removeNodesWithHistory,
    restoreNodesWithHistory,
    duplicateNodeWithHistory,
    changeNodeLayerWithHistory,

    // 统一历史接口
    undo,
    redo,
    setSavePoint,
    clearHistory,
    getHistoryInfo,
    getHistory,
  }
})
