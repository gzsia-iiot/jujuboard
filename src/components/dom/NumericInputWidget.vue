<template>
  <div class="numeric-widget" :style="containerStyle">
    <div class="numeric-widget-label" :style="{ color: palette.text }">
      {{ schema.label || '数值输入' }}
    </div>
    <div class="numeric-widget-controls">
      <input
        v-model="draftValue"
        type="number"
        :min="schema.min"
        :max="schema.max"
        :step="schema.step || 1"
        :disabled="disabled"
        class="numeric-widget-input"
        :style="{ borderColor: palette.border, color: palette.text }"
        @focus="editing = true"
        @keydown.enter.prevent="commit"
        @blur="editing = false; commit()"
      />
      <button
        type="button"
        class="numeric-widget-submit"
        :style="{ background: palette.accent }"
        :disabled="disabled || draftValue === ''"
        @click="commit"
      >
        写入
      </button>
    </div>
    <div v-if="statusText" class="numeric-widget-status" :style="{ color: palette.status }">
      {{ statusText }}
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { NUMERIC_INPUT_TONE_PALETTE_DEFAULTS, resolveTonePalette } from '@/elements/tonePalette'
import { resolveSnapshotVisualState } from '@/elements/snapshotVisualState'

const props = defineProps({
  schema: { type: Object, required: true },
  interactive: { type: Boolean, default: false },
})
const emit = defineEmits(['commit'])
const draftValue = ref('')
const editing = ref(false)

const currentValue = computed(() => props.schema.bindingValues?.value ?? '')
watch(currentValue, (value) => {
  if (!editing.value) draftValue.value = value == null ? '' : String(value)
}, { immediate: true })

const visualState = computed(() =>
  resolveSnapshotVisualState({
    snapshot: props.schema.bindingSnapshots?.value,
    transportState: props.schema.runtimeContext?.previewRuntime?.transportState,
    staleMs: props.schema.staleMs,
  }),
)
const feedback = computed(() => props.schema.commandFeedback ?? { state: 'idle' })
const displayTone = computed(() => {
  if (visualState.value.isOffline) return 'offline'
  if (feedback.value.state === 'error' || visualState.value.isBadQuality) return 'error'
  if (visualState.value.isStale) return 'warning'
  return 'normal'
})
const palette = computed(() => {
  const tone = displayTone.value
  return resolveTonePalette(tone, {
    offline: NUMERIC_INPUT_TONE_PALETTE_DEFAULTS.offline,
    error: NUMERIC_INPUT_TONE_PALETTE_DEFAULTS.error,
    warning: NUMERIC_INPUT_TONE_PALETTE_DEFAULTS.warning,
    normal: {
      background: props.schema.backgroundFill || NUMERIC_INPUT_TONE_PALETTE_DEFAULTS.normal.background,
      border: props.schema.stroke || NUMERIC_INPUT_TONE_PALETTE_DEFAULTS.normal.border,
      text: props.schema.fill || NUMERIC_INPUT_TONE_PALETTE_DEFAULTS.normal.text,
      accent: props.schema.actionFill || NUMERIC_INPUT_TONE_PALETTE_DEFAULTS.normal.accent,
      status: NUMERIC_INPUT_TONE_PALETTE_DEFAULTS.normal.status,
    },
  })
})
const disabled = computed(() =>
  !props.interactive ||
  !props.schema.commandTopic ||
  visualState.value.isOffline ||
  feedback.value.state === 'sending',
)
const statusText = computed(() => {
  if (!props.schema.commandTopic) return '未配置命令主题'
  return feedback.value.message || visualState.value.statusText
})
const containerStyle = computed(() => ({
  background: palette.value.background,
  borderColor: palette.value.border,
  borderRadius: `${Math.max(0, Number(props.schema.cornerRadius) || 12)}px`,
  fontFamily: props.schema.fontFamily || 'Arial',
}))

const commit = () => {
  if (disabled.value || draftValue.value === '') return
  emit('commit', props.schema.id, draftValue.value)
}
</script>

<style scoped>
.numeric-widget {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid;
  box-sizing: border-box;
}
.numeric-widget-label {
  font-size: 12px;
  line-height: 1.2;
  font-weight: 600;
}
.numeric-widget-controls {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
}
.numeric-widget-input {
  min-width: 0;
  height: 34px;
  padding: 0 10px;
  box-sizing: border-box;
  border: 1px solid;
  border-radius: 8px;
  background: #ffffff;
  outline: none;
}
.numeric-widget-submit {
  height: 34px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  color: #ffffff;
  font-size: 12px;
  cursor: pointer;
}
.numeric-widget-submit:disabled,
.numeric-widget-input:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.numeric-widget-status {
  font-size: 11px;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
