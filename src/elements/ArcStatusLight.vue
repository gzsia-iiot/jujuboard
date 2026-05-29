<template>
  <konva-group :config="groupConfig">
    <konva-rect :config="hitAreaConfig"></konva-rect>
    <konva-circle :config="lampConfig"></konva-circle>
    <konva-text :config="labelConfig"></konva-text>
    <konva-text v-if="statusText" :config="statusTextConfig"></konva-text>
  </konva-group>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { DEFAULT_STALE_MS, resolveSnapshotVisualState } from './snapshotVisualState.js'

const props = defineProps({
  config: {
    type: Object,
    required: true,
  },
})

const now = ref(Date.now())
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

const lampFill = computed(() => {
  if (visualState.value.isOffline) {
    return props.config.offlineFill || '#94a3b8'
  }

  if (visualState.value.isBadQuality || visualState.value.isUncertainQuality) {
    return props.config.errorFill || '#ef4444'
  }

  if (visualState.value.isStale) {
    return props.config.staleFill || '#f59e0b'
  }

  return isActive.value
    ? props.config.activeFill || '#22c55e'
    : props.config.inactiveFill || '#cbd5e1'
})

const statusText = computed(() => visualState.value.statusText)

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
    shadowBlur: isActive.value ? 12 : 4,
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
  fill: props.config.statusFill || '#64748b',
  verticalAlign: 'middle',
  align: 'left',
  opacity: props.config.opacity,
  visible: props.config.properties?.visible ?? true,
  listening: false,
}))
</script>
