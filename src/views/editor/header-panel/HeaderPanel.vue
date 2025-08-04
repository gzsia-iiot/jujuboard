<template>
  <div class="w-full h-full flex justify-between items-center px-2 bg-gray-50">
    <div class="w-1/2">
      <ar-dropdown @select="handleSelect" position="br" trigger="hover">
        <ar-button size="small" type="text">
          <div class="text-gray-600">
            <ar-text>文件<IconDown class="ml-1" /> </ar-text>
          </div>
        </ar-button>
        <template #content>
          <ar-doption value="export-json" class="w-36">
            <template #icon>
              <IconDownload />
            </template>
            导出</ar-doption
          >
          <ar-doption value="import-json">
            <template #icon>
              <IconImport />
            </template>
            导入
          </ar-doption>
        </template>
      </ar-dropdown>
    </div>
    <div></div>
    <ImportFileJSON v-model:visible="jsonUploadVisible" @change="handleImportJSON" />
  </div>
</template>

<script setup>
import { useNodes } from '../config/nodes'
import { IconDown, IconUp, IconDownload, IconImport } from '@arco-design/web-vue/es/icon'
import ImportFileJSON from './components/ImportFileJSON.vue'

const { nodeList } = useNodes()

const handleSelect = (value) => {
  if (value === 'export-json') {
    const json = JSON.stringify(nodeList.value, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)

    const a = document.createElement('a')
    a.href = url
    a.download = 'nodes.json'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  } else if (value === 'import-json') {
    jsonUploadVisible.value = true
  }
}

const jsonUploadVisible = ref(false)
const handleImportJSON = (json) => {
  if (json && Array.isArray(json)) {
    nodeList.value = json
  } else {
    console.error('导入的 JSON 数据格式不正确')
  }
}
</script>

<style scoped>
.arco-dropdown-open .arco-icon-down {
  transform: rotate(180deg);
  transition: all 0.3s;
}
</style>
