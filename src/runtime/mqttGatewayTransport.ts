import mqtt from 'mqtt'
import type { IClientOptions } from 'mqtt'

import type { RuntimeTransport, TagSnapshot } from '../core/types.ts'
import { createUuid } from '../utils/createUuid.ts'
import { createTagSnapshot, parseSnapshots } from './tagSnapshot.ts'

const DEFAULT_SNAPSHOT_TOPIC = 'runtime/snapshots'
const DEFAULT_CLIENT_PREFIX = 'jujuboard-preview'
// 快照主题包含该占位符时，每个 Tag 使用独立主题，只订阅当前画面用到的 Tag。
const TAG_ID_PLACEHOLDER = '{tagId}'
const MAX_TOPICS_PER_SUBSCRIBE = 100
const SUBSCRIBE_FAILURE_CODE = 0x80

const normalizeString = (value: unknown, fallbackValue = ''): string => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

type SubscribeCallback = (
  error: Error | null,
  subscriptions?: unknown,
  packet?: { granted?: number[] },
) => void

/** 用到的 mqtt.js 客户端方法，测试用同样的形状模拟。 */
export interface MqttClientLike {
  on: (eventName: string, listener: (...args: any[]) => void) => unknown
  subscribe: (
    topics: string | string[],
    options: { qos: 0 | 1 },
    callback: SubscribeCallback,
  ) => unknown
  unsubscribe?: (topics: string[], callback: (error?: Error | null) => void) => unknown
  end: (force?: boolean) => unknown
}

type MqttConnect = (url: string, options: IClientOptions) => MqttClientLike

export interface MqttGatewayTransportOptions {
  url?: string
  snapshotTopic?: string
  statusTopic?: string
  clientIdPrefix?: string
  mqttOptions?: IClientOptions
  connectImpl?: MqttConnect
}

const createClientId = (prefix: unknown) =>
  `${normalizeString(prefix, DEFAULT_CLIENT_PREFIX)}-${createUuid()}`

const decodePayload = (payload: unknown) => {
  if (typeof payload === 'string') {
    return payload
  }

  if (payload instanceof ArrayBuffer) {
    return new TextDecoder().decode(new Uint8Array(payload))
  }

  if (ArrayBuffer.isView(payload)) {
    return new TextDecoder().decode(payload)
  }

  return ''
}

/** 独立主题的消息可以是快照数组、带 value 的对象，也可以直接是变量值。 */
const parseTagTopicPayload = (payload: unknown, tagId: string): TagSnapshot[] | null => {
  const snapshots = parseSnapshots(payload)
  if (snapshots) return snapshots
  if (payload === null || typeof payload !== 'object') {
    return [createTagSnapshot({ tagId, value: payload })!]
  }
  if (Array.isArray(payload) || !('value' in payload)) return null
  const snapshot = createTagSnapshot({ tagId, ...payload })
  return snapshot && [snapshot]
}

// + 和 # 是 MQTT 通配符，带入主题会订阅到其他 Tag。
const isValidTopicTagId = (tagId: string) => !/[+#\0]/.test(tagId)

export const createMqttGatewayTransport = (
  options: MqttGatewayTransportOptions = {},
): RuntimeTransport => {
  const connectImpl = options.connectImpl ?? (mqtt.connect as unknown as MqttConnect)
  const url = normalizeString(options.url)
  const snapshotTopic = normalizeString(options.snapshotTopic, DEFAULT_SNAPSHOT_TOPIC)
  const statusTopic = normalizeString(options.statusTopic)
  const clientIdPrefix = normalizeString(options.clientIdPrefix, DEFAULT_CLIENT_PREFIX)
  const isPerTagTopic = snapshotTopic.includes(TAG_ID_PLACEHOLDER)
  const mqttOptions =
    options.mqttOptions && typeof options.mqttOptions === 'object' ? options.mqttOptions : {}

  const snapshotListeners = new Set<(snapshots: TagSnapshot[]) => void>()
  const errorListeners = new Set<(error: Error) => void>()
  const stateListeners = new Set<(state: string) => void>()
  const problemListeners = new Set<(problem: string) => void>()
  const subscribedTagIds = new Set<string>()

  const tagIdByTopic = new Map<string, string>()
  /** 尚未恢复的问题，每个来源（主题、订阅、连接）各记一条。 */
  const problems = new Map<string, string>()

  let client: MqttClientLike | null = null
  let brokerReady = false
  let lastProblem = ''
  let connectionState = url ? 'idle' : 'disabled'

  const emitConnectionState = () => {
    stateListeners.forEach((listener) => listener(connectionState))
  }

  const setConnectionState = (nextState: unknown) => {
    connectionState = normalizeString(nextState, connectionState || 'idle')
    emitConnectionState()
    return connectionState
  }

  const emitSnapshots = (snapshots: TagSnapshot[]) => {
    snapshotListeners.forEach((listener) => listener(snapshots))
  }

  const emitError = (error: Error) => {
    errorListeners.forEach((listener) => listener(error))
  }

  const emitProblem = () => {
    const [first = ''] = problems.values()
    const text = problems.size > 1 ? `${first}（另有 ${problems.size - 1} 个问题）` : first
    if (text === lastProblem) return
    lastProblem = text
    problemListeners.forEach((listener) => listener(text))
  }

  /** text 为空表示该来源已恢复。 */
  const setProblem = (source: string, text: string) => {
    if (text) problems.set(source, text)
    else problems.delete(source)
    emitProblem()
  }

  const getTagTopic = (tagId: string) => snapshotTopic.replaceAll(TAG_ID_PLACEHOLDER, () => tagId)

  /** 返回被 broker 拒绝的主题；连接中断等整体失败时抛出错误。 */
  const subscribeToTopics = (topics: string[], qos: 0 | 1): Promise<string[]> => {
    if (!client || !topics.length || typeof client.subscribe !== 'function') {
      return Promise.resolve([])
    }

    return new Promise((resolve, reject) => {
      client!.subscribe(topics.length === 1 ? topics[0] : topics, { qos }, (error, _subscriptions, packet) => {
        const granted = packet?.granted ?? []
        const rejected = topics.filter((_, index) => granted[index]! >= SUBSCRIBE_FAILURE_CODE)
        if (error && !rejected.length) reject(error)
        else resolve(rejected)
      })
    })
  }

  const subscribeToTopic = async (topic: string, qos: 0 | 1) => {
    const rejected = await subscribeToTopics([topic], qos)
    if (rejected.length) throw new Error(`mqtt subscription rejected: ${topic}`)
  }

  // 收不到数据的 Tag 必须标为异常，否则画面会一直显示设计时的值。
  const reportUnavailableTags = (tagIds: string[], reason: string, problem: string) => {
    const unavailable = tagIds.filter((tagId) => subscribedTagIds.has(tagId))
    if (!unavailable.length) return
    const message = `${reason}: ${unavailable.join(', ')}`
    emitError(new Error(message))
    setProblem(reason, `${problem}：${unavailable.join('、')}`)
    emitSnapshots(
      unavailable.map((tagId) => createTagSnapshot({ tagId, quality: 'bad', error: reason })!),
    )
  }

  const subscribeToTags = async (tagIds: string[]) => {
    const topics: string[] = []
    const invalidTagIds: string[] = []
    for (const tagId of tagIds) {
      if (!isValidTopicTagId(tagId)) {
        invalidTagIds.push(tagId)
        continue
      }
      const topic = getTagTopic(tagId)
      tagIdByTopic.set(topic, tagId)
      topics.push(topic)
    }
    reportUnavailableTags(
      invalidTagIds,
      'tag id cannot be used in an mqtt topic',
      '变量名含有 + 或 #，无法用 MQTT 订阅',
    )

    const batches: string[][] = []
    for (let index = 0; index < topics.length; index += MAX_TOPICS_PER_SUBSCRIBE) {
      batches.push(topics.slice(index, index + MAX_TOPICS_PER_SUBSCRIBE))
    }
    const rejected = (await Promise.all(batches.map((batch) => subscribeToTopics(batch, 1)))).flat()
    reportUnavailableTags(
      rejected.map((topic) => tagIdByTopic.get(topic)).filter(Boolean) as string[],
      'mqtt subscription rejected',
      'MQTT 服务拒绝订阅以下变量',
    )
  }

  const ensureBrokerSubscriptions = async () => {
    if (isPerTagTopic) {
      await subscribeToTags([...subscribedTagIds])
    } else {
      await subscribeToTopic(snapshotTopic, 1)
    }

    if (statusTopic) {
      await subscribeToTopic(statusTopic, 0)
    }
  }

  const handleStatusMessage = (payload: unknown) => {
    const state = (payload as { connectionState?: unknown } | null)?.connectionState
    if (typeof state !== 'string' || !state.trim()) return false
    setConnectionState(state)
    return true
  }

  /** 返回 false 表示消息格式不正确。 */
  const handleSnapshotMessage = (snapshots: TagSnapshot[] | null) => {
    if (!snapshots) return false
    const used = snapshots.filter((snapshot) => subscribedTagIds.has(snapshot.tagId))
    if (used.length) emitSnapshots(used)
    return true
  }

  const handleIncomingMessage = (topic: string, payload: unknown) => {
    const tagId = tagIdByTopic.get(topic)
    const isSnapshotTopic = !isPerTagTopic && topic === snapshotTopic
    if (tagId === undefined && !isSnapshotTopic && topic !== statusTopic) return

    const text = decodePayload(payload)
    // 空消息用于清除 broker 上的保留消息，不是数据。
    if (!text) return

    let reason = 'unexpected message format'
    try {
      const message: unknown = JSON.parse(text)
      const isValid =
        tagId !== undefined
          ? handleSnapshotMessage(parseTagTopicPayload(message, tagId))
          : isSnapshotTopic
            ? handleSnapshotMessage(parseSnapshots(message))
            : handleStatusMessage(message)
      if (isValid) {
        setProblem(topic, '')
        return
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
      reason = error.message
    }

    emitError(new Error(`invalid mqtt payload on ${topic}: ${reason}`))
    setProblem(topic, `MQTT 主题 ${topic} 的消息格式不正确`)
    // 不知道变量现在的值，继续显示旧值会被当成正常。
    if (tagId !== undefined) emitSnapshots([createTagSnapshot({ tagId, quality: 'bad', error: reason })!])
  }

  const attachClientListeners = (mqttClient: MqttClientLike) => {
    // 断开后旧连接仍可能触发事件，不能影响随后建立的新连接。
    const listen = (eventName: string, listener: (...args: any[]) => unknown) => {
      mqttClient.on(eventName, (...args) => {
        if (mqttClient === client) return listener(...args)
      })
    }

    listen('connect', async () => {
      brokerReady = true
      try {
        await ensureBrokerSubscriptions()
        // 等待订阅结果期间连接可能已断开或更换。
        if (mqttClient !== client || !brokerReady) return
        setProblem('connection', '')
        setConnectionState('connected')
      } catch (error) {
        if (mqttClient !== client) return
        const normalizedError =
          error instanceof Error ? error : new Error('mqtt topic subscription failed')
        emitError(normalizedError)
        setProblem('connection', '订阅 MQTT 主题失败')
        setConnectionState('error')
      }
    })

    listen('reconnect', () => {
      setConnectionState('connecting')
    })

    listen('offline', () => {
      setConnectionState('disconnected')
    })

    listen('close', () => {
      brokerReady = false
      setConnectionState(url ? 'disconnected' : 'disabled')
    })

    listen('end', () => {
      setConnectionState(url ? 'disconnected' : 'disabled')
    })

    listen('error', (error) => {
      emitError(error instanceof Error ? error : new Error('mqtt transport error'))

      if (connectionState !== 'connected') {
        setProblem('connection', '无法连接 MQTT 服务')
        setConnectionState('error')
      }
    })

    listen('message', (topic, payload) => {
      handleIncomingMessage(topic, payload)
    })
  }

  const connect = async () => {
    if (!url || typeof connectImpl !== 'function') {
      return setConnectionState('disabled')
    }

    if (client) {
      return connectionState
    }

    client = connectImpl(url, {
      reconnectPeriod: 3000,
      ...mqttOptions,
      // 每次连接后由 ensureBrokerSubscriptions 重新订阅，这样重连时的订阅失败也能上报。
      resubscribe: false,
      clientId: normalizeString(mqttOptions.clientId, createClientId(clientIdPrefix)),
    })

    attachClientListeners(client)
    return setConnectionState('connecting')
  }

  const disconnect = () => {
    if (client && typeof client.end === 'function') {
      client.end(true)
    }

    client = null
    brokerReady = false
    problems.clear()
    emitProblem()
    return setConnectionState(url ? 'disconnected' : 'disabled')
  }

  const subscribe = async (tagIds: string[] = []) => {
    const addedTagIds: string[] = []
    for (const item of tagIds) {
      const tagId = normalizeString(item)
      if (!tagId || subscribedTagIds.has(tagId)) continue
      subscribedTagIds.add(tagId)
      addedTagIds.push(tagId)
    }

    // 尚未连接时，连接成功后会统一订阅。
    if (isPerTagTopic && brokerReady && addedTagIds.length) {
      try {
        await subscribeToTags(addedTagIds)
      } catch (error) {
        emitError(error instanceof Error ? error : new Error('mqtt topic subscription failed'))
      }
    }

    return Array.from(subscribedTagIds)
  }

  const unsubscribe = (tagIds: string[] = []) => {
    const topics: string[] = []
    for (const item of tagIds) {
      const tagId = normalizeString(item)
      if (!subscribedTagIds.delete(tagId) || !isPerTagTopic) continue
      const topic = getTagTopic(tagId)
      if (tagIdByTopic.delete(topic)) topics.push(topic)
      setProblem(topic, '')
    }

    if (brokerReady && topics.length && typeof client?.unsubscribe === 'function') {
      const requestClient = client
      client.unsubscribe(topics, (error) => {
        // 切换画面时会紧接着主动断开，此时的失败没有意义。
        if (error && requestClient === client) emitError(error)
      })
    }

    return Array.from(subscribedTagIds)
  }

  const onSnapshots: RuntimeTransport['onSnapshots'] = (listener) => {
    if (typeof listener === 'function') {
      snapshotListeners.add(listener)
    }

    return () => snapshotListeners.delete(listener)
  }

  const onError: RuntimeTransport['onError'] = (listener) => {
    if (typeof listener === 'function') {
      errorListeners.add(listener)
    }

    return () => errorListeners.delete(listener)
  }

  const onProblemChange: RuntimeTransport['onProblemChange'] = (listener) => {
    problemListeners.add(listener)
    return () => problemListeners.delete(listener)
  }

  const onConnectionStateChange: RuntimeTransport['onConnectionStateChange'] = (listener) => {
    if (typeof listener === 'function') {
      stateListeners.add(listener)
    }

    return () => stateListeners.delete(listener)
  }

  return {
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    onSnapshots,
    onError,
    onProblemChange,
    onConnectionStateChange,
    getConnectionState: () => connectionState,
    getSubscribedTagIds: () => Array.from(subscribedTagIds),
  }
}
