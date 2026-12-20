<template>
  <div class="numeric-widget" :style="containerStyle">
    <div class="numeric-widget-label" :style="labelStyle">
      {{ schema.label || '数值输入' }}
    </div>
    <div class="numeric-widget-controls" @focusout="handleFocusOut">
      <input
        v-model="draftValue"
        type="number"
        :min="schema.min"
        :max="schema.max"
        :step="schema.step || 1"
        :disabled="disabled"
        class="numeric-widget-input"
        :style="inputStyle"
        @input="begin"
        @keydown.enter.prevent="commit"
        @keydown.esc="cancel"
      />
      <button
        type="button"
        class="numeric-widget-submit"
        :style="{ background: palette.accent }"
        :disabled="disabled || draftValue === ''"
        @mousedown.prevent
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
import { computed } from 'vue'
import { selectDisplaySnapshot } from '@/core/bindings/bindingOutput'
import { getNodeCommandTagId } from '@/core/runtime/nodeCommands'
import { resolveCommandableDisplay } from '@/elements/componentStateProtocol'
import {
  getStatusMarkColor,
  getStatusTextColor,
  isAbnormalTone,
} from '@/elements/statusColors'
import { resolveSnapshotVisualState } from '@/elements/snapshotVisualState'
import { toNumber } from '@/core/renderers/utils'
import { createNumericDraft } from './numericDraft'

const props = defineProps({
  schema: { type: Object, required: true },
  interactive: { type: Boolean, default: false },
})
const emit = defineEmits(['commit'])

const currentValue = computed(() => props.schema.bindingValues?.value ?? '')

const visualState = computed(() =>
  resolveSnapshotVisualState({
    snapshot: selectDisplaySnapshot(props.schema.bindingSnapshots),
    transportState: props.schema.runtimeContext?.previewRuntime?.transportState,
  }),
)
const feedback = computed(() => props.schema.commandFeedback ?? { state: 'idle' })
const display = computed(() =>
  resolveCommandableDisplay({ visualState: visualState.value, commandFeedback: feedback.value }),
)
// 异常只改变边框、数值和状态文字，背景和按钮保持不变。
const palette = computed(() => {
  const { tone } = display.value
  const background = props.schema.backgroundFill || '#ffffff'
  const text = props.schema.fill || '#0f172a'
  const status = getStatusTextColor(tone, { background, text })
  return {
    background,
    text,
    border: getStatusMarkColor(tone) ?? (props.schema.stroke || '#cbd5e1'),
    input: isAbnormalTone(tone) ? status : text,
    accent: props.schema.actionFill || '#2563eb',
    status,
  }
})
const disabled = computed(() =>
  !props.interactive ||
  !getNodeCommandTagId(props.schema) ||
  visualState.value.isOffline ||
  feedback.value.state === 'sending',
)
const statusText = computed(() => {
  if (!getNodeCommandTagId(props.schema)) return '未直接绑定变量，不能写入'
  const { statusLabel } = visualState.value
  if (feedback.value.state !== 'error' && statusLabel) return statusLabel
  return feedback.value.message || statusLabel
})
const toPixels = (value, fallback) => `${toNumber(value ?? undefined, fallback, 0)}px`
const labelStyle = computed(() => ({
  color: palette.value.text,
  fontSize: toPixels(props.schema.labelFontSize, 12),
}))
const inputStyle = computed(() => ({
  borderColor: palette.value.border,
  color: palette.value.input,
  fontSize: toPixels(props.schema.fontSize, 14),
}))
const containerStyle = computed(() => ({
  background: palette.value.background,
  borderColor: palette.value.border,
  borderRadius: toPixels(props.schema.cornerRadius, 12),
  fontFamily: props.schema.fontFamily || 'Arial',
}))

const { draftValue, begin, cancel, commit } = createNumericDraft({
  currentValue,
  feedbackState: computed(() => feedback.value.state),
  isDisabled: () => disabled.value,
  onCommit: (value) => emit('commit', props.schema.id, value),
})
// 焦点移到“写入”按钮时保留草稿，离开整个控件才放弃编辑。
const handleFocusOut = (event) => {
  if (!event.currentTarget.contains(event.relatedTarget)) cancel()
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
  min-height: 34px;
  padding: 0 10px;
  box-sizing: border-box;
  border: 1px solid;
  border-radius: 8px;
  /* 显示控件自己的背景：数值与标题共用文字颜色，固定白底时浅色文字会看不见。 */
  background: transparent;
  outline: none;
}
.numeric-widget-submit {
  min-height: 34px;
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
