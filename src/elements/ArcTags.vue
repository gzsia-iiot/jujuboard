<template>
  <konva-group :config="groupConfig">
    <konva-rect :config="hitAreaConfig"></konva-rect>
    <konva-rect :config="backgroundConfig"></konva-rect>
    <konva-text :config="textConfig"></konva-text>
    <konva-text v-if="statusText" :config="statusTextConfig"></konva-text>
  </konva-group>
</template>

<script setup>
import { computed } from 'vue'
import { resolveCommandableDisplay } from './componentStateProtocol.js'
import { resolveTonePalette, TAGS_TONE_PALETTE_DEFAULTS } from './tonePalette.js'
import { useSnapshotVisualState } from './useSnapshotVisualState.js'

const DEFAULT_TEMPLATE = '{value}'
const DEFAULT_FALLBACK_VALUE = '--'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const { visualState } = useSnapshotVisualState({
  configSource: () => props.config,
  property: 'value',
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

const displayState = computed(() => {
  return resolveCommandableDisplay({
    visualState: visualState.value,
    commandFeedback: { state: 'idle' },
  })
})

const statusText = computed(() => displayState.value.statusText)

const currentValue = computed(() => {
  return (
    props.config.bindingValues?.value ?? valueBinding.value?.fallbackValue ?? DEFAULT_FALLBACK_VALUE
  )
})

const displayText = computed(() => {
  const baseValue = normalizeTemplateValue(currentValue.value)
  return applyTemplate(props.config.text, baseValue)
})

const getPalette = () => {
  return resolveTonePalette(displayState.value.tone, {
    offline: {
      backgroundFill: TAGS_TONE_PALETTE_DEFAULTS.offline.backgroundFill,
      stroke: TAGS_TONE_PALETTE_DEFAULTS.offline.stroke,
      textFill: TAGS_TONE_PALETTE_DEFAULTS.offline.textFill,
      statusFill: TAGS_TONE_PALETTE_DEFAULTS.offline.statusFill,
    },
    error: {
      backgroundFill: TAGS_TONE_PALETTE_DEFAULTS.error.backgroundFill,
      stroke: TAGS_TONE_PALETTE_DEFAULTS.error.stroke,
      textFill: TAGS_TONE_PALETTE_DEFAULTS.error.textFill,
      statusFill: TAGS_TONE_PALETTE_DEFAULTS.error.statusFill,
    },
    warning: {
      backgroundFill: TAGS_TONE_PALETTE_DEFAULTS.warning.backgroundFill,
      stroke: TAGS_TONE_PALETTE_DEFAULTS.warning.stroke,
      textFill: TAGS_TONE_PALETTE_DEFAULTS.warning.textFill,
      statusFill: TAGS_TONE_PALETTE_DEFAULTS.warning.statusFill,
    },
    normal: {
      backgroundFill:
        props.config.backgroundFill || TAGS_TONE_PALETTE_DEFAULTS.normal.backgroundFill,
      stroke: props.config.stroke || TAGS_TONE_PALETTE_DEFAULTS.normal.stroke,
      textFill: props.config.fill || TAGS_TONE_PALETTE_DEFAULTS.normal.textFill,
      statusFill: TAGS_TONE_PALETTE_DEFAULTS.normal.statusFill,
    },
  })
}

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
  const palette = getPalette()

  return {
    x: 0,
    y: 0,
    width: Math.max(1, Number(props.config.width) || 150),
    height: Math.max(1, Number(props.config.height) || 40),
    fill: palette.backgroundFill,
    stroke: palette.stroke,
    strokeWidth: Number(props.config.strokeWidth) || 1,
    cornerRadius: Number.isFinite(cornerRadius) ? Math.max(0, cornerRadius) : 0,
    opacity: props.config.opacity,
    visible: props.config.properties?.visible ?? true,
    listening: false,
  }
})

const textConfig = computed(() => {
  const palette = getPalette()
  const hasStatusText = Boolean(statusText.value)

  return {
    x: 0,
    y: hasStatusText ? 2 : 0,
    width: Math.max(1, Number(props.config.width) || 150),
    height: hasStatusText
      ? Math.max(1, (Number(props.config.height) || 40) - 16)
      : Math.max(1, Number(props.config.height) || 40),
    padding: Number(props.config.padding) || 12,
    align: props.config.align || 'center',
    verticalAlign: 'middle',
    text: displayText.value,
    fontSize: Number(props.config.fontSize) || 22,
    fontStyle: props.config.fontStyle || 'normal',
    fontFamily: props.config.fontFamily || 'Arial',
    fill: palette.textFill,
    lineHeight: Number(props.config.lineHeight) || 1.2,
    opacity: props.config.opacity,
    wrap: 'word',
    ellipsis: true,
    visible: props.config.properties?.visible ?? true,
    listening: false,
  }
})

const statusTextConfig = computed(() => {
  const palette = getPalette()

  return {
    x: 0,
    y: Math.max(0, (Number(props.config.height) || 40) - 18),
    width: Math.max(1, Number(props.config.width) || 150),
    height: 16,
    padding: Number(props.config.padding) || 12,
    align: props.config.align || 'center',
    verticalAlign: 'middle',
    text: statusText.value,
    fontSize: Math.max(10, Math.min(12, (Number(props.config.fontSize) || 22) * 0.5)),
    fontStyle: 'normal',
    fontFamily: props.config.fontFamily || 'Arial',
    fill: palette.statusFill,
    opacity: props.config.opacity,
    wrap: 'none',
    ellipsis: true,
    visible: props.config.properties?.visible ?? true,
    listening: false,
  }
})
</script>
