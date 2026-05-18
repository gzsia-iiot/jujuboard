<template>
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
    <ImportFileJSON v-model:visible="jsonUploadVisible" @change="handleImportJSON" />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { IconDown, IconUp, IconDownload, IconImport } from '@arco-design/web-vue/es/icon'
import ImportFileJSON from './ImportFileJSON.vue'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'
import {
  createBoardDocument,
  getBoardDocumentSchema,
  normalizeBoardDocument,
  saveBoardDocumentToRegistry,
} from '@/utils/boardDocuments'

const editorStore = useEditorNodesStore()
const settingsStore = useEditorSettingsStore()
const boardDocumentSchema = getBoardDocumentSchema()

const createCurrentBoardDocument = () => {
  return createBoardDocument({
    meta: settingsStore.documentMeta,
    nodes: editorStore.nodeList,
    canvasState: settingsStore.canvasState,
    themeSettings: settingsStore.themeSettings,
  })
}

const handleSelect = (value) => {
  if (value === 'export-json') {
    const boardDocument = createCurrentBoardDocument()
    const json = JSON.stringify(boardDocument, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)

    const a = document.createElement('a')
    a.href = url
    a.download = `${boardDocument.meta.title || boardDocument.meta.screenId || '画面'}.json`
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
  const document = normalizeBoardDocument(json)
  settingsStore.applyBoardDocumentSettings(document)
  editorStore.importNodes(document.nodes)
  saveBoardDocumentToRegistry(document)

  console.info('Imported board document', {
    schema: boardDocumentSchema.shape,
    version: boardDocumentSchema.version,
    screenId: document.meta.screenId,
  })
}
</script>

<style scoped>
.arco-dropdown-open .arco-icon-down {
  transform: rotate(180deg);
  transition: all 0.3s;
}
</style>
