<template>
  <ar-layout class="w-screen h-screen">
    <ar-layout-header class="h-6 bg-gray-100">
      <HeaderPanel></HeaderPanel>
    </ar-layout-header>
    <ar-layout class="overflow-hidden">
      <ar-layout-sider>
        <ComponentPanel></ComponentPanel>
      </ar-layout-sider>
      <ar-layout-content class="overflow-auto bg-gray-50">
        <div
          class="relative bg-gray-50 w-full h-full"
          @drop="handleDrop"
          @dragover="handleDragOver"
          @dragenter="handleDragEnter"
          @dragleave="handleDragLeave"
          :class="{ 'drag-over': isDragOver }"
        >
          <konva-stage v-if="isReady" ref="stage" :config="stageConfig">
            <konva-layer ref="mainLayer">
              <component
                v-for="(item, index) in nodeList"
                :is="getElementComponent(item.component)"
                :key="item.id"
                :config="item"
                :index="index"
                @click="handleClick"
                @dragend="handleNodeDragEnd"
                @update:config="(newConfig) => updateNode(item.id, newConfig)"
              ></component>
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
import HeaderPanel from './header-panel/HeaderPanel.vue'
import ComponentPanel from './component-panel/ComponentPanel.vue'
import PropertyPanel from './property-panel/PropertyPanel.vue'
import { useNodes } from './config/nodes'

import { ref, onMounted } from 'vue'

// 使用节点管理组合式函数
const { nodeList, addNode, updateNode } = useNodes()

const handleClick = (data) => {
  console.log('节点被点击:', data)
}

const isReady = ref(false)
const isDragOver = ref(false)
const stage = ref(null)

const stageConfig = {
  width: 1920,
  height: 1080,
  draggable: true,
  scaleX: 1,
  scaleY: 1,
}

const getElementComponent = (type) => {
  // 根据类型返回对应的组件, 暂时还不需要改变
  return type
}

// 处理节点拖拽结束事件
const handleNodeDragEnd = (data) => {
  updateNode(data.config.id, {
    x: data.config.x,
    y: data.config.y,
  })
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

    // 获取舞台容器的位置信息
    const stageContainer = event.currentTarget
    const rect = stageContainer.getBoundingClientRect()

    // 计算相对于舞台的坐标
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    // 考虑舞台的缩放和偏移
    const stageInstance = stage.value?.getStage()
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

onMounted(() => {
  isReady.value = true
})
</script>

<style scoped>
.drag-over {
  background-color: rgba(59, 130, 246, 0.1);
  border: 2px dashed #3b82f6;
  position: relative;
}

.drag-over::after {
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
}
</style>
