<template>
  <konva-group :config="groupConfig">
    <konva-rect :config="hitAreaConfig"></konva-rect>
    <konva-rect :config="backgroundConfig"></konva-rect>
    <konva-text :config="textConfig"></konva-text>
  </konva-group>
</template>

<script setup>
import { computed, onUnmounted, watch } from 'vue'
import { useVariableBindingsStore } from '@/store/modules/useVariableBindings'
import { useRealtimeDataStore } from '@/store/modules/useRealtimeData'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'

const DEFAULT_TEMPLATE = '{value}'
const DEFAULT_FALLBACK_VALUE = '--'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const variableBindingsStore = useVariableBindingsStore()
const realtimeDataStore = useRealtimeDataStore()
const settingsStore = useEditorSettingsStore()

const normalizeTemplateValue = (value) => {
  if (value == null || value === '') {
    return DEFAULT_FALLBACK_VALUE
  }

  return String(value)
}

const applyTemplate = (template, value) => {
  const nextTemplate = typeof template === 'string' && template.length ? template : DEFAULT_TEMPLATE
  return nextTemplate.includes('{value}') ? nextTemplate.replaceAll('{value}', value) : nextTemplate
}

const bindingId = computed(() => `node:${props.config.id}`)
const bindingConfig = computed(() => props.config.dataBinding ?? null)
const selectedGlobalVariable = computed(() => {
  const variableKey = bindingConfig.value?.variableKey
  if (!variableKey) return null
  return settingsStore.variableCenter.variables.find((item) => item.key === variableKey) ?? null
})
const currentValue = computed(() => {
  const variableKey = bindingConfig.value?.variableKey
  const fallbackValue =
    bindingConfig.value?.fallbackValue ||
    selectedGlobalVariable.value?.fallbackValue ||
    DEFAULT_FALLBACK_VALUE

  return realtimeDataStore.getValue(variableKey, fallbackValue)
})
const currentError = computed(() => {
  const variableKey = bindingConfig.value?.variableKey
  return realtimeDataStore.getError(variableKey)
})

const displayText = computed(() => {
  const baseValue = currentError.value || normalizeTemplateValue(currentValue.value)
  return applyTemplate(props.config.text, baseValue)
})

const groupConfig = computed(() => {
  return {
    ...props.config,
    width: Math.max(1, Number(props.config.width) || 150),
    height: Math.max(1, Number(props.config.height) || 40),
  }
})

const hitAreaConfig = computed(() => {
  return {
    x: 0,
    y: 0,
    width: Math.max(1, Number(props.config.width) || 150),
    height: Math.max(1, Number(props.config.height) || 40),
    fill: 'rgba(0, 0, 0, 0.001)',
    strokeWidth: 0,
    opacity: props.config.opacity,
    visible: props.config.properties?.visible ?? true,
    listening: true,
  }
})

const backgroundConfig = computed(() => {
  const cornerRadius = Number(props.config.cornerRadius)

  return {
    x: 0,
    y: 0,
    width: Math.max(1, Number(props.config.width) || 150),
    height: Math.max(1, Number(props.config.height) || 40),
    fill: props.config.backgroundFill || '#ffffff',
    stroke: props.config.stroke || '#d1d5db',
    strokeWidth: Number(props.config.strokeWidth) || 1,
    cornerRadius: Number.isFinite(cornerRadius) ? Math.max(0, cornerRadius) : 0,
    opacity: props.config.opacity,
    visible: props.config.properties?.visible ?? true,
    listening: false,
  }
})

const textConfig = computed(() => {
  return {
    x: 0,
    y: 0,
    width: Math.max(1, Number(props.config.width) || 150),
    height: Math.max(1, Number(props.config.height) || 40),
    padding: Number(props.config.padding) || 12,
    align: props.config.align || 'center',
    verticalAlign: 'middle',
    text: displayText.value,
    fontSize: Number(props.config.fontSize) || 22,
    fontStyle: props.config.fontStyle || 'normal',
    fontFamily: props.config.fontFamily || 'Arial',
    fill: props.config.fill || '#111827',
    lineHeight: Number(props.config.lineHeight) || 1.2,
    opacity: props.config.opacity,
    wrap: 'word',
    ellipsis: true,
    visible: props.config.properties?.visible ?? true,
    listening: false,
  }
})

watch(
  () => ({ binding: bindingConfig.value, variable: selectedGlobalVariable.value }),
  ({ binding: value }) => {
    variableBindingsStore.registerBinding(bindingId.value, value)
  },
  { deep: true, immediate: true },
)

onUnmounted(() => {
  variableBindingsStore.unregisterBinding(bindingId.value)
})
</script>
