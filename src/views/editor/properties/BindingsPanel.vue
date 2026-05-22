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

        <ar-input
          size="small"
          placeholder="变量 ID"
          :model-value="binding.variableId"
          @update:model-value="(value) => patchBinding(binding.id, { variableId: value })"
          @change="(value) => commitBindingChange(binding.id, 'variableId', value)"
        />

        <ar-input
          size="small"
          placeholder="空值回退"
          :model-value="stringifyFallback(binding.fallbackValue)"
          @update:model-value="(value) => patchBinding(binding.id, { fallbackValue: value })"
          @change="(value) => commitBindingChange(binding.id, 'fallbackValue', value)"
        />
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
import { computed } from 'vue'
import { cloneDeep } from 'lodash-es'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { getBindablePropsForComponent } from '@/elements/builtInElements'
import { normalizeDataBindings } from '@/utils/propertyBindings'

const props = defineProps({
  node: {
    type: Object,
    default: null,
  },
})

const nodesStore = useEditorNodesStore()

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

  if (field === 'property') {
    const bindingMeta = bindableProps.value.find((item) => item.key === value)
    targetBinding.valueType = bindingMeta?.valueType || 'text'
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
    variableId: '',
    fallbackValue: '',
    enabled: true,
    valueType: firstAvailableProp.valueType || 'text',
  })
  updateNodeBindings(nextBindings, true)
}

const removeBinding = (bindingId) => {
  const nextBindings = cloneDeep(normalizedBindings.value).filter(
    (binding) => binding.id !== bindingId,
  )
  updateNodeBindings(nextBindings, true)
}
</script>
