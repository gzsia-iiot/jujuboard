<template>
  <div class="h-full flex flex-col">
    <div class="p-2">
      <ar-input-search v-model="query" placeholder="搜索图元..." allow-clear />
    </div>
    <div
      ref="listRef"
      class="layer-list"
      role="tree"
      aria-multiselectable="true"
      @dragover="handleDragOver"
      @dragleave="handleDragLeave"
      @drop.prevent="handleDrop"
    >
      <div
        v-for="{ node, depth, expanded } in rows"
        :key="node.key"
        class="layer-row"
        :class="[
          { selected: isSelected(node), hidden: !node.visible },
          indicator?.key === node.key ? `drop-${indicator.edge}` : '',
        ]"
        :draggable="canDrag"
        :style="{ paddingLeft: `${4 + depth * 14}px` }"
        role="treeitem"
        :data-key="node.key"
        :aria-level="depth + 1"
        :aria-selected="isSelected(node)"
        :aria-expanded="node.children.length ? expanded : undefined"
        @click="select(node, $event)"
        @dragstart="handleDragStart(node, $event)"
        @dragend="stopDrag"
      >
        <button
          v-if="node.children.length"
          type="button"
          class="layer-button"
          :title="expanded ? '收起' : '展开'"
          @click.stop="toggleExpanded(node.key)"
        >
          <IconDown v-if="expanded" />
          <IconRight v-else />
        </button>
        <span v-else class="layer-indent"></span>
        <input
          v-if="editing?.key === node.key"
          v-model="editing.name"
          class="layer-input"
          aria-label="图元名称"
          @click.stop
          @dblclick.stop
          @blur="finishRename(true)"
          @keydown.enter="finishRenameByKey($event, true)"
          @keydown.esc="finishRenameByKey($event, false)"
        />
        <span v-else class="layer-name" :title="getNameTitle(node)" @dblclick="startRename(node)">{{
          node.name
        }}</span>
        <button
          type="button"
          class="layer-button layer-action"
          :class="{ active: !node.visible }"
          :disabled="node.locked"
          :title="node.locked ? '已锁定，请先解锁' : node.visible ? '隐藏' : '显示'"
          @click.stop="editorStore.setLayersVisible(node.ids, !node.visible)"
        >
          <IconEye v-if="node.visible" />
          <IconEyeInvisible v-else />
        </button>
        <button
          type="button"
          class="layer-button layer-action"
          :class="{ active: node.locked }"
          :title="node.locked ? '解锁' : '锁定'"
          @click.stop="editorStore.setLayersLocked(node.ids, !node.locked)"
        >
          <IconLock v-if="node.locked" />
          <IconUnlock v-else />
        </button>
      </div>
      <div v-if="!rows.length" class="layer-empty">
        {{ query.trim() ? '没有匹配的图元' : '画面中还没有图元' }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import {
  IconDown,
  IconEye,
  IconEyeInvisible,
  IconLock,
  IconRight,
  IconUnlock,
} from '@arco-design/web-vue/es/icon'
import { useEditorStore } from '@/store/modules/useEditorStore'
import {
  buildLayerTree,
  filterLayerTree,
  findLayerAncestors,
  flattenLayerTree,
  getDraggedLayerKeys,
  resolveLayerDrop,
} from './layerTree'
import type { LayerDrop, LayerTreeNode } from './layerTree'

const editorStore = useEditorStore()
const { layerTree: layers, selectedIds } = storeToRefs(editorStore)

const query = ref('')
const collapsed = ref(new Set<string>())
const listRef = ref<HTMLElement | null>(null)

const tree = computed(() => buildLayerTree(layers.value))
const rows = computed(() =>
  // 搜索时全部展开，否则匹配的图元可能被收起。
  query.value.trim()
    ? flattenLayerTree(filterLayerTree(tree.value, query.value), new Set())
    : flattenLayerTree(tree.value, collapsed.value),
)
const selectedSet = computed(() => new Set(selectedIds.value))
const isSelected = (node: LayerTreeNode) => node.ids.every((id) => selectedSet.value.has(id))

const toggleExpanded = (key: string) => {
  const next = new Set(collapsed.value)
  if (!next.delete(key)) next.add(key)
  collapsed.value = next
}

const select = (node: LayerTreeNode, event: MouseEvent) => {
  if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
    editorStore.selectLayers(node.ids)
    return
  }
  const others = selectedIds.value.filter((id) => !node.ids.includes(id))
  editorStore.selectLayers(isSelected(node) ? others : [...others, ...node.ids])
}

const editing = ref<{ key: string; name: string } | null>(null)

const canRename = (node: LayerTreeNode) => !node.isGroup && !node.locked
const getNameTitle = (node: LayerTreeNode) =>
  canRename(node) ? `${node.name}（双击改名）` : node.name

const startRename = async (node: LayerTreeNode) => {
  if (!canRename(node)) return
  editing.value = { key: node.key, name: node.name }
  // 输入框出现并填入名称后才能全选。
  await nextTick()
  const input = listRef.value?.querySelector<HTMLInputElement>('.layer-input')
  input?.focus()
  input?.select()
}

// 保存后输入框消失，可能再次触发失去焦点，先清除状态避免重复保存。
const finishRename = (save: boolean) => {
  const current = editing.value
  editing.value = null
  if (current && save) editorStore.renameLayer(current.key, current.name)
}

// 用输入法选字时，回车和 Esc 由输入法处理。
const finishRenameByKey = (event: KeyboardEvent, save: boolean) => {
  if (!event.isComposing) finishRename(save)
}

const draggedKeys = ref<string[]>([])
const drop = ref<LayerDrop | null>(null)

// 搜索时列表不完整，看不出拖动后的真实位置；改名时要能用鼠标选择文字。
const canDrag = computed(() => !query.value.trim() && !editing.value)

// 插入线画在下一项的上方；没有下一项时画在这一层最后一行的下方。
const indicator = computed(() => {
  if (!drop.value) return null
  const { nextKey, lastKey } = drop.value
  if (nextKey) return { key: nextKey, edge: 'top' }
  const start = rows.value.findIndex(({ node }) => node.key === lastKey)
  if (start < 0) return null
  let end = start
  while ((rows.value[end + 1]?.depth ?? 0) > rows.value[start]!.depth) end += 1
  return { key: rows.value[end]!.node.key, edge: 'bottom' }
})

const handleDragStart = (node: LayerTreeNode, event: DragEvent) => {
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', node.name)
  // 拖动已选中的图元时，同一层中其他选中的图元一起移动。
  draggedKeys.value = getDraggedLayerKeys(tree.value, node.key, selectedSet.value)
  if (!isSelected(node)) editorStore.selectLayers(node.ids)
}

const handleDragOver = (event: DragEvent) => {
  if (!draggedKeys.value.length) return
  const row = (event.target as HTMLElement).closest<HTMLElement>('.layer-row')
  const box = row?.getBoundingClientRect()
  const isLowerHalf = box ? event.clientY > box.top + box.height / 2 : true
  drop.value = resolveLayerDrop(tree.value, draggedKeys.value, row?.dataset.key ?? null, isLowerHalf)
  // 不阻止默认行为时，浏览器会显示禁止放置的光标。
  if (drop.value) event.preventDefault()
}

const handleDragLeave = (event: DragEvent) => {
  if (!listRef.value?.contains(event.relatedTarget as Node | null)) drop.value = null
}

const stopDrag = () => {
  draggedKeys.value = []
  drop.value = null
}

const handleDrop = () => {
  if (drop.value) {
    const { ids, anchorIds, placement } = drop.value
    editorStore.moveLayers(ids, anchorIds, placement)
  }
  stopDrag()
}

// 在画布上选中图元后，展开它的上级并滚动到对应的行。
const revealSelection = async () => {
  const id = selectedIds.value[0]
  if (!id) return
  // 整个编组都被选中时，收起的编组行已经高亮，不需要展开。
  const hidden = findLayerAncestors(tree.value, id).filter((key) => collapsed.value.has(key))
  const highlighted = rows.value.some(({ node }) => node.ids.includes(id) && isSelected(node))
  if (hidden.length && !highlighted) {
    collapsed.value = new Set([...collapsed.value].filter((key) => !hidden.includes(key)))
  }
  await nextTick()
  listRef.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
}
watch(selectedIds, revealSelection)
onMounted(revealSelection)
</script>

<style scoped>
.layer-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 8px;
  user-select: none;
}
.layer-row {
  display: flex;
  align-items: center;
  height: 28px;
  padding-right: 4px;
  font-size: 12px;
  color: #374151;
  cursor: pointer;
  content-visibility: auto;
  contain-intrinsic-height: 28px;
}
.layer-row.drop-top {
  box-shadow: inset 0 2px 0 #165dff;
}
.layer-row.drop-bottom {
  box-shadow: inset 0 -2px 0 #165dff;
}
.layer-row:hover {
  background: #f3f4f6;
}
.layer-row.selected {
  background: #e8f3ff;
}
.layer-row.hidden .layer-name {
  color: #9ca3af;
}
.layer-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.layer-input {
  flex: 1;
  min-width: 0;
  height: 22px;
  padding: 0 4px;
  border: 1px solid #165dff;
  border-radius: 3px;
  outline: none;
  background: #ffffff;
}
.layer-indent,
.layer-button {
  flex: none;
  width: 22px;
}
.layer-button {
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  color: #6b7280;
  background: transparent;
  cursor: pointer;
}
.layer-button:hover:not(:disabled) {
  background: #e5e7eb;
}
.layer-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
/* 平时只显示已隐藏、已锁定的标记，鼠标移到这一行时再显示全部按钮。 */
.layer-action:not(.active) {
  visibility: hidden;
}
.layer-row:hover .layer-action,
.layer-row:focus-within .layer-action {
  visibility: visible;
}
.layer-empty {
  padding: 24px 8px;
  font-size: 12px;
  text-align: center;
  color: #9ca3af;
}
</style>
