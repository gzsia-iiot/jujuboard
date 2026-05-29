<template>
  <konva-group :config="groupConfig">
    <konva-rect :config="hitAreaConfig"></konva-rect>
    <konva-rect :config="backgroundConfig"></konva-rect>
    <konva-text :config="textConfig"></konva-text>
    <konva-text v-if="statusText" :config="statusTextConfig"></konva-text>
  </konva-group>
</template>

<script setup>
import { computed, onUnmounted, ref } from 'vue'

const DEFAULT_TEMPLATE = '{value}'
const DEFAULT_FALLBACK_VALUE = '--'
const DEFAULT_STALE_MS = 15000
const OFFLINE_STATES = new Set(['disconnected', 'offline', 'error', 'disabled'])
const BAD_QUALITY_VALUES = new Set(['bad', 'error', 'not-connected'])
const UNCERTAIN_QUALITY_VALUES = new Set(['uncertain'])

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const now = ref(Date.now())
const timer = window.setInterval(() => {
  now.value = Date.now()
}, 1000)

onUnmounted(() => {
  window.clearInterval(timer)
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

const valueSnapshot = computed(() => {
  const snapshot = props.config.bindingSnapshots?.value
  return snapshot && typeof snapshot === 'object' ? snapshot : null
})

const normalizeStatusValue = (value) => {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

const staleThresholdMs = computed(() => {
  const nextValue = Number(props.config.staleMs)
  return Number.isFinite(nextValue) && nextValue > 0 ? nextValue : DEFAULT_STALE_MS
})

const snapshotTimestampMs = computed(() => {
  const timestamp = valueSnapshot.value?.timestamp
  if (typeof timestamp !== 'string' || !timestamp.trim()) {
    return Number.NaN
  }

  return Date.parse(timestamp)
})

const transportState = computed(() => {
  return normalizeStatusValue(props.config.runtimeContext?.previewRuntime?.transportState)
})

const connectionState = computed(() => {
  return normalizeStatusValue(valueSnapshot.value?.connectionState) || transportState.value
})

const quality = computed(() => normalizeStatusValue(valueSnapshot.value?.quality))

const isOffline = computed(() => {
  return OFFLINE_STATES.has(connectionState.value)
})

const isBadQuality = computed(() => {
  if (isOffline.value) {
    return false
  }

  return BAD_QUALITY_VALUES.has(quality.value) || UNCERTAIN_QUALITY_VALUES.has(quality.value)
})

const isStale = computed(() => {
  if (isOffline.value || Number.isNaN(snapshotTimestampMs.value)) {
    return false
  }

  return now.value - snapshotTimestampMs.value > staleThresholdMs.value
})

const formatTimestamp = (value) => {
  const timestampMs = Date.parse(value)
  if (Number.isNaN(timestampMs)) {
    return ''
  }

  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(timestampMs)
}

const statusLabel = computed(() => {
  if (isOffline.value) {
    return '离线'
  }

  if (BAD_QUALITY_VALUES.has(quality.value)) {
    return '坏质量'
  }

  if (UNCERTAIN_QUALITY_VALUES.has(quality.value)) {
    return '质量不确定'
  }

  if (isStale.value) {
    return '陈旧值'
  }

  return ''
})

const timestampLabel = computed(() => {
  const timestamp = valueSnapshot.value?.timestamp
  return typeof timestamp === 'string' ? formatTimestamp(timestamp) : ''
})

const statusText = computed(() => {
  const parts = [statusLabel.value, timestampLabel.value].filter(Boolean)
  return parts.join(' · ')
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

const getPalette = () => {
  if (isOffline.value) {
    return {
      backgroundFill: '#f8fafc',
      stroke: '#94a3b8',
      textFill: '#64748b',
      statusFill: '#475569',
    }
  }

  if (BAD_QUALITY_VALUES.has(quality.value) || UNCERTAIN_QUALITY_VALUES.has(quality.value)) {
    return {
      backgroundFill: '#fef2f2',
      stroke: '#ef4444',
      textFill: '#991b1b',
      statusFill: '#b91c1c',
    }
  }

  if (isStale.value) {
    return {
      backgroundFill: '#fff7ed',
      stroke: '#f59e0b',
      textFill: '#9a3412',
      statusFill: '#c2410c',
    }
  }

  return {
    backgroundFill: props.config.backgroundFill || '#ffffff',
    stroke: props.config.stroke || '#d1d5db',
    textFill: props.config.fill || '#111827',
    statusFill: '#6b7280',
  }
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
