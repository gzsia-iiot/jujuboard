<template>
  <konva-group :config="groupConfig">
    <konva-rect :config="hitAreaConfig"></konva-rect>
    <KonvaDomOverlay :group-props="overlayGroupConfig" :div-props="overlayDivProps">
      <div :style="containerStyle">
        <div :style="labelStyle">{{ props.config.label || '数值输入' }}</div>

        <div :style="controlRowStyle">
          <input
            :value="draftValue"
            type="number"
            :min="minValue"
            :max="maxValue"
            :step="stepValue"
            :disabled="inputDisabled"
            :style="inputStyle"
            @focus="handleFocus"
            @blur="handleBlur"
            @input="handleInput"
            @keydown.enter.prevent="commitDraft"
          />

          <button type="button" :disabled="writeDisabled" :style="buttonStyle" @click="commitDraft">
            写入
          </button>
        </div>

        <div v-if="statusText" :style="statusStyle">{{ statusText }}</div>
      </div>
    </KonvaDomOverlay>
  </konva-group>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { KonvaDomOverlay } from '@/components/KonvaDomOverlay.js'
import { DEFAULT_STALE_MS, resolveSnapshotVisualState } from './snapshotVisualState.js'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const now = ref(Date.now())
const draftValue = ref('')
const isEditing = ref(false)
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

const valueBinding = computed(() => {
  if (!Array.isArray(props.config.dataBinding)) {
    return null
  }

  return props.config.dataBinding.find((binding) => binding.property === 'value') ?? null
})

const snapshot = computed(() => props.config.bindingSnapshots?.value ?? null)

const staleMs = computed(() => {
  const nextValue = Number(props.config.staleMs)
  return Number.isFinite(nextValue) && nextValue > 0 ? nextValue : DEFAULT_STALE_MS
})

const visualState = computed(() =>
  resolveSnapshotVisualState({
    snapshot: snapshot.value,
    transportState: props.config.runtimeContext?.previewRuntime?.transportState,
    staleMs: staleMs.value,
    now: now.value,
  }),
)

const currentValue = computed(() => {
  const value = props.config.bindingValues?.value ?? valueBinding.value?.fallbackValue ?? ''
  return value == null ? '' : String(value)
})

watch(
  currentValue,
  (nextValue) => {
    if (!isEditing.value) {
      draftValue.value = nextValue
    }
  },
  { immediate: true },
)

const isPreviewMode = computed(() => props.config.runtimeContext?.mode === 'preview')
const executeCommand = computed(() => props.config.runtimeContext?.previewRuntime?.executeCommand)
const commandTopic = computed(() =>
  typeof props.config.commandTopic === 'string' ? props.config.commandTopic.trim() : '',
)

const boundTagId = computed(() => {
  return typeof valueBinding.value?.tagId === 'string' ? valueBinding.value.tagId.trim() : ''
})

const minValue = computed(() => {
  const nextValue = Number(props.config.min)
  return Number.isFinite(nextValue) ? nextValue : undefined
})

const maxValue = computed(() => {
  const nextValue = Number(props.config.max)
  return Number.isFinite(nextValue) ? nextValue : undefined
})

const stepValue = computed(() => {
  const nextValue = Number(props.config.step)
  return Number.isFinite(nextValue) && nextValue > 0 ? nextValue : 1
})

const precision = computed(() => {
  const nextValue = Number(props.config.precision)
  return Number.isInteger(nextValue) && nextValue >= 0 ? nextValue : 0
})

const canWrite = computed(() => {
  return (
    isPreviewMode.value && typeof executeCommand.value === 'function' && Boolean(commandTopic.value)
  )
})

const inputDisabled = computed(
  () => !canWrite.value || visualState.value.isOffline || commandState.value === 'sending',
)
const writeDisabled = computed(() => inputDisabled.value || draftValue.value === '')

const palette = computed(() => {
  if (visualState.value.isOffline) {
    return {
      background: '#f8fafc',
      border: '#94a3b8',
      text: '#475569',
      accent: '#94a3b8',
      status: '#475569',
    }
  }

  if (visualState.value.isBadQuality || visualState.value.isUncertainQuality) {
    return {
      background: '#fef2f2',
      border: '#ef4444',
      text: '#991b1b',
      accent: '#dc2626',
      status: '#b91c1c',
    }
  }

  if (visualState.value.isStale) {
    return {
      background: '#fff7ed',
      border: '#f59e0b',
      text: '#9a3412',
      accent: '#ea580c',
      status: '#c2410c',
    }
  }

  return {
    background: props.config.backgroundFill || '#ffffff',
    border: props.config.stroke || '#cbd5e1',
    text: props.config.fill || '#0f172a',
    accent: props.config.actionFill || '#2563eb',
    status: '#64748b',
  }
})

const statusText = computed(() => {
  if (commandState.value === 'sending') {
    return '写入中...'
  }

  if (commandMessage.value) {
    return commandMessage.value
  }

  if (!commandTopic.value) {
    return '未配置命令主题'
  }

  return visualState.value.statusText
})

const normalizeNumber = (value) => {
  const nextValue = Number(value)
  return Number.isFinite(nextValue) ? nextValue : null
}

const clampNumber = (value) => {
  let nextValue = value

  if (Number.isFinite(minValue.value)) {
    nextValue = Math.max(minValue.value, nextValue)
  }

  if (Number.isFinite(maxValue.value)) {
    nextValue = Math.min(maxValue.value, nextValue)
  }

  return nextValue
}

const formatDraftValue = (value) => {
  const nextValue = clampNumber(value)
  return precision.value > 0 ? nextValue.toFixed(precision.value) : String(nextValue)
}

const commitDraft = async () => {
  if (writeDisabled.value) {
    return
  }

  const nextValue = normalizeNumber(draftValue.value)
  if (nextValue == null) {
    commandState.value = 'error'
    commandMessage.value = '请输入有效数字'
    return
  }

  commandState.value = 'sending'
  commandMessage.value = ''

  try {
    const payload = {
      [typeof props.config.commandValueKey === 'string' && props.config.commandValueKey.trim()
        ? props.config.commandValueKey.trim()
        : 'value']: clampNumber(nextValue),
    }

    if (boundTagId.value) {
      payload.tagId = boundTagId.value
    }

    const result = await executeCommand.value({
      topic: commandTopic.value,
      payload,
    })

    commandState.value = result?.ok ? 'success' : 'error'
    commandMessage.value = result?.message || (result?.ok ? '写入成功' : '写入失败')
    draftValue.value = formatDraftValue(nextValue)
  } catch (error) {
    commandState.value = 'error'
    commandMessage.value = error instanceof Error ? error.message : '写入失败'
  }
}

const handleFocus = () => {
  isEditing.value = true
  commandMessage.value = ''
}

const handleBlur = async () => {
  isEditing.value = false
  await commitDraft()
}

const handleInput = (event) => {
  draftValue.value = event?.target?.value ?? ''
}

const groupConfig = computed(() => ({
  ...props.config,
  width: Math.max(120, Number(props.config.width) || 220),
  height: Math.max(56, Number(props.config.height) || 72),
}))

const hitAreaConfig = computed(() => ({
  x: 0,
  y: 0,
  width: groupConfig.value.width,
  height: groupConfig.value.height,
  fill: 'rgba(0, 0, 0, 0.001)',
  strokeWidth: 0,
  visible: props.config.properties?.visible ?? true,
  listening: true,
}))

const overlayGroupConfig = computed(() => ({
  x: 0,
  y: 0,
  width: groupConfig.value.width,
  height: groupConfig.value.height,
  listening: false,
}))

const overlayDivProps = computed(() => ({
  style: {
    pointerEvents: isPreviewMode.value ? 'auto' : 'none',
  },
}))

const containerStyle = computed(() => ({
  width: `${groupConfig.value.width}px`,
  height: `${groupConfig.value.height}px`,
  display: props.config.properties?.visible === false ? 'none' : 'flex',
  flexDirection: 'column',
  gap: '6px',
  padding: '8px 10px',
  borderRadius: `${Math.max(0, Number(props.config.cornerRadius) || 12)}px`,
  background: palette.value.background,
  border: `1px solid ${palette.value.border}`,
  boxSizing: 'border-box',
  opacity: Number.isFinite(props.config.opacity) ? props.config.opacity : 1,
  fontFamily: props.config.fontFamily || 'Arial',
}))

const labelStyle = computed(() => ({
  color: palette.value.text,
  fontSize: `${Math.max(11, Number(props.config.labelFontSize) || 12)}px`,
  lineHeight: '1.2',
  fontWeight: '600',
}))

const controlRowStyle = computed(() => ({
  display: 'grid',
  gridTemplateColumns: '1fr auto',
  gap: '8px',
  alignItems: 'center',
}))

const inputStyle = computed(() => ({
  width: '100%',
  height: `${Math.max(30, Number(props.config.inputHeight) || 34)}px`,
  borderRadius: '8px',
  border: `1px solid ${palette.value.border}`,
  padding: '0 10px',
  fontSize: `${Math.max(12, Number(props.config.fontSize) || 14)}px`,
  color: palette.value.text,
  background: '#ffffff',
  outline: 'none',
  boxSizing: 'border-box',
}))

const buttonStyle = computed(() => ({
  height: `${Math.max(30, Number(props.config.inputHeight) || 34)}px`,
  padding: '0 12px',
  borderRadius: '8px',
  border: '0',
  background: palette.value.accent,
  color: '#ffffff',
  fontSize: '12px',
  fontWeight: '600',
  cursor: writeDisabled.value ? 'not-allowed' : 'pointer',
  opacity: writeDisabled.value ? 0.55 : 1,
}))

const statusStyle = computed(() => ({
  color: commandState.value === 'error' ? '#b91c1c' : palette.value.status,
  fontSize: '11px',
  lineHeight: '1.2',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
}))
</script>
