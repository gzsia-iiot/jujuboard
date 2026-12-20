<template>
  <div class="action-step rounded border border-gray-200 p-2 space-y-2 bg-white">
    <div class="flex items-center gap-1">
      <span class="text-xs text-gray-400">{{ index + 1 }}</span>
      <ar-select
        class="flex-1"
        size="small"
        :model-value="step.type"
        :options="ACTION_OPTIONS"
        @change="changeType"
      />
      <ar-switch
        size="small"
        :model-value="step.enabled"
        @change="(enabled) => update({ enabled: Boolean(enabled) })"
      />
    </div>

    <template v-if="step.type === 'open-modal'">
      <ar-select
        size="small"
        allow-clear
        placeholder="目标弹窗"
        :model-value="step.targetNodeId"
        :options="modalOptions"
        @change="(value) => update({ targetNodeId: value || '' })"
      />
      <div v-if="isModalMissing" class="text-xs text-red-500">目标弹窗已不存在，请重新选择</div>
    </template>

    <ScreenSelect
      v-else-if="step.type === 'navigate-screen'"
      :model-value="step.targetScreenId"
      @change="(targetScreenId) => update({ targetScreenId })"
    />

    <SendCommandForm v-else :step="step" @change="(next) => emit('change', next)" />

    <ScreenParamsInput
      v-if="step.type !== 'send-command'"
      :params="step.params"
      @change="(params) => update({ params })"
    />

    <div class="flex justify-end gap-1">
      <ar-button size="mini" :disabled="index === 0" @click="emit('move', -1)">上移</ar-button>
      <ar-button size="mini" :disabled="index === count - 1" @click="emit('move', 1)">
        下移
      </ar-button>
      <ar-button size="mini" status="danger" @click="emit('remove')">删除</ar-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ACTION_OPTIONS } from '@/core/actions/actions'
import type { NodeAction } from '@/core/types'
import { createNodeAction } from '@/utils/eventEditing'
import ScreenParamsInput from './form-item/ScreenParamsInput.vue'
import ScreenSelect from './form-item/ScreenSelect.vue'
import SendCommandForm from './SendCommandForm.vue'

const props = defineProps<{
  step: NodeAction
  index: number
  count: number
  modalOptions: Array<{ label: string; value: string }>
}>()
const emit = defineEmits<{ change: [step: NodeAction]; move: [offset: number]; remove: [] }>()

const update = (patch: Record<string, unknown>) =>
  emit('change', { ...props.step, ...patch } as NodeAction)

/** 切换类型时只保留编号和启用状态。 */
const changeType = (type: unknown) => {
  const { id, enabled } = props.step
  emit('change', { ...createNodeAction(type as NodeAction['type']), id, enabled })
}

// 目标中的模板变量在运行时才能确定，不检查。
const isModalMissing = computed(() => {
  if (props.step.type !== 'open-modal') return false
  const { targetNodeId } = props.step
  return (
    Boolean(targetNodeId) &&
    !targetNodeId.includes('${') &&
    !props.modalOptions.some(({ value }) => value === targetNodeId)
  )
})
</script>
