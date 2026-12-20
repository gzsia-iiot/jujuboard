<template>
  <div>
    <p v-if="loadError" class="px-2 text-xs text-red-600">{{ loadError }}</p>
    <p v-else-if="!items.length" class="px-2 text-xs text-gray-400">
      {{ hasTemplates ? '没有符合的模板' : '还没有模板。选中配好的一台设备，右键选择“存为设备模板…”' }}
    </p>
    <div class="grid grid-cols-2 gap-1">
      <div
        v-for="item in items"
        :key="item.id"
        class="template-item"
        :class="item.template ? 'cursor-grab' : 'cursor-not-allowed'"
        :draggable="Boolean(item.template)"
        :title="item.error || item.name"
        @dragstart="startDrag($event, item)"
      >
        <TemplateThumbnail v-if="item.template" :key="item.revision" :template="item.template" />
        <span v-else class="template-broken">无法使用</span>
        <span class="text-xs text-gray-600 mt-1 text-center w-full truncate">{{ item.name }}</span>
        <button
          type="button"
          class="template-remove"
          :aria-label="`删除模板 ${item.name}`"
          title="删除模板"
          @click="confirmRemove(item)"
        >
          <icon-delete />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { Message, Modal } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'
import '@arco-design/web-vue/es/modal/style/css.js'
import { IconDelete } from '@arco-design/web-vue/es/icon'
import { getUsedTemplateIds } from '@/core/templates/expandTemplates'
import { ScreenInUseError } from '@/runtime/screenRepository'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { useTemplateStore } from '@/store/modules/useTemplateStore'
import type { TemplateItem } from '@/store/modules/useTemplateStore'
import TemplateThumbnail from './TemplateThumbnail.vue'

const props = defineProps<{ query: string }>()
const editorStore = useEditorStore()
const templateStore = useTemplateStore()
const { items: templates, loadError } = storeToRefs(templateStore)

const hasTemplates = computed(() => templates.value.length > 0)
const items = computed(() => {
  const query = props.query.trim().toLowerCase()
  return templates.value.filter(({ name }) => name.toLowerCase().includes(query))
})

const startDrag = (event: DragEvent, { id }: TemplateItem) => {
  event.dataTransfer?.setData('application/json', JSON.stringify({ templateId: id }))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

const remove = async (item: TemplateItem) => {
  try {
    // 当前画面中的可能还没有保存，保存的画面由 remove 检查。
    if (getUsedTemplateIds({ nodes: editorStore.nodeList }).includes(item.id)) {
      throw new Error('当前画面还在使用')
    }
    await templateStore.remove(item)
    Message.success(`已删除模板“${item.name}”`)
  } catch (error) {
    const users =
      error instanceof ScreenInUseError
        ? `这些画面还在使用：${error.usedBy.map(({ title }) => title).join('、')}`
        : error instanceof Error
          ? error.message
          : '未知错误'
    Message.error({ content: `没有删除模板“${item.name}”。${users}`, duration: 8000 })
  }
}

const confirmRemove = (item: TemplateItem) => {
  Modal.confirm({
    title: '删除设备模板',
    content: `确定删除模板“${item.name}”吗？删除后不能恢复。`,
    okText: '删除',
    cancelText: '取消',
    onOk: () => remove(item),
  })
}
</script>

<style scoped>
.template-item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
  padding: 4px;
  border-radius: 4px;
}
.template-item:hover {
  background: #ffffff;
}
.template-broken {
  display: grid;
  width: 76px;
  height: 64px;
  place-items: center;
  border: 1px dashed #ef4444;
  color: #b91c1c;
  font-size: 12px;
}
.template-remove {
  position: absolute;
  top: 2px;
  right: 2px;
  padding: 2px 4px;
  border: 0;
  border-radius: 4px;
  color: #6b7280;
  background: rgba(255, 255, 255, 0.9);
  opacity: 0;
  cursor: pointer;
}
.template-item:hover .template-remove,
.template-remove:focus-visible {
  opacity: 1;
}
.template-remove:hover {
  color: #dc2626;
}
</style>
