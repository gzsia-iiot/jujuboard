import { computed, onMounted, onUnmounted, ref } from 'vue'
import { DEFAULT_STALE_MS, resolveSnapshotVisualState } from './snapshotVisualState.js'

const readMaybeRef = (source) => {
  if (typeof source === 'function') {
    return source()
  }

  if (source && typeof source === 'object' && 'value' in source) {
    return source.value
  }

  return source
}

const resolveStaleMs = (config) => {
  const nextValue = Number(config?.staleMs)
  return Number.isFinite(nextValue) && nextValue > 0 ? nextValue : DEFAULT_STALE_MS
}

export const useSnapshotVisualState = ({ configSource, property = 'value' } = {}) => {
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
      timer = null
    }
  })

  const visualState = computed(() => {
    const config = readMaybeRef(configSource)

    return resolveSnapshotVisualState({
      snapshot: config?.bindingSnapshots?.[property] ?? null,
      transportState: config?.runtimeContext?.previewRuntime?.transportState,
      staleMs: resolveStaleMs(config),
      now: now.value,
    })
  })

  return {
    now,
    visualState,
  }
}
