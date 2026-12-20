import type { CommandGateway, RuntimeTransport, TagSnapshot } from '../core/types.ts'
import { createDefaultSimulation } from '../variables/simulationRules.ts'
import type { SimulationRule } from '../variables/simulationRules.ts'

const STORAGE_KEY = 'jujuboard:simulation:v1'
const UPDATE_INTERVAL_MS = 1000
const CATALOG_TIMEOUT_MS = 5000
const ACKNOWLEDGE_MS = 200
/** 晚于答复，才能看到“等待回读”的过程。 */
const WRITE_DELAY_MS = 500

/** 模拟的故障：数据连接断开，或全部 Tag 为坏质量。 */
export type SimulationFault = 'none' | 'offline' | 'bad-quality'

interface SharedState {
  /** 命令写入的值。 */
  values: Record<string, unknown>
  fault: SimulationFault
}

export interface SimulatedVariable {
  id: string
  simulation: SimulationRule
}

export interface SimulationOptions {
  /** 与编辑器的变量选择框使用同一份列表。 */
  loadVariables: () => Promise<SimulatedVariable[]>
  /** 保存写入的值和模拟的故障。同一标签页内的 Iframe 和弹窗共用 sessionStorage。 */
  storage?: Pick<Storage, 'getItem' | 'setItem'>
  now?: () => number
}

export interface Simulation {
  transport: RuntimeTransport
  commandGateway: CommandGateway
  /** 画面用到、但不在变量列表中的 Tag，连接完成后可用。 */
  getUnlistedTagIds: () => string[]
  getFault: () => SimulationFault
  /** 立即作用于当前页面，同一标签页中的 Iframe 和弹窗在下一次更新时同步。 */
  setFault: (fault: SimulationFault) => void
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** 在浏览器内产生数据并执行命令，不访问任何后端。 */
export const createSimulation = ({
  loadVariables,
  storage,
  now = Date.now,
}: SimulationOptions): Simulation => {
  const snapshotListeners = new Set<(snapshots: TagSnapshot[]) => void>()
  const stateListeners = new Set<(state: string) => void>()
  const subscribed = new Set<string>()
  let rules: Map<string, SimulationRule> | null = null
  let shared: SharedState = { values: {}, fault: 'none' }
  let connectionState = 'idle'
  let session = 0
  let timer: ReturnType<typeof setInterval> | null = null

  const readShared = () => {
    try {
      const text = storage?.getItem(STORAGE_KEY)
      if (text) shared = JSON.parse(text)
    } catch {
      // 存储不可用时只在当前页面内有效。
    }
    return shared
  }

  const updateShared = (changes: Partial<SharedState>) => {
    shared = { ...readShared(), ...changes }
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(shared))
    } catch {
      // 同上。
    }
  }

  const getRule = (tagId: string) =>
    rules?.get(tagId) ?? createDefaultSimulation({ id: tagId, dataType: 'number' })

  const emit = (tagIds: Iterable<string>) => {
    if (connectionState !== 'connected') return
    const time = now()
    const timestamp = new Date(time).toISOString()
    const { values, fault } = readShared()
    const snapshots = [...tagIds].map((tagId) => ({
      tagId,
      value: Object.hasOwn(values, tagId) ? values[tagId] : getRule(tagId)(time / 1000),
      quality: fault === 'bad-quality' ? 'bad' : 'good',
      timestamp,
      sourceTimestamp: timestamp,
      connectionState,
      error: '',
      sequence: null,
    }))
    if (snapshots.length) snapshotListeners.forEach((listener) => listener(snapshots))
  }

  const setState = (state: string) => {
    connectionState = state
    stateListeners.forEach((listener) => listener(state))
  }

  const getSimulatedState = () =>
    readShared().fault === 'offline' ? 'disconnected' : 'connected'

  const update = () => {
    const next = getSimulatedState()
    if (next !== connectionState) setState(next)
    emit(subscribed)
  }

  const stop = () => {
    if (timer) clearInterval(timer)
    timer = null
  }

  const ensureRules = async () => {
    if (rules) return
    // 列表接口没有响应时不能一直停在“加载中”。
    const variables = await Promise.race([
      loadVariables().catch(() => []),
      wait(CATALOG_TIMEOUT_MS).then(() => []),
    ])
    rules = new Map(variables.map(({ id, simulation }) => [id, simulation]))
  }

  const listen = <T>(listeners: Set<T>, listener: T) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  const transport: RuntimeTransport = {
    connect: async () => {
      const current = ++session
      await ensureRules()
      // 等待期间已断开或重新连接。
      if (current !== session) return connectionState
      stop()
      // 断线时状态可能没有变化，也要通知：切换画面后，新画面还不知道已断线。
      setState(getSimulatedState())
      // 断线期间也要继续检查，才能自动恢复。
      timer = setInterval(update, UPDATE_INTERVAL_MS)
      return connectionState
    },
    disconnect: () => {
      session += 1
      stop()
      setState('disconnected')
    },
    subscribe: async (tagIds) => {
      tagIds.filter(Boolean).forEach((tagId) => subscribed.add(tagId))
      emit(subscribed)
    },
    unsubscribe: (tagIds) => tagIds.forEach((tagId) => subscribed.delete(tagId)),
    onSnapshots: (listener) => listen(snapshotListeners, listener),
    onConnectionStateChange: (listener) => listen(stateListeners, listener),
    onError: () => () => {},
    onProblemChange: () => () => {},
    getSubscribedTagIds: () => [...subscribed],
    getConnectionState: () => connectionState,
  }

  const commandGateway: CommandGateway = {
    execute: async ({ payload }) => {
      const { tagId, value } = payload
      if (typeof tagId !== 'string' || !tagId) {
        return { ok: false, code: 'invalid-tag', message: '未选择要写入的变量' }
      }
      setTimeout(() => {
        updateShared({ values: { ...readShared().values, [tagId]: value } })
        if (subscribed.has(tagId)) emit([tagId])
      }, WRITE_DELAY_MS)
      await wait(ACKNOWLEDGE_MS)
      return { ok: true, code: 'simulated', message: '仿真命令已执行' }
    },
  }

  return {
    transport,
    commandGateway,
    getFault: () => readShared().fault,
    setFault: (fault) => {
      updateShared({ fault })
      if (timer) update()
    },
    getUnlistedTagIds: () => (rules ? [...subscribed].filter((tagId) => !rules!.has(tagId)) : []),
  }
}
