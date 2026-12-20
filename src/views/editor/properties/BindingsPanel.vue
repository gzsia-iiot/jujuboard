<template>
  <div class="space-y-3">
    <div v-if="!bindableProps.length" class="text-xs text-gray-400 pl-1">
      当前元素没有可绑定属性
    </div>

    <div v-else class="space-y-3 pl-1">
      <div
        v-for="binding in normalizedBindings"
        :key="binding.id"
        class="rounded-lg border border-gray-100 p-3 space-y-3 bg-gray-50"
      >
        <div class="flex items-center gap-2">
          <div v-if="singleBindableProp" class="flex-1 text-sm text-gray-500">
            {{ singleBindableProp.label }}
          </div>
          <ar-select
            v-else
            class="flex-1"
            size="small"
            :model-value="binding.property"
            :options="getPropertyOptions(binding.property)"
            @change="(value) => commitBindingChange(binding.id, 'property', value)"
          />
          <ar-switch
            size="small"
            :model-value="binding.enabled"
            @change="(value) => commitBindingChange(binding.id, 'enabled', value)"
          />
          <ar-button size="small" status="danger" @click="removeBinding(binding.id)"
            >删除</ar-button
          >
        </div>

        <ar-select
          size="small"
          :model-value="binding.mode || 'direct'"
          :options="modeOptions"
          @change="(value) => commitBindingChange(binding.id, 'mode', value)"
        />

        <TagInput
          v-if="(binding.mode || 'direct') !== 'expression'"
          :model-value="binding.tagId"
          @change="(value) => commitTag(binding.id, value)"
        />
        <div v-if="getTypeHint(binding)" class="text-xs text-amber-600">
          {{ getTypeHint(binding) }}
        </div>

        <template v-if="(binding.mode || 'direct') === 'direct'">
          <div v-if="isVisibility(binding)" class="text-xs text-gray-400">
            值为真时显示，为假时隐藏。需要相反的效果时使用“枚举映射”
          </div>
        </template>

        <template v-else-if="binding.mode === 'map'">
          <div class="space-y-2">
            <div
              v-for="(entry, index) in getMapEntries(binding.valueMap)"
              :key="index"
              class="flex items-center gap-x-2 gap-y-1"
              :class="{ 'flex-wrap': isWideValue(binding) }"
            >
              <DraftInput
                class="flex-1"
                placeholder="原始值"
                :model-value="entry[0]"
                @change="(value) => updateMapEntry(binding, index, 'key', value)"
              />
              <ar-select
                v-if="isVisibility(binding)"
                size="small"
                :model-value="toVisibility(entry[1])"
                :options="visibilityOptions"
                @change="(value) => updateMapEntry(binding, index, 'value', value)"
              />
              <BindingValueInput
                v-else
                class="flex-1"
                :class="{ 'order-last basis-full': isWideValue(binding) }"
                :kind="getValueKind(binding)"
                placeholder="输出值"
                :model-value="stringifyFallback(entry[1])"
                @change="(value) => updateMapEntry(binding, index, 'value', value)"
              />
              <ar-button size="small" status="danger" @click="removeMapEntry(binding, index)">
                删除
              </ar-button>
            </div>
            <ar-button size="small" type="outline" @click="addMapEntry(binding)">
              新增映射
            </ar-button>
          </div>
        </template>

        <template v-else-if="binding.mode === 'range'">
          <div class="space-y-2">
            <div
              v-for="(range, index) in binding.ranges || []"
              :key="index"
              class="grid gap-x-2 gap-y-1"
              :class="
                isWideValue(binding) ? 'grid-cols-[1fr_1fr_auto]' : 'grid-cols-[1fr_1fr_1.2fr_auto]'
              "
            >
              <ar-input-number
                size="small"
                placeholder="最小值"
                :model-value="range.min"
                @change="(value) => updateRange(binding, index, 'min', value)"
              />
              <ar-input-number
                size="small"
                placeholder="最大值"
                :model-value="range.max"
                @change="(value) => updateRange(binding, index, 'max', value)"
              />
              <ar-select
                v-if="isVisibility(binding)"
                size="small"
                :model-value="toVisibility(range.value)"
                :options="visibilityOptions"
                @change="(value) => updateRange(binding, index, 'value', value)"
              />
              <BindingValueInput
                v-else
                :class="{ 'order-last col-span-3': isWideValue(binding) }"
                :kind="getValueKind(binding)"
                placeholder="输出值"
                :model-value="stringifyFallback(range.value)"
                @change="(value) => updateRange(binding, index, 'value', value)"
              />
              <ar-button size="small" status="danger" @click="removeRange(binding, index)">
                删除
              </ar-button>
            </div>
            <ar-button size="small" type="outline" @click="addRange(binding)">
              新增区间
            </ar-button>
          </div>
        </template>

        <template v-else>
          <ar-textarea
            :auto-size="{ minRows: 3, maxRows: 6 }"
            :placeholder="
              isVisibility(binding)
                ? '例：${tank_01.level} > 80'
                : '例：${pump_01.voltage} * ${pump_01.current} / 1000'
            "
            :model-value="binding.expression"
            @update:model-value="(value) => patchBinding(binding.id, { expression: value })"
            @change="(value) => commitBindingChange(binding.id, 'expression', value)"
          />
          <div v-if="getExpressionError(binding)" class="text-xs text-red-600">
            {{ getExpressionError(binding) }}
          </div>
          <div class="text-xs text-gray-400">
            可以使用“条件 ? 值1 : 值2”，以及 round(值, 小数位数)、abs、min、max
          </div>
          <div class="text-xs text-gray-400">
            依赖：{{ getCompiled(binding).deps.join('、') || '暂未识别' }}
          </div>
          <div v-if="getUnlistedDeps(binding).length" class="text-xs text-amber-600">
            变量列表中没有：{{ getUnlistedDeps(binding).join('、') }}，请检查是否写错
          </div>
        </template>

        <div v-if="isVariableValue(node, binding)" class="text-xs text-gray-400">
          名称、单位和小数位数在「基础」页签的「显示内容」中设置
        </div>
        <div v-else-if="isFormattable(binding)" class="grid grid-cols-2 gap-2">
          <ar-input-number
            size="small"
            :min="0"
            :max="20"
            :precision="0"
            placeholder="小数位数"
            :model-value="binding.decimals"
            @change="(value) => commitBindingChange(binding.id, 'decimals', value)"
          />
          <ar-input
            size="small"
            placeholder="格式，如 {val} kW"
            :model-value="binding.format"
            @update:model-value="(value) => patchBinding(binding.id, { format: value })"
            @change="(value) => commitBindingChange(binding.id, 'format', value)"
          />
        </div>

        <div v-if="isVisibility(binding)" class="flex items-center gap-2">
          <span class="text-xs text-gray-500 shrink-0">没有匹配或有效数据时</span>
          <ar-select
            class="flex-1"
            size="small"
            :model-value="toVisibility(binding.fallbackValue)"
            :options="visibilityOptions"
            @change="(value) => commitBindingChange(binding.id, 'fallbackValue', value)"
          />
        </div>
        <BindingValueInput
          v-else-if="isWideValue(binding)"
          :kind="getValueKind(binding)"
          placeholder="空值回退"
          :model-value="stringifyFallback(binding.fallbackValue)"
          @change="(value) => commitBindingChange(binding.id, 'fallbackValue', value)"
        />
        <ar-input
          v-else
          size="small"
          placeholder="空值回退"
          :model-value="stringifyFallback(binding.fallbackValue)"
          @update:model-value="(value) => patchBinding(binding.id, { fallbackValue: value })"
          @change="(value) => commitBindingChange(binding.id, 'fallbackValue', value)"
        />

        <details class="binding-sandbox">
          <summary>在线测试</summary>
          <div class="space-y-2 pt-2">
            <div
              v-for="tagId in getCompiled(binding).deps"
              :key="tagId"
              class="flex items-center gap-2"
            >
              <code class="flex-1 text-xs truncate">{{ tagId }}</code>
              <ar-input
                size="small"
                placeholder="模拟输入值"
                :model-value="getSandboxValue(binding.id, tagId)"
                @update:model-value="(value) => setSandboxValue(binding.id, tagId, value)"
              />
            </div>
            <div class="text-xs">
              输出：<code class="binding-sandbox-output">{{ getSandboxOutput(binding) }}</code>
            </div>
          </div>
        </details>
      </div>

      <ar-button
        long
        size="small"
        type="outline"
        :disabled="!availableProps.length"
        @click="addBinding"
      >
        新增绑定
      </ar-button>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive } from 'vue'
import { cloneDeep } from 'lodash-es'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { getBindableProps } from '@/core/components/registry'
import { changeNodeBindingTag, getBindingTypeHint, getValueKind } from '@/utils/bindingEditing'
import { normalizeDataBindings } from '@/utils/propertyBindings'
import { useVariableCatalog } from '@/variables/useVariableCatalog'
import {
  VISIBLE_PROPERTY,
  compileBinding,
  isFormattable,
  resolveVisibility,
} from '@/core/bindings/BindingCompiler'
import { isVariableValue, withNodeDisplay } from '@/core/bindings/variableDisplay'
import BindingValueInput from './form-item/BindingValueInput.vue'
import DraftInput from './form-item/DraftInput.vue'
import TagInput from './form-item/TagInput.vue'

const props = defineProps({
  node: {
    type: Object,
    default: null,
  },
})

const nodesStore = useEditorStore()
const modeOptions = [
  { label: '直接绑定', value: 'direct' },
  { label: '枚举映射', value: 'map' },
  { label: '区间映射', value: 'range' },
  { label: '公式表达式', value: 'expression' },
]
const sandboxValues = reactive({})

const visibilityOptions = [
  { label: '显示', value: true },
  { label: '隐藏', value: false },
]
const isVisibility = ({ property }) => property === VISIBLE_PROPERTY
/** 颜色和图片的控件较宽，输出值单独占一行。 */
const isWideValue = (binding) => getValueKind(binding) !== 'text'
/** 选择框显示的值与运行时的判断一致。 */
const toVisibility = (value) => resolveVisibility(value, undefined)

const bindableProps = computed(() => (props.node ? getBindableProps(props.node) : []))

const bindablePropKeys = computed(() => new Set(bindableProps.value.map((item) => item.key)))

const singleBindableProp = computed(() => {
  return bindableProps.value.length === 1 ? bindableProps.value[0] : null
})

const normalizedBindings = computed(() => {
  return normalizeDataBindings(props.node?.dataBinding).filter((binding) => {
    return bindablePropKeys.value.has(binding.property)
  })
})

const compiledBindings = computed(() => {
  return new Map(normalizedBindings.value.map((binding) => [
    binding.id,
    compileBinding(binding.id, withNodeDisplay(props.node, binding)),
  ]))
})
const getCompiled = (binding) => compiledBindings.value.get(binding.id)

// 刚切换到公式、还没有填写时不显示错误。
const getExpressionError = (binding) =>
  binding.expression?.trim() ? getCompiled(binding).error : ''

const usedProperties = computed(
  () => new Set(normalizedBindings.value.map((binding) => binding.property)),
)

const availableProps = computed(() => {
  return bindableProps.value.filter((item) => !usedProperties.value.has(item.key))
})

const getDefaultFallback = (property) =>
  bindableProps.value.find((item) => item.key === property)?.fallbackValue ?? ''

const stringifyFallback = (value) => {
  if (value == null) return ''
  return String(value)
}

const updateNodeBindings = (nextBindings, withHistory = false) => {
  if (!props.node?.id) return

  const updatePayload = {
    dataBinding: nextBindings,
  }

  if (withHistory) {
    nodesStore.updateNodeWithHistory(props.node.id, updatePayload)
    return
  }

  nodesStore.updateNode(props.node.id, updatePayload)
}

const patchBinding = (bindingId, patch) => {
  const nextBindings = cloneDeep(normalizedBindings.value)
  const targetBinding = nextBindings.find((binding) => binding.id === bindingId)
  if (!targetBinding) return

  Object.assign(targetBinding, patch)
  updateNodeBindings(nextBindings)
}

const { ensureLoaded, selectableVariables, getUnlistedTagIds } = useVariableCatalog()
// 只有公式时不会显示变量输入框，需要在这里读取列表。
void ensureLoaded()
const getUnlistedDeps = (binding) => getUnlistedTagIds(getCompiled(binding).deps)
const findVariable = (tagId) => selectableVariables.value.find(({ id }) => id === tagId)
const getTypeHint = (binding) => getBindingTypeHint(binding, findVariable(binding.tagId))

const commitTag = (bindingId, tagId) => {
  if (!props.node?.id) return
  nodesStore.updateNodeWithHistory(
    props.node.id,
    changeNodeBindingTag(props.node, normalizedBindings.value, bindingId, tagId, findVariable),
  )
}

const commitBindingChange = (bindingId, field, value) => {
  const nextBindings = cloneDeep(normalizedBindings.value)
  const targetBinding = nextBindings.find((binding) => binding.id === bindingId)
  if (!targetBinding) return

  const previousProperty = targetBinding.property
  targetBinding[field] = value

  if (field === 'mode') {
    // 只有颜色属性才预填颜色，文本和图片地址留空由用户填写。
    const isColor = targetBinding.valueType === 'color'
    if (value === 'map' && !targetBinding.valueMap) {
      if (isVisibility(targetBinding)) targetBinding.valueMap = { '0': true, '1': false }
      else if (isColor) targetBinding.valueMap = { '0': '#64748b', '1': '#22c55e' }
      else targetBinding.valueMap = { '0': '', '1': '' }
    }
    if (value === 'range' && !targetBinding.ranges) {
      const [low, high] = isVisibility(targetBinding)
        ? [false, true]
        : isColor
          ? ['#22c55e', '#ef4444']
          : ['', '']
      targetBinding.ranges = [{ max: 60, value: low }, { min: 60, value: high }]
    }
    if (value === 'expression' && targetBinding.expression === undefined) {
      targetBinding.expression = targetBinding.tagId ? `\${${targetBinding.tagId}}` : ''
    }
  }

  if (field === 'property') {
    const bindingMeta = bindableProps.value.find((item) => item.key === value)
    targetBinding.valueType = bindingMeta?.valueType || 'text'
    // 原属性的输出（例如颜色）不能当作显示或隐藏，反之也一样。
    if (value === VISIBLE_PROPERTY || previousProperty === VISIBLE_PROPERTY) {
      targetBinding.mode = 'direct'
      delete targetBinding.valueMap
      delete targetBinding.ranges
      delete targetBinding.decimals
      delete targetBinding.format
      targetBinding.fallbackValue = getDefaultFallback(value)
    }
    // 回退值仍是原属性的默认值时，换成新属性的默认值。
    if ((targetBinding.fallbackValue ?? '') === getDefaultFallback(previousProperty)) {
      targetBinding.fallbackValue = getDefaultFallback(value)
    }
    if (!targetBinding.id || targetBinding.id.startsWith('binding-')) {
      targetBinding.id = `binding-${String(value).replaceAll('.', '-')}`
    }
  }

  updateNodeBindings(nextBindings, true)
}

const getPropertyOptions = (currentProperty = '') => {
  return bindableProps.value
    .filter((item) => item.key === currentProperty || !usedProperties.value.has(item.key))
    .map((item) => ({
      label: item.label,
      value: item.key,
    }))
}

const addBinding = () => {
  const [firstAvailableProp] = availableProps.value
  if (!firstAvailableProp) return

  const nextBindings = cloneDeep(normalizedBindings.value)
  nextBindings.push({
    id: `binding-${firstAvailableProp.key.replaceAll('.', '-')}`,
    property: firstAvailableProp.key,
    mode: 'direct',
    tagId: '',
    fallbackValue: getDefaultFallback(firstAvailableProp.key),
    enabled: true,
    valueType: firstAvailableProp.valueType || 'text',
  })
  updateNodeBindings(nextBindings, true)
}

const getMapEntries = (valueMap = {}) => Object.entries(valueMap)

const addMapEntry = (binding) => {
  const valueMap = { ...(binding.valueMap ?? {}) }
  let index = Object.keys(valueMap).length
  let key = `value${index}`
  while (key in valueMap) key = `value${++index}`
  valueMap[key] = isVisibility(binding) ? true : ''
  commitBindingChange(binding.id, 'valueMap', valueMap)
}

const updateMapEntry = (binding, index, field, value) => {
  const entries = getMapEntries(binding.valueMap)
  if (!entries[index]) return
  entries[index][field === 'key' ? 0 : 1] = value
  commitBindingChange(binding.id, 'valueMap', Object.fromEntries(entries))
}

const removeMapEntry = (binding, index) => {
  const entries = getMapEntries(binding.valueMap)
  entries.splice(index, 1)
  commitBindingChange(binding.id, 'valueMap', Object.fromEntries(entries))
}

const addRange = (binding) => {
  const ranges = [...(binding.ranges ?? []), {
    min: 0,
    max: 100,
    value: isVisibility(binding) ? true : binding.valueType === 'color' ? '#22c55e' : '',
  }]
  commitBindingChange(binding.id, 'ranges', ranges)
}

const updateRange = (binding, index, field, value) => {
  const ranges = [...(binding.ranges ?? [])]
  if (!ranges[index]) return
  ranges[index] = {
    ...ranges[index],
    [field]: field === 'value' ? value : value === '' || value === undefined ? undefined : Number(value),
  }
  commitBindingChange(binding.id, 'ranges', ranges)
}

const removeRange = (binding, index) => {
  const ranges = [...(binding.ranges ?? [])]
  ranges.splice(index, 1)
  commitBindingChange(binding.id, 'ranges', ranges)
}

const getSandboxValue = (bindingId, tagId) => {
  return sandboxValues[bindingId]?.[tagId] ?? ''
}

const setSandboxValue = (bindingId, tagId, value) => {
  sandboxValues[bindingId] = {
    ...sandboxValues[bindingId],
    [tagId]: value,
  }
}

const normalizeSandboxValue = (value) => {
  if (value === 'true') return true
  if (value === 'false') return false
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return value
}

const getSandboxOutput = (binding) => {
  const compiled = getCompiled(binding)
  if (!compiled || compiled.error) return '--'

  try {
    const output = compiled.evaluate(
      (tagId) => normalizeSandboxValue(getSandboxValue(binding.id, tagId)),
      binding.fallbackValue,
    )
    if (isVisibility(binding)) {
      return resolveVisibility(output, binding.fallbackValue) ? '显示' : '隐藏'
    }
    if (output === undefined) return '--'
    return typeof output === 'string' ? output : JSON.stringify(output)
  } catch {
    return '--'
  }
}

const removeBinding = (bindingId) => {
  const nextBindings = cloneDeep(normalizedBindings.value).filter(
    (binding) => binding.id !== bindingId,
  )
  updateNodeBindings(nextBindings, true)
}
</script>

<style scoped>
.binding-sandbox {
  padding-top: 4px;
  border-top: 1px dashed #e2e8f0;
}
.binding-sandbox summary {
  color: #64748b;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}
.binding-sandbox-output {
  color: #2563eb;
  word-break: break-all;
}
</style>
