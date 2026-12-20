<template>
  <ar-modal
    v-model:visible="visible"
    title="选择变量"
    :width="900"
    ok-text="选择变量"
    cancel-text="取消"
    :ok-button-props="{ disabled: !selectedVariable }"
    unmount-on-close
    @open="resetDialog"
    @ok="handleConfirm"
    @cancel="handleCancel"
  >
    <div class="variable-selector">
      <div v-if="notice" class="variable-selector-notice" role="alert">
        <span>{{ notice }}</span>
        <ar-button v-if="canRetry" size="mini" @click="emit('retry')">重试</ar-button>
      </div>
      <div class="variable-selector-description">
        从变量目录中选择要绑定的变量，共 {{ variables.length }} 条。
      </div>
      <ar-input
        v-model="query"
        class="variable-selector-search"
        type="search"
        allow-clear
        placeholder="输入名称、Tag ID、分类或描述"
      />
      <div class="variable-selector-count">
        <span>已显示 {{ filteredVariables.length }} 条</span>
        <span v-if="selectedVariable" class="variable-selector-current">
          当前：{{ selectedVariable.name }}
        </span>
      </div>
      <ar-table
        row-key="id"
        :columns="columns"
        :data="filteredVariables"
        :pagination="false"
        :bordered="false"
        :scroll="{ x: 1050, y: 420 }"
        :row-class="getRowClass"
        @row-click="handleRowClick"
        @row-dblclick="confirmVariable"
      >
        <template #name="{ record }">
          <div class="variable-name-cell">
            <span v-if="selectedId === record.id" class="variable-selected-mark">✓</span>
            <strong>{{ record.name }}</strong>
          </div>
        </template>
        <template #id="{ record }">
          <code class="variable-id-cell">{{ record.id }}</code>
        </template>
        <template #empty>
          <div class="variable-selector-empty">{{
              variables.length
                ? '没有找到匹配变量，请尝试其他关键词。'
                : '没有可选择的变量。可以关闭对话框，手动输入变量。'
            }}</div>
        </template>
      </ar-table>
    </div>
  </ar-modal>
</template>

<script setup>
import { computed, ref } from 'vue'
import { filterVariables, mockVariables } from './variableCatalog'

const props = defineProps({
  currentValue: { type: String, default: '' },
  variables: { type: Array, default: () => mockVariables },
  notice: { type: String, default: '' },
  canRetry: { type: Boolean, default: false },
})
const emit = defineEmits(['select', 'retry'])
const visible = defineModel('visible', { default: false })
const query = ref('')
const selectedId = ref('')
const filteredVariables = computed(() => filterVariables(props.variables, query.value))
const selectedVariable = computed(() =>
  props.variables.find((item) => item.id === selectedId.value),
)
const columns = [
  { title: '变量名称', dataIndex: 'name', slotName: 'name', width: 150 },
  { title: 'Tag ID', dataIndex: 'id', slotName: 'id', width: 190 },
  { title: '分类', dataIndex: 'category', width: 110 },
  { title: '类型', dataIndex: 'dataType', width: 80 },
  { title: '单位', dataIndex: 'unit', width: 70 },
  { title: '描述', dataIndex: 'description', ellipsis: true, tooltip: true },
]

const resetDialog = () => {
  query.value = ''
  selectedId.value = props.currentValue
}
const getRowClass = (record) => record.id === selectedId.value ? 'is-selected' : ''
const handleRowClick = (record) => {
  selectedId.value = record.id
}
const confirmVariable = (record) => {
  selectedId.value = record.id
  handleConfirm()
}
const handleConfirm = () => {
  if (!selectedVariable.value) return
  emit('select', selectedVariable.value)
  visible.value = false
}
const handleCancel = () => {
  visible.value = false
}
</script>

<style scoped>
.variable-selector-description {
  margin-bottom: 12px;
  color: #64748b;
  font-size: 12px;
}
.variable-selector-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding: 8px 12px;
  border-radius: 4px;
  color: #92400e;
  background: #fef3c7;
  font-size: 13px;
}
.variable-selector-search {
  margin-bottom: 10px;
}
.variable-selector-count {
  display: flex;
  justify-content: space-between;
  margin-bottom: 10px;
  color: #64748b;
  font-size: 12px;
}
.variable-selector-current {
  color: #2563eb;
}
.variable-name-cell {
  display: flex;
  align-items: center;
  gap: 6px;
}
.variable-selected-mark {
  color: #2563eb;
  font-weight: 700;
}
.variable-id-cell {
  color: #2563eb;
  font-size: 12px;
}
.variable-selector-empty {
  padding: 36px 16px;
  color: #94a3b8;
  text-align: center;
}
:deep(.arco-table-tr.is-selected > td) {
  background: #eff6ff;
}
:deep(.arco-table-tr) {
  cursor: pointer;
}
</style>
