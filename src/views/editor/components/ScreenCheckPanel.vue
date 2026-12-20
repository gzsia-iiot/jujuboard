<template>
  <section class="screen-check" aria-label="检查画面">
    <header class="flex items-center justify-between px-3 py-2 border-b border-gray-100">
      <strong class="text-sm">
        检查画面{{ problems.length ? `：${problems.length} 个问题` : '' }}
      </strong>
      <ar-button size="mini" type="text" @click="emit('close')">关闭</ar-button>
    </header>
    <div
      v-if="notice"
      class="flex items-center justify-between gap-2 px-3 py-2 text-xs text-amber-700 bg-amber-50"
    >
      <span>{{ notice }}</span>
      <ar-button v-if="status.canRetry" size="mini" @click="retry">重试</ar-button>
    </div>
    <div class="flex-1 overflow-y-auto">
      <button
        v-for="(problem, index) in problems"
        :key="index"
        type="button"
        class="problem-row"
        :class="{ selected: selectedIds.includes(problem.nodeId) }"
        @click="locate(problem.nodeId)"
      >
        <span class="block truncate text-gray-500">{{ problem.nodeName }} · {{ problem.place }}</span>
        <span class="block text-gray-800">{{ problem.message }}</span>
      </button>
      <div v-if="!problems.length" class="p-4 text-xs text-center text-gray-400">没有发现问题</div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { checkScreen } from '@/utils/screenCheck'
import { useVariableCatalog } from '@/variables/useVariableCatalog'

const emit = defineEmits<{ close: [] }>()

const editorStore = useEditorStore()
const { nodeList, selectedIds } = storeToRefs(editorStore)
const {
  ensureLoaded,
  getUnlistedTagIds,
  hasRemoteTags,
  isLoading,
  loadError,
  retry,
  selectableVariables,
  status,
} = useVariableCatalog()
void ensureLoaded()

// 打开期间随画面更新，改好的问题会自动消失。
const problems = computed(() => {
  const variables = new Map(selectableVariables.value.map((item) => [item.id, item]))
  return checkScreen(nodeList.value, {
    findVariable: (tagId) => variables.get(tagId),
    getUnlistedTagIds,
  })
})

const notice = computed(() => {
  if (hasRemoteTags.value) return ''
  if (isLoading.value) return 'Tag 列表正在加载'
  return `${loadError.value || 'Tag 列表为空'}，没有检查变量是否存在`
})

const locate = (nodeId: string) => {
  editorStore.selectLayers([nodeId])
  editorStore.editorActions.panToSelection?.()
}
</script>

<style scoped>
.screen-check {
  position: absolute;
  bottom: 16px;
  left: 16px;
  z-index: 40;
  display: flex;
  flex-direction: column;
  width: min(380px, calc(100% - 32px));
  max-height: min(320px, 50%);
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  background: #ffffff;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
}
.problem-row {
  display: block;
  width: 100%;
  padding: 6px 12px;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.problem-row:hover {
  background: #f3f4f6;
}
.problem-row.selected {
  background: #e8f3ff;
}
</style>
