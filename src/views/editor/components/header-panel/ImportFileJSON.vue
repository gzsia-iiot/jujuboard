<template>
  <ar-modal v-model:visible="visible" title="文件导入" :footer="false" width="666px">
    <div class="px-4 pb-4">
      <ar-alert> 导入将替换当前内容。请使用完整的 board document JSON 文件。 </ar-alert>
      <div class="mt-4 min-h-[110px]">
        <ar-upload
          :custom-request="handleCustomRequest"
          :show-file-list="false"
          accept=".json"
          @before-upload="beforeUpload"
        />
      </div>
    </div>
  </ar-modal>
</template>
<script setup>
import { Message } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'

const visible = defineModel('visible', { default: false })

const emits = defineEmits(['change'])

const beforeUpload = async (file) => {
  const isJson = file.type === 'application/json'
  if (!isJson) {
    Message.error('只能上传 JSON 类型的文件！')
  }
  return isJson
}

const handleCustomRequest = (options) => {
  const { onProgress, onError, onSuccess, fileItem, name } = options
  const reader = new FileReader()
  reader.onload = (e) => {
    try {
      const json = JSON.parse(e.target.result)
      emits('change', json)
      Message.success('文档导入成功')
      visible.value = false
      onSuccess(json, fileItem)
    } catch (error) {
      onError(error, fileItem)
    }
  }

  reader.readAsText(fileItem.file)
}
</script>
