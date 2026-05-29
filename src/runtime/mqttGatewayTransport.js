import mqtt from 'mqtt'

import { createTagSnapshot } from './tagRuntime.js'

const DEFAULT_SNAPSHOT_TOPIC = 'runtime/snapshots'
const DEFAULT_CLIENT_PREFIX = 'jujuboard-preview'

const normalizeString = (value, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const createClientId = (prefix) => {
  const normalizedPrefix = normalizeString(prefix, DEFAULT_CLIENT_PREFIX)
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${normalizedPrefix}-${globalThis.crypto.randomUUID()}`
  }

  return `${normalizedPrefix}-${Math.random().toString(16).slice(2, 10)}`
}

const decodePayload = (payload) => {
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

const normalizeSnapshotPayload = (payload) => {
  if (Array.isArray(payload)) {
    return payload
  }

  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.snapshots)) return payload.snapshots
    if (Array.isArray(payload.items)) return payload.items
    if (Array.isArray(payload.data)) return payload.data
  }

  return []
}

export const createMqttGatewayTransport = (options = {}) => {
  const connectImpl = options.connectImpl ?? mqtt.connect
  const url = normalizeString(options.url)
  const snapshotTopic = normalizeString(options.snapshotTopic, DEFAULT_SNAPSHOT_TOPIC)
  const statusTopic = normalizeString(options.statusTopic)
  const clientIdPrefix = normalizeString(options.clientIdPrefix, DEFAULT_CLIENT_PREFIX)
  const mqttOptions =
    options.mqttOptions && typeof options.mqttOptions === 'object' ? options.mqttOptions : {}

  const snapshotListeners = new Set()
  const errorListeners = new Set()
  const stateListeners = new Set()
  const subscribedTagIds = new Set()

  let client = null
  let connectionState = url ? 'idle' : 'disabled'

  const emitConnectionState = () => {
    stateListeners.forEach((listener) => listener(connectionState))
  }

  const setConnectionState = (nextState) => {
    connectionState = normalizeString(nextState, connectionState || 'idle')
    emitConnectionState()
    return connectionState
  }

  const emitSnapshots = (snapshots) => {
    snapshotListeners.forEach((listener) => listener(snapshots))
  }

  const emitError = (error) => {
    errorListeners.forEach((listener) => listener(error))
  }

  const subscribeToTopic = (topic, qos = 1) => {
    if (!client || !topic || typeof client.subscribe !== 'function') {
      return Promise.resolve()
    }

    return new Promise((resolve, reject) => {
      client.subscribe(topic, { qos }, (error) => {
        if (error) {
          reject(error)
          return
        }

        resolve(topic)
      })
    })
  }

  const ensureBrokerSubscriptions = async () => {
    await subscribeToTopic(snapshotTopic, 1)

    if (statusTopic) {
      await subscribeToTopic(statusTopic, 0)
    }
  }

  const handleSnapshotMessage = (payload) => {
    const snapshots = normalizeSnapshotPayload(payload)
      .map((item) => createTagSnapshot(item))
      .filter(Boolean)
      .filter((snapshot) => subscribedTagIds.has(snapshot.tagId))

    if (snapshots.length) {
      emitSnapshots(snapshots)
    }

    return snapshots
  }

  const handleStatusMessage = (payload) => {
    if (payload && typeof payload === 'object' && payload.connectionState) {
      setConnectionState(payload.connectionState)
    }
  }

  const handleIncomingMessage = (topic, payload) => {
    try {
      const messageText = decodePayload(payload)
      const message = messageText ? JSON.parse(messageText) : null

      if (topic === snapshotTopic) {
        return handleSnapshotMessage(message)
      }

      if (statusTopic && topic === statusTopic) {
        handleStatusMessage(message)
      }

      return []
    } catch (error) {
      const normalizedError =
        error instanceof Error ? error : new Error('invalid mqtt message payload')
      emitError(normalizedError)
      return []
    }
  }

  const attachClientListeners = (mqttClient) => {
    mqttClient.on('connect', async () => {
      try {
        await ensureBrokerSubscriptions()
        setConnectionState('connected')
      } catch (error) {
        const normalizedError =
          error instanceof Error ? error : new Error('mqtt topic subscription failed')
        emitError(normalizedError)
        setConnectionState('error')
      }
    })

    mqttClient.on('reconnect', () => {
      setConnectionState('connecting')
    })

    mqttClient.on('offline', () => {
      setConnectionState('disconnected')
    })

    mqttClient.on('close', () => {
      setConnectionState(url ? 'disconnected' : 'disabled')
    })

    mqttClient.on('end', () => {
      setConnectionState(url ? 'disconnected' : 'disabled')
    })

    mqttClient.on('error', (error) => {
      emitError(error instanceof Error ? error : new Error('mqtt transport error'))

      if (connectionState !== 'connected') {
        setConnectionState('error')
      }
    })

    mqttClient.on('message', (topic, payload) => {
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
    return setConnectionState(url ? 'disconnected' : 'disabled')
  }

  const subscribe = async (tagIds = []) => {
    tagIds.filter(Boolean).forEach((tagId) => {
      subscribedTagIds.add(normalizeString(tagId))
    })

    return Array.from(subscribedTagIds)
  }

  const unsubscribe = (tagIds = []) => {
    tagIds.filter(Boolean).forEach((tagId) => {
      subscribedTagIds.delete(normalizeString(tagId))
    })

    return Array.from(subscribedTagIds)
  }

  const onSnapshots = (listener) => {
    if (typeof listener === 'function') {
      snapshotListeners.add(listener)
    }

    return () => snapshotListeners.delete(listener)
  }

  const onError = (listener) => {
    if (typeof listener === 'function') {
      errorListeners.add(listener)
    }

    return () => errorListeners.delete(listener)
  }

  const onConnectionStateChange = (listener) => {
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
    pollOnce: async () => [],
    onSnapshots,
    onError,
    onConnectionStateChange,
    getConnectionState: () => connectionState,
    getSubscribedTagIds: () => Array.from(subscribedTagIds),
  }
}
