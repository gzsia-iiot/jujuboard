<template>
  <div class="open-screen-state" role="status">
    <template v-if="problem">
      <div>{{ problem.message }}</div>
      <div class="flex gap-2">
        <ar-button v-if="problem.reason !== 'empty'" type="primary" @click="editorStore.retryOpen">
          重试
        </ar-button>
        <ar-button v-if="problem.reason === 'corrupted'" @click="resetScreens">
          备份并重新开始
        </ar-button>
        <ar-button
          v-else
          :type="problem.reason === 'empty' ? 'primary' : 'secondary'"
          @click="editorStore.isScreenListVisible = true"
        >
          {{ problem.reason === 'empty' ? '新建画面' : '打开画面列表' }}
        </ar-button>
      </div>
    </template>
    <template v-else-if="editorStore.isOpening"><ar-spin /><span>正在打开...</span></template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Message } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'
import { useEditorStore } from '@/store/modules/useEditorStore'

const editorStore = useEditorStore()
const problem = computed(() => editorStore.openProblem)

const resetScreens = async () => {
  try {
    const backup = await editorStore.resetCorruptedScreens()
    if (!backup) return
    Message.info({ content: `原始数据已保留在浏览器本地存储中（${backup}）`, duration: 8000 })
  } catch (error) {
    Message.error(`未能重新开始：${error instanceof Error ? error.message : '未知错误'}`)
  }
}
</script>

<style scoped>
.open-screen-state {
  position: absolute;
  inset: 0;
  z-index: 25;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  color: #475569;
  background: #f3f4f6;
  text-align: center;
}
</style>
