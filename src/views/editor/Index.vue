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
        <div class="relative bg-gray-50">
          <konva-stage v-if="isReady" ref="stage" :config="stageConfig">
            <konva-layer ref="mainLayer">
              <component
                v-for="(item, index) in nodes"
                :is="getElementComponent(item.type)"
                :key="index"
                :config="item"
                :index="index"
                @click="handleClick"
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
import nodes from './config/node'

import { ref, onMounted } from 'vue'
const handleClick = () => {
  alert('按钮被点击了！')
}

const isReady = ref(false)

const stageConfig = {
  width: 1920,
  height: 1080,
  draggable: true,
  scaleX: 1,
  scaleY: 1,
}

const getElementComponent = (type) => {
  return type
}
onMounted(() => {
  isReady.value = true
})
</script>
