<template>
  <ar-modal v-model:visible="visible" title="另存为新画面" :footer="false" width="480px">
    <form class="flex flex-col gap-3" @submit.prevent="submit">
      <ar-input v-model="title" placeholder="新画面名称" :max-length="50" />
      <ar-input v-model="screenId" placeholder="标识，可不填，例如 pump-detail" :max-length="64" />
      <div class="text-xs text-gray-400">
        正在编辑的内容存入新画面，原来的画面保持已保存的内容。标识创建后不能修改。
      </div>
      <div v-if="errorText" class="text-xs text-red-500" role="alert">{{ errorText }}</div>
      <div class="flex justify-end">
        <ar-button
          type="primary"
          html-type="submit"
          :disabled="!title.trim()"
          :loading="isSubmitting"
        >
          另存为
        </ar-button>
      </div>
    </form>
  </ar-modal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useEditorStore } from '@/store/modules/useEditorStore'

const visible = defineModel<boolean>('visible', { default: false })
const editorStore = useEditorStore()
const title = ref('')
const screenId = ref('')
const errorText = ref('')
const isSubmitting = ref(false)

watch(visible, (isVisible) => {
  if (!isVisible) return
  title.value = `${editorStore.documentMeta.title}（副本）`
  screenId.value = ''
  errorText.value = ''
})

const submit = async () => {
  if (!title.value.trim() || isSubmitting.value) return
  isSubmitting.value = true
  errorText.value = ''
  try {
    await editorStore.saveAsNewScreen(title.value.trim(), screenId.value)
    visible.value = false
  } catch (error) {
    errorText.value = `没有另存：${error instanceof Error ? error.message : '未知错误'}`
  } finally {
    isSubmitting.value = false
  }
}
</script>
