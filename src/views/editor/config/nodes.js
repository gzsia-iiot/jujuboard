import { ref } from 'vue'
import { useImage } from 'vue-konva'
import { getUUID } from '@/utils'

const exampleNodes = [
  {
    id: 'node1',
    component: 'konva-rect', // 渲染类型
    name: 'Rectangle', // 节点名称
    x: 50,
    y: 50,
    width: 100,
    height: 100,
    fill: '#00f',
    stroke: '#000',
    strokeWidth: 2,
    rotation: 0,
    opacity: 1,
    properties: {
      visible: true,
    },
    actions: [],
    animates: [],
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
    rotation: 0,
    opacity: 1,
    properties: {
      visible: true,
    },
    actions: [],
    animates: [],
  },
]

const nodeList = ref([...exampleNodes])

const createNode = (element, position = { x: 100, y: 100 }) => {
  const node = {
    ...element,
    id: getUUID(),
    component: element.component,
    image: element.url,
    type: element.type,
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
  if (element.component === 'konva-image') {
    const [image] = useImage(element.url)
    node.image = image
  }

  //TODO 根据组件类型设置特定属性

  return node
}

const addNode = (element, position) => {
  const newNode = createNode(element, position)
  nodeList.value.push(newNode)
  return newNode
}
export function useNodes() {
  return {
    nodeList,
    createNode,
    addNode,
  }
}
