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
            <img v-if="element.url" :src="element.url" class="w-7 h-7 object-contain" />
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

const elementsStore = useEditorElementsStore()
const { elementsCategoryFilterMap: categoryElements, searchQuery } = storeToRefs(elementsStore)
const { searchElements } = elementsStore

const activeCategoryKeys = ref(['基础图形', '连接线', 'SVG 元件', '数据组件'])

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

.shape-preview-rect {
  width: 36px;
  height: 24px;
  border-radius: 8px;
}

.shape-preview-square {
  border-radius: 8px;
  /* background: linear-gradient(135deg, #2dd4bf, #0f766e); */
  border-color: rgba(15, 118, 110, 0.85);
}

.shape-preview-circle {
  border-radius: 999px;
  background: linear-gradient(135deg, #f87171, #dc2626);
  border-color: rgba(127, 29, 29, 0.85);
}

.shape-preview-star {
  clip-path: polygon(
    50% 0%,
    61% 35%,
    98% 35%,
    68% 57%,
    79% 91%,
    50% 70%,
    21% 91%,
    32% 57%,
    2% 35%,
    39% 35%
  );
  background: linear-gradient(135deg, #fbbf24, #d97706);
  border: none;
}

.shape-preview-line {
  width: 36px;
  height: 0;
  border: none;
  border-top: 4px solid #0f172a;
  background: transparent;
}

.shape-preview-arrow {
  width: 36px;
  height: 0;
  border: none;
  background: transparent;
  position: relative;
}

.shape-preview-arrow::before {
  content: '';
  position: absolute;
  left: 0;
  top: -2px;
  width: 26px;
  border-top: 4px solid #0f766e;
}

.shape-preview-arrow::after {
  content: '';
  position: absolute;
  right: 0;
  top: -7px;
  width: 0;
  height: 0;
  border-top: 7px solid transparent;
  border-bottom: 7px solid transparent;
  border-left: 12px solid #0f766e;
}

.shape-preview-polyline {
  width: 36px;
  height: 28px;
  border: none;
  background:
    linear-gradient(135deg, transparent 47%, #7c3aed 47%, #7c3aed 57%, transparent 57%),
    linear-gradient(135deg, transparent 62%, #7c3aed 62%, #7c3aed 72%, transparent 72%),
    linear-gradient(90deg, #7c3aed 0 40%, transparent 40% 100%);
  background-repeat: no-repeat;
  background-size:
    18px 12px,
    18px 18px,
    16px 4px;
  background-position:
    left top 10px,
    right bottom 2px,
    left center;
}

.shape-preview-pipeline {
  width: 36px;
  height: 0;
  border: none;
  border-top: 4px solid #64748b;
  background: transparent;
  position: relative;
}

.shape-preview-pipeline::after {
  content: '';
  position: absolute;
  right: 0;
  top: -7px;
  width: 0;
  height: 0;
  border-top: 5px solid transparent;
  border-bottom: 5px solid transparent;
  border-left: 10px solid #64748b;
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
