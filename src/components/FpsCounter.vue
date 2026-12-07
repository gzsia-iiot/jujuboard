<template>
  <div
    class="fps-counter"
    :data-level="performanceLevel"
    role="img"
    :aria-label="accessibleLabel"
    :title="accessibleLabel"
  >
    <span class="fps-indicator" aria-hidden="true"></span>
    <span class="fps-value">{{ displayFps }}</span>
    <span class="fps-unit">FPS</span>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

type PerformanceLevel = 'idle' | 'good' | 'fair' | 'poor'

const SAMPLE_DURATION = 500

const fps = ref<number | null>(null)
let animationFrameId: number | null = null
let sampleStart: number | null = null
let frameCount = 0

const displayFps = computed(() => (fps.value === null ? '--' : fps.value))
const performanceLevel = computed<PerformanceLevel>(() => {
  if (fps.value === null) return 'idle'
  if (fps.value >= 50) return 'good'
  if (fps.value >= 30) return 'fair'
  return 'poor'
})
const accessibleLabel = computed(() =>
  fps.value === null ? '正在测量帧率' : `当前帧率 ${fps.value} FPS`,
)

const resetSample = () => {
  sampleStart = null
  frameCount = 0
}

const measureFrame = (timestamp: number) => {
  if (sampleStart === null) {
    sampleStart = timestamp
  } else {
    frameCount += 1
    const elapsed = timestamp - sampleStart

    if (elapsed >= SAMPLE_DURATION) {
      fps.value = Math.round((frameCount * 1000) / elapsed)
      sampleStart = timestamp
      frameCount = 0
    }
  }

  animationFrameId = window.requestAnimationFrame(measureFrame)
}

const stopMeasurement = () => {
  if (animationFrameId !== null) {
    window.cancelAnimationFrame(animationFrameId)
    animationFrameId = null
  }
  resetSample()
}

const startMeasurement = () => {
  if (animationFrameId === null) {
    animationFrameId = window.requestAnimationFrame(measureFrame)
  }
}

const handleVisibilityChange = () => {
  stopMeasurement()
  fps.value = null
  startMeasurement()
}

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  startMeasurement()
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stopMeasurement()
})
</script>

<style scoped>
.fps-counter {
  contain: layout style paint;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 82px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.78);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.16);
  color: #f8fafc;
  font-family:
    'SF Mono', Monaco, 'Cascadia Code', 'Roboto Mono', Consolas, 'Courier New', monospace;
  font-size: 11px;
  line-height: 1;
  pointer-events: none;
  user-select: none;
  backdrop-filter: blur(8px);
}

.fps-indicator {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #94a3b8;
}

.fps-value {
  min-width: 3ch;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.fps-unit {
  color: #cbd5e1;
  font-size: 10px;
  letter-spacing: 0.04em;
}

.fps-counter[data-level='good'] .fps-indicator {
  background: #4ade80;
  box-shadow: 0 0 6px rgba(74, 222, 128, 0.45);
}

.fps-counter[data-level='fair'] .fps-indicator {
  background: #facc15;
}

.fps-counter[data-level='poor'] .fps-indicator {
  background: #f87171;
}
</style>
