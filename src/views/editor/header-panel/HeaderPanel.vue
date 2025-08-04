<template>
  <div class="w-full">
    <ar-dropdown @select="handleSelect" position="br" trigger="click">
      <div>文件1</div>
      <template #content>
        <ar-doption value="export-json">导出JSON</ar-doption>
      </template>
    </ar-dropdown>
  </div>
</template>

<script setup>
import { useNodes } from '../config/nodes'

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
  }
}
</script>
