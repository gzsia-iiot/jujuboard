<template>
  <ar-modal
    :visible="Boolean(editorStore.saveConflict) && !isPostponed"
    title="画面已被修改"
    width="640px"
    :mask-closable="false"
    @cancel="isPostponed = true"
  >
    <p>{{ time ? `画面已在 ${time} 被修改` : '画面已被修改' }}，您的修改还没有保存。</p>
    <ul class="mt-3 list-disc pl-5 text-gray-500">
      <li>另存为新画面：两份都保留，之后人工合并。</li>
      <li>使用已保存的内容：放弃您的修改。</li>
      <li>覆盖已保存的内容：放弃其他人的修改。</li>
    </ul>
    <template #footer>
      <ar-button @click="isPostponed = true">以后再说</ar-button>
      <ar-button @click="confirmOverwrite">覆盖已保存的内容</ar-button>
      <ar-button @click="confirmDiscard">使用已保存的内容</ar-button>
      <ar-button type="primary" @click="editorStore.isSaveAsVisible = true">另存为新画面</ar-button>
    </template>
  </ar-modal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { formatTime } from '@/utils/formatTime'
import { confirmDiscard, confirmOverwrite } from './confirmDiscard'

const editorStore = useEditorStore()
const isPostponed = ref(false)
const time = computed(() => formatTime(editorStore.saveConflict?.updatedAt ?? ''))

// 再次保存仍有冲突时重新提示。
watch(() => editorStore.saveConflict, () => {
  isPostponed.value = false
})
</script>
