import { ref } from 'vue'
import nodes from '../config/nodes'

// 节点列表
const nodeList = ref([...nodes])

// 生成唯一ID
const generateNodeId = () => {
  return `node_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
}

// 创建新节点
const createNode = (element, position = { x: 100, y: 100 }) => {
  const newNode = {
    id: generateNodeId(),
    type: element.component, // 使用element的component作为type
    name: element.name,
    x: position.x,
    y: position.y,
    rotation: 0,
    opacity: 1,
    scaleX: 1,
    scaleY: 1,
    properties: {
      visible: true,
      src: element.url, // 图片源
    },
    actions: [],
    animates: [],
  }

  // 根据组件类型设置特定属性
  if (element.component === 'konva-image') {
    // 对于图片，设置合理的默认尺寸
    const maxWidth = 300
    const maxHeight = 300
    let width = element.width || 100
    let height = element.height || 100

    // 保持宽高比的同时限制最大尺寸
    if (width > maxWidth || height > maxHeight) {
      const ratio = Math.min(maxWidth / width, maxHeight / height)
      width = width * ratio
      height = height * ratio
    }

    newNode.width = width
    newNode.height = height
    newNode.image = element.url
  } else if (element.component === 'konva-rect') {
    newNode.width = Math.min(element.width || 100, 200)
    newNode.height = Math.min(element.height || 100, 200)
    newNode.fill = '#ffffff'
    newNode.stroke = '#000000'
    newNode.strokeWidth = 1
  } else if (element.component === 'konva-circle') {
    const size = Math.min(element.width || 100, element.height || 100, 200)
    newNode.radius = size / 2
    newNode.fill = '#ffffff'
    newNode.stroke = '#000000'
    newNode.strokeWidth = 1
  }

  return newNode
}

// 添加节点到画布
const addNode = (element, position) => {
  const newNode = createNode(element, position)
  nodeList.value.push(newNode)
  return newNode
}

// 删除节点
const removeNode = (nodeId) => {
  const index = nodeList.value.findIndex((node) => node.id === nodeId)
  if (index > -1) {
    nodeList.value.splice(index, 1)
  }
}

// 更新节点
const updateNode = (nodeId, updates) => {
  const node = nodeList.value.find((node) => node.id === nodeId)
  if (node) {
    Object.assign(node, updates)
  }
}

// 获取节点
const getNode = (nodeId) => {
  return nodeList.value.find((node) => node.id === nodeId)
}

// 清空所有节点
const clearNodes = () => {
  nodeList.value = []
}

export function useNodes() {
  return {
    nodeList,
    addNode,
    removeNode,
    updateNode,
    getNode,
    clearNodes,
    createNode,
  }
}
