<template>
  <ar-layout class="w-screen h-screen">
    <ar-layout-header class="h-6 bg-gray-100">
      <HeaderPanel></HeaderPanel>
    </ar-layout-header>
    <ar-layout class="overflow-hidden">
      <ar-layout-sider>
        <ComponentPanel></ComponentPanel>
      </ar-layout-sider>
      <ar-layout-content class="bg-gray-50">
        <div
          class="bg-gray-50 w-full h-full overflow-auto"
          @drop="handleDrop"
          @dragover="handleDragOver"
          @dragenter="handleDragEnter"
          @dragleave="handleDragLeave"
          :class="{ 'drag-over': isDragOver }"
        >
          <konva-stage
            v-if="isReady"
            ref="stageRef"
            :config="stageConfig"
            @click="handleStageClick"
          >
            <konva-layer ref="mainLayerRef">
              <component
                v-for="(item, index) in nodeList"
                :is="getElementComponent(item.component)"
                :key="item.id"
                :config="item"
                :index="index"
                @click="handleNodeClick"
              ></component>
            </konva-layer>

            <konva-layer ref="transformLayer">
              <konva-transformer
                v-if="hasSelectedNode"
                ref="transformerRef"
                :config="transformerConfig"
                @transformend="handleTransformEnd"
              />
            </konva-layer>
          </konva-stage>
        </div>
      </ar-layout-content>
      <ar-layout-sider>
        <PropertyPanel></PropertyPanel>
      </ar-layout-sider>
    </ar-layout>
  </ar-layout>
</template>

<script setup>
import { ref, onMounted, computed, watch, nextTick } from 'vue'
import HeaderPanel from './header-panel/HeaderPanel.vue'
import ComponentPanel from './component-panel/ComponentPanel.vue'
import PropertyPanel from './property-panel/PropertyPanel.vue'
import { useNodes } from './config/nodes'
import ArcImage from './elements/ArcImage.vue'

// 使用节点管理组合式函数
const { nodeList, addNode, updateNode } = useNodes()

const isReady = ref(false)
const isDragOver = ref(false)
const stage = ref(null)

// 主要图层
const stageRef = ref(null)
const mainLayerRef = ref(null)
const transformerRef = ref(null)

const getStage = () => {
  return stageRef.value?.getNode()
}
const getMainLayer = () => {
  return mainLayerRef.value?.getNode()
}
const getTransformer = () => {
  return transformerRef.value?.getNode()
}

const currentTool = ref('select') // 当前工具，默认为选择工具

const isSelectMode = computed(() => currentTool.value === 'select')

const isSelecting = ref(false) // 是否正在选择
const stageConfig = {
  width: 1920,
  height: 1080,
  draggable: true,
  scaleX: 1,
  scaleY: 1,
}

//  元素点击
const selectedNodeIds = ref([])

const handleNodeClick = (event) => {
  event.cancelBubble = true // 阻止事件冒泡

  const nodeId = event.target.id()
  console.log('handleNodeClick', event.target.id())

  if (!nodeId) return

  if (nodeId) {
    selectedNodeIds.value = [nodeId]
  }
}

const handleStageClick = (event) => {
  console.log(event.target)
  selectedNodeIds.value = []
}

const hasSelectedNode = computed(() => {
  return selectedNodeIds.value.length > 0
})

// 获取选中的节点实例
const getSelectedNodes = () => {
  if (!stageRef.value) return []

  const stageInstance = stageRef.value.getStage()
  const mainLayer = mainLayerRef.value.getNode()

  return selectedNodeIds.value
    .map((id) => {
      return mainLayer.findOne(`#${id}`)
    })
    .filter(Boolean)
}

const setTransformerNodes = () => {
  const transformer = transformerRef.value.getNode()
  if (!transformer) return

  transformer.nodes(getSelectedNodes())
}
watch(
  selectedNodeIds,
  async (val) => {
    await nextTick()
    if (transformerRef.value) {
      setTransformerNodes()
    }
  },
  { deep: true },
)

const getElementComponent = (type) => {
  // 根据类型返回对应的组件, 暂时还不需要改变
  return type
}

// // 处理节点拖拽结束事件
// const handleNodeDragEnd = (data) => {
//   updateNode(data.config.id, {
//     x: data.config.x,
//     y: data.config.y,
//   })
// }

// 拖拽处理函数
const handleDragOver = (event) => {
  event.preventDefault()
  event.dataTransfer.dropEffect = 'copy'
}

const handleDragEnter = (event) => {
  event.preventDefault()
  isDragOver.value = true
}

const handleDragLeave = (event) => {
  // 只有当鼠标真正离开容器时才取消高亮
  if (!event.currentTarget.contains(event.relatedTarget)) {
    isDragOver.value = false
  }
}

const handleDrop = (event) => {
  event.preventDefault()
  isDragOver.value = false

  try {
    // 获取拖拽的元素数据
    const elementData = JSON.parse(event.dataTransfer.getData('application/json'))

    // 考虑舞台的缩放和偏移
    const stageInstance = getStage()

    // 获取舞台容器的位置信息
    // const stageContainer = event.currentTarget
    const stageContainer = stageInstance?.container()
    const rect = stageContainer.getBoundingClientRect()

    // 计算相对于舞台的坐标
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    if (stageInstance) {
      const stagePos = stageInstance.position()
      const stageScale = stageInstance.scale()

      const adjustedX = (x - stagePos.x) / stageScale.x
      const adjustedY = (y - stagePos.y) / stageScale.y

      // 添加新节点到画布
      addNode(elementData, { x: adjustedX, y: adjustedY })
    } else {
      // 如果无法获取舞台实例，使用原始坐标
      addNode(elementData, { x, y })
    }
  } catch (error) {
    console.error('拖放处理失败:', error)
  }
}

// transformer配置
const transformerConfig = {
  anchorStroke: '#81C784',
  anchorSize: 8,
  padding: 6,
  anchorCornerRadius: 2,
  borderStroke: '#81C784',
  ignoreStroke: true, //不会缩放线的宽度
  shouldOverdrawWholeArea: true, // 覆盖在图形上，以响应事件
  enabledAnchors: [
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
    'middle-left',
    'middle-right',
    'top-center',
    'bottom-center',
  ],
  rotateEnabled: true,
  boundBoxFunc: (oldBox, newBox) => {
    // 限制变换后的边界框大小
    if (newBox.width < 20 || newBox.height < 20) {
      return oldBox // 如果新框太小，返回旧框
    }
    return newBox // 否则返回新框
  },
}

// 处理变换结束事件
const handleTransformEnd = (e) => {
  const tr = getTransformer()
  tr?.nodes().forEach((node) => {
    const element = node.getAttrs()
    console.log(element)
    updateNode(node.id(), element)
  })
}

onMounted(() => {
  isReady.value = true
})
</script>

<style scoped>
.drag-over {
  /* background-color: rgba(59, 130, 246, 0.1); */
  /* position: relative; */
  border: 1px solid #3b82f6;
}

/* .drag-over::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  font-size: 18px;
  font-weight: 600;
  pointer-events: none;
  z-index: 1000;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.1);
  backdrop-filter: blur(10px);
} */
</style>
