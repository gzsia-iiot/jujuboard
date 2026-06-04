<template>
  <konva-group :config="groupConfig" @click="handleClick">
    <konva-rect :config="buttonConfig"></konva-rect>
    <konva-text :config="labelConfig"></konva-text>
    <konva-text v-if="statusText" :config="statusTextConfig"></konva-text>
  </konva-group>
</template>

<script setup>
import { computed, ref } from 'vue'
import {
  createButtonCommandPayload,
  resolveButtonCommandValue,
  shouldSwallowButtonNodeClick,
} from './buttonCommand.js'
import {
  createCommandFeedback,
  createCommandFeedbackFromResult,
  isCommandFeedbackSending,
  resolveCommandableDisplay,
} from './componentStateProtocol.js'
import { BUTTON_TONE_PALETTE_DEFAULTS, resolveTonePalette } from './tonePalette.js'
import { useSnapshotVisualState } from './useSnapshotVisualState.js'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const commandFeedback = ref(createCommandFeedback())
const { visualState } = useSnapshotVisualState({
  configSource: () => props.config,
  property: 'value',
})

const currentValue = computed(() => props.config.bindingValues?.value ?? false)
const valueBinding = computed(() => {
  if (!Array.isArray(props.config.dataBinding)) {
    return null
  }

  return props.config.dataBinding.find((binding) => binding.property === 'value') ?? null
})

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
const previewRuntime = computed(() => props.config.runtimeContext?.previewRuntime ?? null)
const syncCommandSnapshot = computed(() => previewRuntime.value?.syncCommandSnapshot)
const reportCommandResult = computed(() => previewRuntime.value?.reportCommandResult)
const buttonDisabled = computed(() => {
  return visualState.value.isOffline || isCommandFeedbackSending(commandFeedback.value)
})

const displayState = computed(() => {
  return resolveCommandableDisplay({
    visualState: visualState.value,
    commandFeedback: commandFeedback.value,
    statusTextOptions: {
      sendingText: '执行中...',
      successText: '命令已发送',
      errorText: '命令发送失败',
    },
  })
})

const palette = computed(() => {
  const paletteByTone = {
    offline: {
      backgroundFill:
        props.config.offlineFill || BUTTON_TONE_PALETTE_DEFAULTS.offline.backgroundFill,
      stroke: props.config.offlineStroke || BUTTON_TONE_PALETTE_DEFAULTS.offline.stroke,
      textFill: props.config.offlineTextFill || BUTTON_TONE_PALETTE_DEFAULTS.offline.textFill,
      statusFill: BUTTON_TONE_PALETTE_DEFAULTS.offline.statusFill,
    },
    error: {
      backgroundFill: props.config.errorFill || BUTTON_TONE_PALETTE_DEFAULTS.error.backgroundFill,
      stroke: props.config.errorStroke || BUTTON_TONE_PALETTE_DEFAULTS.error.stroke,
      textFill: props.config.errorTextFill || BUTTON_TONE_PALETTE_DEFAULTS.error.textFill,
      statusFill: BUTTON_TONE_PALETTE_DEFAULTS.error.statusFill,
    },
    warning: {
      backgroundFill: props.config.staleFill || BUTTON_TONE_PALETTE_DEFAULTS.warning.backgroundFill,
      stroke: props.config.staleStroke || BUTTON_TONE_PALETTE_DEFAULTS.warning.stroke,
      textFill: props.config.staleTextFill || BUTTON_TONE_PALETTE_DEFAULTS.warning.textFill,
      statusFill: BUTTON_TONE_PALETTE_DEFAULTS.warning.statusFill,
    },
    success: {
      backgroundFill:
        props.config.activeFill || BUTTON_TONE_PALETTE_DEFAULTS.success.backgroundFill,
      stroke: props.config.activeStroke || BUTTON_TONE_PALETTE_DEFAULTS.success.stroke,
      textFill: props.config.activeTextFill || BUTTON_TONE_PALETTE_DEFAULTS.success.textFill,
      statusFill: BUTTON_TONE_PALETTE_DEFAULTS.success.statusFill,
    },
    normal: {
      backgroundFill:
        props.config.backgroundFill || BUTTON_TONE_PALETTE_DEFAULTS.normal.backgroundFill,
      stroke: props.config.stroke || BUTTON_TONE_PALETTE_DEFAULTS.normal.stroke,
      textFill: props.config.fill || BUTTON_TONE_PALETTE_DEFAULTS.normal.textFill,
      statusFill: BUTTON_TONE_PALETTE_DEFAULTS.normal.statusFill,
    },
  }

  const tone =
    displayState.value.tone === 'success' || isActive.value ? 'success' : displayState.value.tone
  return resolveTonePalette(tone, paletteByTone)
})

const statusText = computed(() => {
  return displayState.value.statusText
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

  commandFeedback.value = createCommandFeedback({ state: 'sending' })

  const commandValue = resolveButtonCommandValue({
    currentValue: currentValue.value,
    commandValueMode: props.config.commandValueMode,
  })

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

    commandFeedback.value = createCommandFeedbackFromResult(result, {
      successMessage: '命令已发送',
      errorMessage: '命令发送失败',
    })

    reportCommandResult.value?.({
      source: 'arc-button',
      topic: commandTopic.value,
      tagId: boundTagId.value,
      value: commandValue,
      result,
    })

    syncCommandSnapshot.value?.({
      tagId: boundTagId.value,
      value: commandValue,
      result,
    })
  } catch (error) {
    commandFeedback.value = createCommandFeedback({
      state: 'error',
      message: error instanceof Error ? error.message : '命令发送失败',
    })

    reportCommandResult.value?.({
      source: 'arc-button',
      topic: commandTopic.value,
      tagId: boundTagId.value,
      value: commandValue,
      result: {
        ok: false,
        message: error instanceof Error ? error.message : '命令发送失败',
      },
    })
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
