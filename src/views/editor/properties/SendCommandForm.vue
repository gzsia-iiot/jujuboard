<template>
  <div class="space-y-2">
    <TagInput :model-value="step.tagId" allow-create @change="changeTag" />
    <div v-if="variable?.access === 'read'" class="text-xs text-amber-600">
      变量列表中“{{ variable.name }}”是只读的，写入可能被拒绝
    </div>

    <div class="flex items-center gap-1">
      <ar-select
        class="command-select"
        size="small"
        :model-value="mode"
        :options="modeOptions"
        @change="(value) => emit('change', changeCommandMode(step, value as CommandMode))"
      />
      <template v-if="mode === 'set'">
        <ar-select
          v-if="!knownType"
          class="command-select"
          size="small"
          :model-value="valueType"
          :options="VALUE_TYPE_OPTIONS"
          @change="changeValueType"
        />
        <ar-select
          v-if="valueType === 'boolean'"
          class="flex-1"
          size="small"
          placeholder="选择值"
          :model-value="typeof step.value === 'boolean' ? step.value : undefined"
          :options="SWITCH_OPTIONS"
          @change="changeValue"
        />
        <ar-input-number
          v-else-if="valueType === 'number'"
          class="flex-1"
          size="small"
          hide-button
          placeholder="数值"
          :model-value="typeof step.value === 'number' ? step.value : undefined"
          @change="changeValue"
        >
          <template v-if="variable?.unit" #suffix>{{ variable.unit }}</template>
        </ar-input-number>
        <DraftInput
          v-else
          class="flex-1"
          placeholder="文本"
          :model-value="typeof step.value === 'string' ? step.value : ''"
          @change="changeValue"
        />
      </template>
    </div>

    <div v-if="step.adjust" class="grid grid-cols-3 gap-1">
      <label v-for="{ key, label } in ADJUST_FIELDS" :key="key" class="text-xs text-gray-500">
        {{ label }}
        <ar-input-number
          size="small"
          hide-button
          :model-value="step.adjust[key]"
          @change="(value) => changeAdjust(key, value)"
        />
      </label>
    </div>

    <div v-if="problem" class="text-xs text-red-500">{{ problem }}</div>
    <div v-else-if="hint" class="text-xs text-gray-400">{{ hint }}</div>

    <details class="command-advanced">
      <summary>
        高级设置<span v-if="changedSettings.length">（已设置：{{ changedSettings.join('、') }}）</span>
      </summary>
      <div class="space-y-2 pt-2 text-xs text-gray-500">
        <div class="flex items-center justify-between gap-2">
          <span>等待回读，会自动复位的脉冲命令需要关闭</span>
          <ar-switch
            size="small"
            :model-value="step.waitReadback !== false"
            @change="(wait) => update({ waitReadback: wait ? undefined : false })"
          />
        </div>
        <label class="block">
          附加参数，后端需要其他字段时填写
          <ExtraPayloadInput
            :model-value="step.extraPayload"
            @change="(extraPayload) => update({ extraPayload })"
          />
        </label>
      </div>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { SendCommandAction } from '@/core/types'
import {
  changeCommandMode,
  changeCommandTag,
  getChangedSettings,
  getCommandMode,
  getCommandProblem,
  getKnownType,
  getModeOptions,
  getValueDataType,
} from '@/utils/commandEditing'
import type { CommandMode } from '@/utils/commandEditing'
import { useVariableCatalog } from '@/variables/useVariableCatalog'
import type { VariableDataType } from '@/variables/variableCatalog'
import DraftInput from './form-item/DraftInput.vue'
import ExtraPayloadInput from './form-item/ExtraPayloadInput.vue'
import TagInput from './form-item/TagInput.vue'

const props = defineProps<{ step: SendCommandAction }>()
const emit = defineEmits<{ change: [step: SendCommandAction] }>()

const VALUE_TYPE_OPTIONS: Array<{ label: string; value: VariableDataType }> = [
  { label: '开关', value: 'boolean' },
  { label: '数值', value: 'number' },
  { label: '文本', value: 'text' },
]
const SWITCH_OPTIONS = [
  { label: '开（true）', value: true },
  { label: '关（false）', value: false },
]
const ADJUST_FIELDS = [
  { key: 'step', label: '增减量' },
  { key: 'min', label: '下限' },
  { key: 'max', label: '上限' },
] as const

const { variables } = useVariableCatalog()
const findVariable = (tagId: string) => variables.value.find(({ id }) => id === tagId)
const variable = computed(() => findVariable(props.step.tagId))
const knownType = computed(() => getKnownType(variable.value))

/** 还没有填写值时，记住选择的类型。 */
const chosenType = ref<VariableDataType>()
const valueType = computed<VariableDataType>(
  () =>
    knownType.value ??
    getValueDataType(props.step.value) ??
    chosenType.value ??
    variable.value?.dataType ??
    'boolean',
)

const mode = computed(() => getCommandMode(props.step))
const modeOptions = computed(() => getModeOptions(knownType.value))
const problem = computed(() => getCommandProblem(props.step, variable.value))
const hint = computed(() => {
  if (mode.value === 'toggle') return '当前为开则写入关，为关则写入开'
  const { adjust } = props.step
  if (!adjust) return ''
  return `每次${adjust.step > 0 ? '增加' : '减少'} ${Math.abs(adjust.step)}，超出范围时不下发`
})
const changedSettings = computed(() => getChangedSettings(props.step))

const update = (patch: Partial<SendCommandAction>) => emit('change', { ...props.step, ...patch })

const changeTag = (tagId: string) =>
  emit('change', changeCommandTag(props.step, tagId, findVariable(tagId)))

const changeValueType = (type: unknown) => {
  chosenType.value = type as VariableDataType
  update({ value: undefined })
}

const changeValue = (value: unknown) =>
  update({ value: value === '' ? undefined : (value as SendCommandAction['value']) })

const changeAdjust = (key: 'step' | 'min' | 'max', value: unknown) => {
  const { adjust } = props.step
  if (!adjust) return
  // 清空上下限时去掉字段，增减量没有时按 0 处理，由提示要求填写。
  const next = typeof value === 'number' ? value : key === 'step' ? 0 : undefined
  update({ adjust: { ...adjust, [key]: next } })
}
</script>

<style scoped>
/* ar-select 的根节点带有弹层，不会加上 scoped 标记。 */
:deep(.command-select) {
  flex: none;
  width: 76px;
}
.command-advanced summary {
  color: #64748b;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}
</style>
