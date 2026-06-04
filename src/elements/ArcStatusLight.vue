<template>
  <konva-group :config="groupConfig">
    <konva-rect :config="hitAreaConfig"></konva-rect>
    <konva-circle :config="lampConfig"></konva-circle>
    <konva-text :config="labelConfig"></konva-text>
    <konva-text v-if="statusText" :config="statusTextConfig"></konva-text>
  </konva-group>
</template>

<script setup>
import { computed } from 'vue'
import { resolveCommandableDisplay } from './componentStateProtocol.js'
import { resolveTonePalette, STATUS_LIGHT_TONE_PALETTE_DEFAULTS } from './tonePalette.js'
import { useSnapshotVisualState } from './useSnapshotVisualState.js'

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

const currentValue = computed(() => props.config.bindingValues?.value ?? false)

const isActive = computed(() => {
  const value = currentValue.value
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on'
})

const displayState = computed(() => {
  return resolveCommandableDisplay({
    visualState: visualState.value,
    commandFeedback: { state: 'idle' },
  })
})

const tone = computed(() => displayState.value.tone)

const tonePalette = computed(() => {
  return resolveTonePalette(tone.value, {
    offline: {
      lampFill: props.config.offlineFill || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.offline.lampFill,
      statusFill:
        props.config.offlineTextFill || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.offline.statusFill,
    },
    error: {
      lampFill: props.config.errorFill || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.error.lampFill,
      statusFill: props.config.errorTextFill || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.error.statusFill,
    },
    warning: {
      lampFill: props.config.staleFill || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.warning.lampFill,
      statusFill:
        props.config.staleTextFill || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.warning.statusFill,
    },
    normal: {
      lampFill: isActive.value
        ? props.config.activeFill || '#22c55e'
        : props.config.inactiveFill || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.normal.lampFill,
      statusFill: props.config.statusFill || STATUS_LIGHT_TONE_PALETTE_DEFAULTS.normal.statusFill,
    },
  })
})

const lampFill = computed(() => {
  return tonePalette.value.lampFill
})

const statusText = computed(() => displayState.value.statusText)

const groupConfig = computed(() => ({
  ...props.config,
  width: Math.max(80, Number(props.config.width) || 160),
  height: Math.max(40, Number(props.config.height) || 60),
}))

const hitAreaConfig = computed(() => ({
  x: 0,
  y: 0,
  width: groupConfig.value.width,
  height: groupConfig.value.height,
  fill: 'rgba(0, 0, 0, 0.001)',
  strokeWidth: 0,
  opacity: props.config.opacity,
  visible: props.config.properties?.visible ?? true,
  listening: true,
}))

const lampConfig = computed(() => {
  const radius = Math.max(8, Math.min(18, Number(props.config.radius) || 14))

  return {
    x: radius + 6,
    y: groupConfig.value.height / 2,
    radius,
    fill: lampFill.value,
    stroke: props.config.stroke || '#0f172a',
    strokeWidth: Number(props.config.strokeWidth) || 1,
    opacity: props.config.opacity,
    visible: props.config.properties?.visible ?? true,
    shadowColor: lampFill.value,
    shadowBlur: isActive.value || tone.value === 'warning' ? 12 : 4,
    shadowOpacity: 0.35,
    listening: false,
  }
})

const labelConfig = computed(() => ({
  x: 36,
  y: statusText.value ? 9 : 0,
  width: Math.max(30, groupConfig.value.width - 42),
  height: statusText.value ? groupConfig.value.height - 18 : groupConfig.value.height,
  padding: 8,
  text: props.config.text || '状态灯',
  fontSize: Number(props.config.fontSize) || 14,
  fontFamily: props.config.fontFamily || 'Arial',
  fontStyle: 'bold',
  fill: props.config.labelFill || '#0f172a',
  verticalAlign: 'middle',
  align: 'left',
  opacity: props.config.opacity,
  visible: props.config.properties?.visible ?? true,
  listening: false,
}))

const statusTextConfig = computed(() => ({
  x: 36,
  y: Math.max(0, groupConfig.value.height - 20),
  width: Math.max(30, groupConfig.value.width - 42),
  height: 18,
  padding: 8,
  text: statusText.value,
  fontSize: 11,
  fontFamily: props.config.fontFamily || 'Arial',
  fill: tonePalette.value.statusFill,
  verticalAlign: 'middle',
  align: 'left',
  opacity: props.config.opacity,
  visible: props.config.properties?.visible ?? true,
  listening: false,
}))
</script>
