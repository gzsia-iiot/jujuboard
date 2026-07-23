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

// 全局共享时钟：所有组件共用一个秒级定时器驱动陈旧判定，
// 避免每个组件各挂一个 interval（节点多时是每秒 N 次无效更新）。
export const sharedClockNow = ref(Date.now())

let sharedClockTimer = null
let sharedClockConsumers = 0

export const acquireSharedClock = () => {
  sharedClockConsumers += 1

  if (sharedClockTimer || typeof window === 'undefined') return

  sharedClockNow.value = Date.now()
  sharedClockTimer = window.setInterval(() => {
    sharedClockNow.value = Date.now()
  }, 1000)
}

export const releaseSharedClock = () => {
  sharedClockConsumers = Math.max(0, sharedClockConsumers - 1)

  if (sharedClockConsumers > 0 || !sharedClockTimer) return

  window.clearInterval(sharedClockTimer)
  sharedClockTimer = null
}

export const useSnapshotVisualState = ({ configSource, property = 'value' } = {}) => {
  onMounted(acquireSharedClock)
  onUnmounted(releaseSharedClock)

  const visualState = computed(() => {
    const config = readMaybeRef(configSource)

    return resolveSnapshotVisualState({
      snapshot: config?.bindingSnapshots?.[property] ?? null,
      transportState: config?.runtimeContext?.previewRuntime?.transportState,
      staleMs: resolveStaleMs(config),
      now: sharedClockNow.value,
    })
  })

  return {
    now: sharedClockNow,
    visualState,
  }
}
