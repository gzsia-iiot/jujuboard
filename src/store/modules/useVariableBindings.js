import { defineStore } from 'pinia'
import mqtt from 'mqtt'
import { useRealtimeDataStore } from '@/store/modules/useRealtimeData'

const DEFAULT_FALLBACK_VALUE = '--'
const MQTT_RECONNECT_PERIOD = 3000

const normalizeBinding = (binding) => {
  if (!binding || typeof binding !== 'object') {
    return null
  }

  const variableKey = typeof binding.variableKey === 'string' ? binding.variableKey.trim() : ''

  return {
    variableKey,
    fallbackValue:
      typeof binding.fallbackValue === 'string' && binding.fallbackValue.length
        ? binding.fallbackValue
        : DEFAULT_FALLBACK_VALUE,
    mqttBrokerUrl: typeof binding.mqttBrokerUrl === 'string' ? binding.mqttBrokerUrl.trim() : '',
    mqttTopic: typeof binding.mqttTopic === 'string' ? binding.mqttTopic.trim() : '',
    mqttUsername: typeof binding.mqttUsername === 'string' ? binding.mqttUsername : '',
    mqttPassword: typeof binding.mqttPassword === 'string' ? binding.mqttPassword : '',
  }
}

const normalizeValue = (value, fallbackValue = DEFAULT_FALLBACK_VALUE) => {
  if (value == null || value === '') {
    return fallbackValue
  }

  if (typeof value === 'object') {
    return JSON.stringify(value)
  }

  return String(value)
}

export const useVariableBindingsStore = defineStore('variable-bindings', () => {
  const realtimeDataStore = useRealtimeDataStore()
  const activeBindings = new Map()
  const mqttClients = new Map()
  const mqttBindingRefs = new Map()

  const getClientRecord = (brokerUrl, username, password) => {
    const clientKey = [brokerUrl, username || '', password || ''].join('::')
    let record = mqttClients.get(clientKey)

    if (!record) {
      const client = mqtt.connect(brokerUrl, {
        username: username || undefined,
        password: password || undefined,
        reconnectPeriod: MQTT_RECONNECT_PERIOD,
      })

      record = {
        key: clientKey,
        client,
        topicBindings: new Map(),
      }

      client.on('message', (topic, payload) => {
        const bindingIds = record.topicBindings.get(topic)
        if (!bindingIds?.size) return

        let nextValue = payload.toString()
        try {
          nextValue = JSON.parse(nextValue)
        } catch {
          // Keep plain string payloads unchanged.
        }

        bindingIds.forEach((bindingId) => {
          const binding = activeBindings.get(bindingId)
          if (!binding?.variableKey) return
          realtimeDataStore.setValue(
            binding.variableKey,
            normalizeValue(nextValue, binding.fallbackValue),
          )
        })
      })

      client.on('error', (error) => {
        const message = error instanceof Error ? error.message : 'MQTT 连接失败'
        record.topicBindings.forEach((bindingIds) => {
          bindingIds.forEach((bindingId) => {
            const binding = activeBindings.get(bindingId)
            if (binding?.variableKey) {
              realtimeDataStore.setError(binding.variableKey, message)
            }
          })
        })
      })

      mqttClients.set(clientKey, record)
    }

    return record
  }

  const releaseClientRecord = (clientKey) => {
    const record = mqttClients.get(clientKey)
    if (!record || record.topicBindings.size > 0) return

    record.client.end(true)
    mqttClients.delete(clientKey)
  }

  const unregisterBinding = (bindingId) => {
    const bindingRef = mqttBindingRefs.get(bindingId)
    if (!bindingRef) {
      activeBindings.delete(bindingId)
      return
    }

    const record = mqttClients.get(bindingRef.clientKey)
    if (record) {
      const topicBindings = record.topicBindings.get(bindingRef.topic)
      topicBindings?.delete(bindingId)

      if (topicBindings && topicBindings.size === 0) {
        record.client.unsubscribe(bindingRef.topic)
        record.topicBindings.delete(bindingRef.topic)
      }

      releaseClientRecord(bindingRef.clientKey)
    }

    mqttBindingRefs.delete(bindingId)
    activeBindings.delete(bindingId)
  }

  const registerBinding = (bindingId, rawBinding) => {
    unregisterBinding(bindingId)

    const binding = normalizeBinding(rawBinding)
    if (!binding?.variableKey) {
      return
    }

    realtimeDataStore.setValue(binding.variableKey, binding.fallbackValue)

    if (!binding.mqttBrokerUrl || !binding.mqttTopic) {
      realtimeDataStore.setError(binding.variableKey, 'MQTT 配置不完整')
      return
    }

    const record = getClientRecord(
      binding.mqttBrokerUrl,
      binding.mqttUsername,
      binding.mqttPassword,
    )
    const topicBindings = record.topicBindings.get(binding.mqttTopic) ?? new Set()
    const isFirstSubscriber = topicBindings.size === 0

    topicBindings.add(bindingId)
    record.topicBindings.set(binding.mqttTopic, topicBindings)
    activeBindings.set(bindingId, binding)
    mqttBindingRefs.set(bindingId, {
      clientKey: record.key,
      topic: binding.mqttTopic,
    })

    if (isFirstSubscriber) {
      record.client.subscribe(binding.mqttTopic, (error) => {
        if (error) {
          realtimeDataStore.setError(binding.variableKey, error.message || 'MQTT 订阅失败')
        }
      })
    }
  }

  const clearAllBindings = () => {
    Array.from(activeBindings.keys()).forEach((bindingId) => unregisterBinding(bindingId))
  }

  return {
    registerBinding,
    unregisterBinding,
    clearAllBindings,
  }
})
