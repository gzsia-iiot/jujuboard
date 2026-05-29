<template>
  <konva-group :config="groupConfig" @click="handleClick">
    <konva-rect :config="buttonConfig"></konva-rect>
    <konva-text :config="labelConfig"></konva-text>
    <konva-text v-if="statusText" :config="statusTextConfig"></konva-text>
  </konva-group>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { createButtonCommandPayload, shouldSwallowButtonNodeClick } from './buttonCommand.js'
import { DEFAULT_STALE_MS, resolveSnapshotVisualState } from './snapshotVisualState.js'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const now = ref(Date.now())
const commandState = ref('idle')
const commandMessage = ref('')
let timer = null

onMounted(() => {
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  if (timer) {
    window.clearInterval(timer)
  }
})

const currentValue = computed(() => props.config.bindingValues?.value ?? false)
const valueSnapshot = computed(() => props.config.bindingSnapshots?.value ?? null)
const valueBinding = computed(() => {
  if (!Array.isArray(props.config.dataBinding)) {
    return null
  }

  return props.config.dataBinding.find((binding) => binding.property === 'value') ?? null
})

const staleMs = computed(() => {
  const nextValue = Number(props.config.staleMs)
  return Number.isFinite(nextValue) && nextValue > 0 ? nextValue : DEFAULT_STALE_MS
})

const visualState = computed(() =>
  resolveSnapshotVisualState({
    snapshot: valueSnapshot.value,
    transportState: props.config.runtimeContext?.previewRuntime?.transportState,
    staleMs: staleMs.value,
    now: now.value,
  }),
)

const isActive = computed(() => {
  const value = currentValue.value
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on'
})

const isPreviewMode = computed(() => props.config.runtimeContext?.mode === 'preview')
const executeCommand = computed(() => props.config.runtimeContext?.previewRuntime?.executeCommand)
const directCommandEnabled = computed(() => {
  return (
    props.config.directCommandEnabled !== false &&
    isPreviewMode.value &&
    typeof executeCommand.value === 'function' &&
    commandTopic.value.length > 0
  )
})
const commandTopic = computed(() =>
  typeof props.config.commandTopic === 'string' ? props.config.commandTopic.trim() : '',
)
const swallowNodeClickAction = computed(() => props.config.swallowNodeClickAction !== false)
const boundTagId = computed(() => {
  return typeof valueBinding.value?.tagId === 'string' ? valueBinding.value.tagId.trim() : ''
})
const buttonDisabled = computed(() => {
  return visualState.value.isOffline || commandState.value === 'sending'
})

const palette = computed(() => {
  if (visualState.value.isOffline) {
    return {
      backgroundFill: props.config.offlineFill || '#cbd5e1',
      stroke: props.config.offlineStroke || '#94a3b8',
      textFill: props.config.offlineTextFill || '#475569',
      statusFill: '#475569',
    }
  }

  if (visualState.value.isBadQuality || visualState.value.isUncertainQuality) {
    return {
      backgroundFill: props.config.errorFill || '#fecaca',
      stroke: props.config.errorStroke || '#ef4444',
      textFill: props.config.errorTextFill || '#991b1b',
      statusFill: '#b91c1c',
    }
  }

  if (visualState.value.isStale) {
    return {
      backgroundFill: props.config.staleFill || '#fed7aa',
      stroke: props.config.staleStroke || '#f59e0b',
      textFill: props.config.staleTextFill || '#9a3412',
      statusFill: '#c2410c',
    }
  }

  if (isActive.value) {
    return {
      backgroundFill: props.config.activeFill || '#2563eb',
      stroke: props.config.activeStroke || '#1d4ed8',
      textFill: props.config.activeTextFill || '#ffffff',
      statusFill: 'rgba(255, 255, 255, 0.85)',
    }
  }

  return {
    backgroundFill: props.config.backgroundFill || '#f8fafc',
    stroke: props.config.stroke || '#cbd5e1',
    textFill: props.config.fill || '#0f172a',
    statusFill: '#64748b',
  }
})

const statusText = computed(() => {
  if (commandState.value === 'sending') {
    return '执行中...'
  }

  if (commandMessage.value) {
    return commandMessage.value
  }

  return visualState.value.statusText
})

const handleClick = async (event) => {
  if (
    shouldSwallowButtonNodeClick({
      directCommandEnabled: directCommandEnabled.value,
      swallowNodeClickAction: swallowNodeClickAction.value,
    })
  ) {
    event.cancelBubble = true
    event.evt?.stopPropagation?.()
  }

  if (!directCommandEnabled.value || buttonDisabled.value) {
    return
  }

  commandState.value = 'sending'
  commandMessage.value = ''

  try {
    const result = await executeCommand.value({
      topic: commandTopic.value,
      payload: createButtonCommandPayload({
        currentValue: currentValue.value,
        commandValueMode: props.config.commandValueMode,
        commandValueKey: props.config.commandValueKey,
        tagId: boundTagId.value,
      }),
    })

    commandState.value = result?.ok ? 'success' : 'error'
    commandMessage.value = result?.message || (result?.ok ? '命令已发送' : '命令发送失败')
  } catch (error) {
    commandState.value = 'error'
    commandMessage.value = error instanceof Error ? error.message : '命令发送失败'
  }
}

const groupConfig = computed(() => ({
  ...props.config,
  width: Math.max(90, Number(props.config.width) || 140),
  height: Math.max(40, Number(props.config.height) || 52),
}))

const buttonConfig = computed(() => ({
  x: 0,
  y: 0,
  width: groupConfig.value.width,
  height: groupConfig.value.height,
  fill: palette.value.backgroundFill,
  stroke: palette.value.stroke,
  strokeWidth: Number(props.config.strokeWidth) || 1,
  cornerRadius: Math.max(0, Number(props.config.cornerRadius) || 12),
  opacity: buttonDisabled.value ? 0.72 : props.config.opacity,
  visible: props.config.properties?.visible ?? true,
  listening: true,
  shadowColor: isActive.value ? palette.value.backgroundFill : '#000000',
  shadowBlur: isActive.value ? 16 : 6,
  shadowOpacity: isActive.value ? 0.28 : 0.12,
  shadowOffsetY: isActive.value ? 6 : 2,
}))

const labelConfig = computed(() => {
  const hasStatusText = Boolean(statusText.value)

  return {
    x: 0,
    y: hasStatusText ? 4 : 0,
    width: groupConfig.value.width,
    height: hasStatusText ? groupConfig.value.height - 18 : groupConfig.value.height,
    padding: Number(props.config.padding) || 12,
    text: props.config.text || '按钮',
    fontSize: Number(props.config.fontSize) || 15,
    fontFamily: props.config.fontFamily || 'Arial',
    fontStyle: 'bold',
    fill: palette.value.textFill,
    verticalAlign: 'middle',
    align: props.config.align || 'center',
    opacity: buttonDisabled.value ? 0.72 : props.config.opacity,
    visible: props.config.properties?.visible ?? true,
    listening: false,
  }
})

const statusTextConfig = computed(() => ({
  x: 0,
  y: Math.max(0, groupConfig.value.height - 18),
  width: groupConfig.value.width,
  height: 16,
  padding: Number(props.config.padding) || 12,
  text: statusText.value,
  fontSize: 11,
  fontFamily: props.config.fontFamily || 'Arial',
  fill: palette.value.statusFill,
  verticalAlign: 'middle',
  align: props.config.align || 'center',
  opacity: buttonDisabled.value ? 0.72 : props.config.opacity,
  visible: props.config.properties?.visible ?? true,
  listening: false,
}))
</script>
