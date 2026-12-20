<template>
  <div class="w-full h-full">
    <div class="px-2 pt-2">
      <ar-input-search
        v-model="searchQuery"
        placeholder="搜索组件..."
        @search="handleSearch"
        @press-enter="handlePressEnter"
        allow-clear
      ></ar-input-search>
    </div>
    <ar-collapse
      v-model:active-key="activeCategoryKeys"
      :bordered="false"
      expand-icon-position="right"
      destroy-on-hide
    >
      <ar-collapse-item key="模板库" :header="`模板库 (${templateStore.items.length})`">
        <TemplateLibrary :query="searchQuery" />
      </ar-collapse-item>
      <ar-collapse-item
        v-for="(items, categoryName) in categoryElements"
        :key="categoryName"
        :header="`${categoryName} (${items.length})`"
      >
        <div class="grid grid-components gap-1">
          <div
            class="hover:bg-white cursor-grab flex flex-col items-center justify-center rounded p-1 transition-all duration-200"
            v-for="element in items"
            :key="element.id"
            draggable="true"
            @dragstart="handleDragStart($event, element)"
            @dragend="handleDragEnd"
            :title="element.name"
          >
            <img v-if="element.icon" :src="element.icon" class="w-7 h-7 object-contain" />
            <div v-else class="shape-preview" :class="getPreviewClass(element)"></div>
            <span class="text-xs text-gray-600 mt-1 text-center w-full truncate">{{
              element.name
            }}</span>
          </div>
        </div>
      </ar-collapse-item>
    </ar-collapse>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useEditorElementsStore } from '@/store/modules/useEditorElements'
import { useTemplateStore } from '@/store/modules/useTemplateStore'
import TemplateLibrary from '../templates/TemplateLibrary.vue'

const elementsStore = useEditorElementsStore()
const templateStore = useTemplateStore()
const { elementsCategoryFilterMap: categoryElements, searchQuery } = storeToRefs(elementsStore)
const { searchElements } = elementsStore

const activeCategoryKeys = ref(['模板库', '基础图形', '连接线', 'SVG 元件', '数据组件', '动态设备'])

const getPreviewClass = (element) => {
  return element.previewType ? `shape-preview-${element.previewType}` : 'shape-preview-default'
}

const handleSearch = (value) => {
  searchElements(value ?? searchQuery.value)
}

const handlePressEnter = () => {
  searchElements(searchQuery.value)
}

const handleDragStart = (event, element) => {
  // 存储拖拽的元素数据
  event.dataTransfer.setData('application/json', JSON.stringify(element))
  event.dataTransfer.effectAllowed = 'copy'

  // 添加拖拽时的视觉反馈
  event.target.style.opacity = '0.5'
}

const handleDragEnd = (event) => {
  // 拖拽结束时的处理
  event.target.style.opacity = '1'
}
</script>

<style scoped>
.grid-components {
  grid-template-columns: repeat(auto-fill, minmax(50px, 1fr));
}

.shape-preview {
  width: 36px;
  height: 36px;
  border: 2px solid rgba(30, 41, 59, 0.8);
}

.shape-preview-default {
  border-radius: 10px;
}

.shape-preview-iframe,
.shape-preview-modal-iframe {
  width: 38px;
  height: 30px;
  border: 1px solid rgba(100, 116, 139, 0.45);
  border-radius: 8px;
  position: relative;
  overflow: hidden;
  background: linear-gradient(180deg, #f8fafc 0%, #e2e8f0 100%);
}

.shape-preview-iframe::before,
.shape-preview-modal-iframe::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 8px;
  background: rgba(15, 23, 42, 0.9);
}

.shape-preview-iframe::after,
.shape-preview-modal-iframe::after {
  content: '';
  position: absolute;
  left: 6px;
  right: 6px;
  top: 12px;
  bottom: 6px;
  border-radius: 5px;
  background: linear-gradient(135deg, rgba(14, 165, 233, 0.28), rgba(59, 130, 246, 0.12));
}

.shape-preview-modal-iframe::after {
  left: 10px;
  right: 10px;
  top: 15px;
  bottom: 9px;
  box-shadow: 0 0 0 999px rgba(15, 23, 42, 0.16);
}
</style>
