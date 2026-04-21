import { ref, readonly, computed } from 'vue'
import { defineStore } from 'pinia'
import { getUUID } from '@/utils'
import { useEditorHistoryStore } from '@/store/modules/useEditorHistory'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import {
  AddNodeCommand,
  RemoveNodeCommand,
  UpdateNodeCommand,
  DuplicateNodeCommand,
  ChangeNodeLayerCommand,
} from '@/views/editor/commands/NodeCommands'

// 常量定义
const DEFAULT_NODE_PROPS = {
  rotation: 0,
  opacity: 1,
  scaleX: 1,
  scaleY: 1,
  properties: { visible: true },
  actions: [],
  animates: [],
}

const DEFAULT_POSITION = { x: 100, y: 100 }
const DUPLICATE_OFFSET = { x: 20, y: 20 }

const mergeDefaultStyleProps = (element, themeSettings) => {
  const nextElement = { ...element }

  if (Object.prototype.hasOwnProperty.call(element, 'fill')) {
    nextElement.fill = themeSettings.defaultFill
  }

  if (Object.prototype.hasOwnProperty.call(element, 'stroke')) {
    nextElement.stroke = themeSettings.defaultStroke
  }

  if (Object.prototype.hasOwnProperty.call(element, 'strokeWidth')) {
    nextElement.strokeWidth = themeSettings.defaultStrokeWidth
  }

  return nextElement
}

const EXAMPLE_NODES = [
  {
    id: 'node1',
    component: 'konva-rect',
    name: 'Rectangle',
    x: 50,
    y: 50,
    width: 100,
    height: 100,
    fill: '#00f',
    stroke: '#000',
    strokeWidth: 2,
    ...DEFAULT_NODE_PROPS,
  },
  {
    id: 'node2',
    component: 'konva-circle',
    name: 'Circle',
    x: 850,
    y: 950,
    radius: 70,
    fill: '#00f',
    stroke: '#000',
    strokeWidth: 2,
    ...DEFAULT_NODE_PROPS,
  },
]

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

export const useEditorNodesStore = defineStore('editor-nodes', () => {
  const nodes = ref([...EXAMPLE_NODES])

  const historyStore = useEditorHistoryStore()
  const settingsStore = useEditorSettingsStore()

  // 基础查询
  const findNode = (id) => nodes.value.find((n) => n.id === id)
  const findNodeIndex = (id) => nodes.value.findIndex((n) => n.id === id)

  // 计算属性
  const nodeCount = computed(() => nodes.value.length)
  const hasNodes = computed(() => nodeCount.value > 0)
  const nodeIds = computed(() => nodes.value.map((n) => n.id))

  // 历史记录状态
  const canUndo = computed(() => commandHistory.canUndo())
  const canRedo = computed(() => commandHistory.canRedo())
  const historyInfo = computed(() => commandHistory.getHistoryInfo())
  const hasUnsavedChanges = computed(() => commandHistory.hasUnsavedChanges())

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

  const restoreNode = (nodeData) => {
    nodes.value.push(nodeData)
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

  const updateNodeWithHistory = (id, newProps) => {
    const command = new UpdateNodeCommand(commandManager, id, newProps)
    historyStore.executeCommand(command)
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

  return {
    // 状态
    nodeList: readonly(nodes),
    nodeCount,
    hasNodes,
    nodeIds,

    // 基础操作
    createNode,
    addNode,
    updateNode,
    removeNode,
    findNode,
    getNode: findNode, // 兼容性别名
    clearAllNodes,
    importNodes,

    // 图层操作
    changeNodeLayer,
    duplicateNode,

    // 历史记录操作
    addNodeWithHistory,
    updateNodeWithHistory,
    removeNodeWithHistory,
    duplicateNodeWithHistory,
    changeNodeLayerWithHistory,
  }
})
