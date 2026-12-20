<template>
  <div class="left-panel h-full flex flex-col">
    <ar-tabs v-model:active-key="activeTab" size="small">
      <ar-tab-pane key="components" title="组件" />
      <ar-tab-pane key="layers" title="图层" />
    </ar-tabs>
    <!-- 素材列表保留展开和搜索状态；图层列表只在打开时更新。 -->
    <div v-show="activeTab === 'components'" class="flex-1 min-h-0 overflow-y-auto">
      <ComponentPanel />
    </div>
    <div v-if="activeTab === 'layers'" class="flex-1 min-h-0">
      <LayerPanel />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import ComponentPanel from './ComponentPanel.vue'
import LayerPanel from './LayerPanel.vue'

const activeTab = ref('components')
</script>

<style scoped>
.left-panel :deep(.arco-tabs-content) {
  display: none;
}
</style>
