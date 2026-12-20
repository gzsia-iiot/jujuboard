<template>
  <div class="w-1/2 flex items-center">
    <ar-dropdown @select="handleSelect" position="br" trigger="hover">
      <ar-button size="small" type="text">
        <div class="text-gray-600">
          <ar-text>文件<IconDown class="ml-1" /> </ar-text>
        </div>
      </ar-button>
      <template #content>
        <ar-doption value="export-json" class="w-36" :disabled="!editorStore.hasDocument">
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
        <ar-doption value="save-as" :disabled="!editorStore.canEdit">另存为新画面</ar-doption>
        <ar-doption value="discard" :disabled="!editorStore.canEdit || !editorStore.isDirty">
          放弃未保存的修改
        </ar-doption>
      </template>
    </ar-dropdown>
    <ar-button size="small" type="text" title="切换画面" @click="editorStore.isScreenListVisible = true">
      <span class="max-w-60 truncate text-gray-600">{{
        editorStore.hasDocument ? editorStore.documentMeta.title : '选择画面'
      }}</span>
      <IconDown class="ml-1 text-gray-600" />
    </ar-button>
    <SaveAsDialog v-model:visible="editorStore.isSaveAsVisible" />
    <SaveConflictDialog />
    <ScreenListDialog v-model:visible="editorStore.isScreenListVisible" />
    <ImportFileJSON v-model:visible="jsonUploadVisible" :import-json="handleImportJSON" />
    <ImportConflictDialog :conflict="importConflict" @choose="handleConflictChoice" />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { IconDown, IconUp, IconDownload, IconImport } from '@arco-design/web-vue/es/icon'
import ImportConflictDialog from './ImportConflictDialog.vue'
import ImportFileJSON from './ImportFileJSON.vue'
import SaveAsDialog from './SaveAsDialog.vue'
import SaveConflictDialog from './SaveConflictDialog.vue'
import { confirmDiscard } from './confirmDiscard'
import ScreenListDialog from './ScreenListDialog.vue'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { getBoardDocumentSchema } from '@/utils/boardDocuments'

const editorStore = useEditorStore()
const boardDocumentSchema = getBoardDocumentSchema()

const createCurrentBoardDocument = () => editorStore.exportDocument()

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
  } else if (value === 'save-as') {
    editorStore.isSaveAsVisible = true
  } else if (value === 'discard') {
    confirmDiscard()
  }
}

const jsonUploadVisible = ref(false)
const importConflict = ref(null)
let resolveConflict = null
const askConflict = (conflict) =>
  new Promise((resolve) => {
    importConflict.value = conflict
    resolveConflict = resolve
  })
const handleConflictChoice = (choice) => {
  importConflict.value = null
  resolveConflict?.(choice)
  resolveConflict = null
}

// 替换已有画面时返回 draft：导入的内容还没有生效，不能提示为成功。
const handleImportJSON = async (json) => {
  const conflict = await editorStore.getImportConflict(json)
  const choice = conflict ? await askConflict(conflict) : 'replace'
  if (choice === 'cancel') return 'cancelled'
  await editorStore.importDocument(json, { asNew: choice === 'new' })

  console.info('Imported board document', {
    schema: boardDocumentSchema.shape,
    version: boardDocumentSchema.version,
    screenId: editorStore.documentMeta.screenId,
  })
  return editorStore.isDirty ? 'draft' : 'saved'
}
</script>

<style scoped>
.arco-dropdown-open .arco-icon-down {
  transform: rotate(180deg);
  transition: all 0.3s;
}
</style>
