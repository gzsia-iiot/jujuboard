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
            <img :src="element.url" class="w-9 h-9 object-contain" />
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

const activeCategoryKeys = ref(['public'])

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
</style>
