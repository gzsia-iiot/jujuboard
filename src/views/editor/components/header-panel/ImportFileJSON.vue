<template>
  <ar-modal v-model:visible="visible" title="文件导入" :footer="false" width="666px">
    <div class="px-4 pb-4">
      <ar-alert>
        请选择从本程序导出的画面 JSON 文件。本地已有相同标识的画面时，会先询问如何处理。
      </ar-alert>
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

// 用函数属性而不是事件：事件处理器抛出的错误不会传回这里，导入失败会被误报为成功。
const props = defineProps({ importJson: { type: Function, required: true } })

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
  reader.onload = async (e) => {
    try {
      const json = JSON.parse(e.target.result)
      const result = await props.importJson(json)
      if (result === 'saved') Message.success('文档导入成功')
      if (result === 'draft') {
        Message.warning({
          content: '已导入，点击“保存”后才会替换原来的画面',
          duration: 8000,
        })
      }
      visible.value = false
      onSuccess(json, fileItem)
    } catch (error) {
      const reason = error instanceof SyntaxError ? '文件不是有效的 JSON' : error.message
      Message.error(`导入失败：${reason}。当前画面未改动`)
      onError(error, fileItem)
    }
  }

  reader.readAsText(fileItem.file)
}
</script>
