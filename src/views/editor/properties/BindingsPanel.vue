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

        <div v-if="(binding.mode || 'direct') !== 'expression'" class="flex items-center gap-2">
          <div class="flex-1 min-w-0">
            <ar-select
              v-if="showRemoteTagSelector"
              size="small"
              allow-search
              allow-clear
              :loading="isTagCatalogLoading"
              placeholder="选择 Tag"
              :model-value="binding.tagId"
              :options="getTagOptions(binding.tagId)"
              @change="(value) => commitBindingChange(binding.id, 'tagId', value || '')"
            />
            <ar-input
              v-else
              size="small"
              placeholder="Tag ID"
              :model-value="binding.tagId"
              @update:model-value="(value) => patchBinding(binding.id, { tagId: value })"
              @change="(value) => commitBindingChange(binding.id, 'tagId', value)"
            />
          </div>
          <ar-button size="small" type="outline" @click="openVariableSelector(binding)">
            选择
          </ar-button>
        </div>

        <div v-if="tagCatalogLoadError" class="text-xs text-amber-600 pl-1">
          {{ tagCatalogLoadError }}，当前回退为手动输入。
        </div>

        <template v-if="(binding.mode || 'direct') === 'direct'">
          <div class="grid grid-cols-2 gap-2">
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
        </template>

        <template v-else-if="binding.mode === 'map'">
          <div class="space-y-2">
            <div
              v-for="(entry, index) in getMapEntries(binding.valueMap)"
              :key="index"
              class="flex items-center gap-2"
            >
              <ar-input
                size="small"
                placeholder="原始值"
                :model-value="entry[0]"
                @change="(value) => updateMapEntry(binding, index, 'key', value)"
              />
              <ar-input
                size="small"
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
              class="grid grid-cols-[1fr_1fr_1.2fr_auto] gap-2"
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
              <ar-input
                size="small"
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
            placeholder="例：${pump_01.voltage} * ${pump_01.current} / 1000"
            :model-value="binding.expression"
            @update:model-value="(value) => patchBinding(binding.id, { expression: value })"
            @change="(value) => commitBindingChange(binding.id, 'expression', value)"
          />
          <div class="text-xs text-gray-400">
            依赖：{{ getCompiled(binding).deps.join('、') || '暂未识别' }}
          </div>
        </template>

        <ar-input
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
            <div v-if="getCompiled(binding).error" class="text-xs text-red-600">
              {{ getCompiled(binding).error }}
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

    <VariableSelectorDialog
      v-model:visible="variableSelectorVisible"
      :current-value="activeBinding?.tagId || ''"
      :variables="variables"
      @select="handleVariableSelect"
    />
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { cloneDeep } from 'lodash-es'
import { useVariableCatalog } from '@/variables/useVariableCatalog'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { getBindablePropsForComponent } from '@/elements/builtInElements'
import { normalizeDataBindings } from '@/utils/propertyBindings'
import VariableSelectorDialog from '@/variables/VariableSelectorDialog.vue'
import { compileBinding } from '@/core/bindings/BindingCompiler'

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
const {
  tagOptions,
  isLoading: isTagCatalogLoading,
  loadError: tagCatalogLoadError,
  ensureLoaded,
  variables,
} = useVariableCatalog()

void ensureLoaded()

const bindableProps = computed(() => {
  if (!props.node) return []

  if (Array.isArray(props.node.bindableProps) && props.node.bindableProps.length) {
    return props.node.bindableProps
  }

  return getBindablePropsForComponent(props.node.component)
})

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
    compileBinding(binding.id, binding),
  ]))
})
const getCompiled = (binding) => compiledBindings.value.get(binding.id)

const variableSelectorVisible = ref(false)
const activeBindingId = ref('')
const activeBinding = computed(() =>
  normalizedBindings.value.find((binding) => binding.id === activeBindingId.value),
)

const usedProperties = computed(
  () => new Set(normalizedBindings.value.map((binding) => binding.property)),
)

const availableProps = computed(() => {
  return bindableProps.value.filter((item) => !usedProperties.value.has(item.key))
})

const stringifyFallback = (value) => {
  if (value == null) return ''
  return String(value)
}

const showRemoteTagSelector = computed(() => {
  return isTagCatalogLoading.value || tagOptions.value.length > 0
})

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

const commitBindingChange = (bindingId, field, value) => {
  const nextBindings = cloneDeep(normalizedBindings.value)
  const targetBinding = nextBindings.find((binding) => binding.id === bindingId)
  if (!targetBinding) return

  targetBinding[field] = value

  if (field === 'mode') {
    if (value === 'map' && !targetBinding.valueMap) {
      targetBinding.valueMap = { '0': '#64748b', '1': '#22c55e' }
    }
    if (value === 'range' && !targetBinding.ranges) {
      targetBinding.ranges = [
        { max: 60, value: '#22c55e' },
        { min: 60, value: '#ef4444' },
      ]
    }
    if (value === 'expression' && targetBinding.expression === undefined) {
      targetBinding.expression = targetBinding.tagId ? `\${${targetBinding.tagId}}` : ''
    }
  }

  if (field === 'property') {
    const bindingMeta = bindableProps.value.find((item) => item.key === value)
    targetBinding.valueType = bindingMeta?.valueType || 'text'
    if (!targetBinding.id || targetBinding.id.startsWith('binding-')) {
      targetBinding.id = `binding-${String(value).replaceAll('.', '-')}`
    }
  }

  updateNodeBindings(nextBindings, true)
}

const openVariableSelector = (binding) => {
  activeBindingId.value = binding.id
  variableSelectorVisible.value = true
}

const handleVariableSelect = (variable) => {
  if (!activeBindingId.value) return
  commitBindingChange(activeBindingId.value, 'tagId', variable.id)
  activeBindingId.value = ''
}

const getPropertyOptions = (currentProperty = '') => {
  return bindableProps.value
    .filter((item) => item.key === currentProperty || !usedProperties.value.has(item.key))
    .map((item) => ({
      label: item.label,
      value: item.key,
    }))
}

const getTagOptions = (currentTagId = '') => {
  const options = [...tagOptions.value]

  if (currentTagId && !options.some((item) => item.value === currentTagId)) {
    options.unshift({
      label: currentTagId,
      value: currentTagId,
    })
  }

  return options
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
    fallbackValue: '',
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
  valueMap[key] = ''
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
  const ranges = [...(binding.ranges ?? []), { min: 0, max: 100, value: '#22c55e' }]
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
