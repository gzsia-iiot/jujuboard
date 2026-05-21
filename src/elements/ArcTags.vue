<template>
  <konva-group :config="groupConfig">
    <konva-rect :config="hitAreaConfig"></konva-rect>
    <konva-rect :config="backgroundConfig"></konva-rect>
    <konva-text :config="textConfig"></konva-text>
  </konva-group>
</template>

<script setup>
import { computed } from 'vue'

const DEFAULT_TEMPLATE = '{value}'
const DEFAULT_FALLBACK_VALUE = '--'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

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

const valueBinding = computed(() => {
  if (!Array.isArray(props.config.dataBinding)) {
    return null
  }

  return props.config.dataBinding.find((binding) => binding.property === 'value') ?? null
})

const currentValue = computed(() => {
  return (
    props.config.bindingValues?.value ?? valueBinding.value?.fallbackValue ?? DEFAULT_FALLBACK_VALUE
  )
})

const displayText = computed(() => {
  const baseValue = normalizeTemplateValue(currentValue.value)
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
</script>
