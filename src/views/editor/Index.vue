<template>
  <ar-layout class="w-screen h-screen">
    <ar-layout-header class="h-8">
      <HeaderPanel></HeaderPanel>
    </ar-layout-header>
    <ar-layout class="overflow-hidden">
      <ar-layout-sider>
        <ComponentPanel></ComponentPanel>
      </ar-layout-sider>
      <ar-layout-content class="bg-gray-100 relative">
        <div class="toolbar absolute top-1 left-1 right-1 h-10 bg-white rounded z-50">
          <ToolBar
            :getStage="getStage"
            :getMainLayer="getMainLayer"
            v-model:scale="scale"
          ></ToolBar>
        </div>
        <div
          class="w-full h-full overflow-auto"
          @drop="handleDrop"
          @dragover="handleDragOver"
          @dragenter="handleDragEnter"
          @dragleave="handleDragLeave"
          :class="{ 'drag-over': isDragOver }"
        >
          <konva-stage
            v-if="isReady"
            ref="stage"
            :config="stageConfig"
            @click="handleStageClick"
            @wheel="handleWheel"
          >
            <konva-layer ref="mainLayer">
              <component
                v-for="(item, index) in nodeList"
                :is="getElementComponent(item.component)"
                :key="item.id"
                :config="item"
                :index="index"
                @click="handleNodeClick"
                @dragstart="handleNodeDragstart"
                @dragend="handleNodeDragend"
              ></component>
            </konva-layer>

            <konva-layer>
              <Transformer
                :selectedNodeIds="selectedNodeIds"
                :getStage="getStage"
                :getMainLayer="getMainLayer"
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
import { ref, onMounted, computed, watch, nextTick, useTemplateRef } from 'vue'
import HeaderPanel from './header-panel/HeaderPanel.vue'
import ComponentPanel from './component-panel/ComponentPanel.vue'
import PropertyPanel from './property-panel/PropertyPanel.vue'
import { useNodes } from './config/nodes'
import Transformer from './components/Transformer.vue'
import ToolBar from './components/ToolBar.vue'

// 使用节点管理组合式函数
const { nodeList, addNode, updateNode } = useNodes()

const isReady = ref(false)
const isDragOver = ref(false)
const stage = ref(null)

// 主要图层
const stageRef = useTemplateRef('stage')
const mainLayerRef = useTemplateRef('mainLayer')

const getStage = () => {
  return stageRef.value?.getNode()
}
const getMainLayer = () => {
  return mainLayerRef.value?.getNode()
}

const currentTool = ref('select') // 当前工具，默认为选择工具

const isSelectMode = computed(() => currentTool.value === 'select')

const isSelecting = ref(false) // 是否正在选择
const stageConfig = {
  width: 1920,
  height: 1080,
  draggable: false,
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

const getElementComponent = (type) => {
  // 根据类型返回对应的组件, 暂时还不需要改变
  return type
}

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

const handleNodeDragstart = (e) => {
  // 如果当前工具是选择工具，则允许拖拽
  // if (isSelectMode.value) {
  //   e.target.draggable(true)
  // } else {
  //   e.target.draggable(false)
  // }
}
const handleNodeDragend = (e) => {
  // 统一由 transformer 处理拖拽结束事件
  // console.log('handleNodeDragend', e)
  // updateNode(e.target.id(), {
  //   x: e.target.x(),
  //   y: e.target.y(),
  // })
}
const handleStageDragend = (e) => {
  console.log('handleStageDragend', e)
}

const scale = ref(1)
const minScale = 0.2
const maxScale = 10

const handleWheel = (e) => {
  e.evt.preventDefault()
  if (!e.evt.ctrlKey) {
    return
  }
  const stage = getStage()
  let oldScale = stage.scaleX()
  let pointer = stage.getPointerPosition()
  if (!pointer) return

  let mousePointTo = {
    x: (pointer.x - stage.x()) / oldScale,
    y: (pointer.y - stage.y()) / oldScale,
  }
  let direction = e.evt.deltaY < 0 ? 1 : -1
  let scaleBy = 1.05
  let newScale = direction > 0 ? oldScale * scaleBy : oldScale / scaleBy

  if (newScale < minScale || newScale > maxScale) {
    return
  }

  stage.scale({ x: newScale, y: newScale })
  let newPos = {
    x: pointer.x - mousePointTo.x * newScale,
    y: pointer.y - mousePointTo.y * newScale,
  }
  stage.position(newPos)
  scale.value = newScale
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
