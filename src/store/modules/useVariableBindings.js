import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import mqtt from 'mqtt'
import { get } from 'lodash-es'
import { useEditorSettingsStore } from '@/store/modules/useEditorSettings'

const DEFAULT_HTTP_INTERVAL = 5000
const DEFAULT_FALLBACK_VALUE = '--'
const DEFAULT_HTTP_METHOD = 'GET'
const MQTT_RECONNECT_PERIOD = 3000

const normalizeVariableDefinition = (definition) => {
  if (!definition || typeof definition !== 'object') {
    return null
  }

  return {
    variableKey: typeof definition.key === 'string' ? definition.key.trim() : '',
    sourceType: definition.sourceType === 'mqtt' ? 'mqtt' : 'http',
    fallbackValue:
      typeof definition.fallbackValue === 'string' && definition.fallbackValue.length
        ? definition.fallbackValue
        : DEFAULT_FALLBACK_VALUE,
    mqttBrokerUrl:
      typeof definition.mqttBrokerUrl === 'string' ? definition.mqttBrokerUrl.trim() : '',
    mqttTopic: typeof definition.mqttTopic === 'string' ? definition.mqttTopic.trim() : '',
    mqttUsername: typeof definition.mqttUsername === 'string' ? definition.mqttUsername : '',
    mqttPassword: typeof definition.mqttPassword === 'string' ? definition.mqttPassword : '',
    httpUrl: typeof definition.httpUrl === 'string' ? definition.httpUrl.trim() : '',
    httpMethod:
      typeof definition.httpMethod === 'string' && definition.httpMethod
        ? definition.httpMethod.toUpperCase()
        : DEFAULT_HTTP_METHOD,
    httpHeaders: typeof definition.httpHeaders === 'string' ? definition.httpHeaders.trim() : '',
    httpBody: typeof definition.httpBody === 'string' ? definition.httpBody : '',
    httpValuePath:
      typeof definition.httpValuePath === 'string' ? definition.httpValuePath.trim() : '',
    httpInterval:
      Number.isFinite(Number(definition.httpInterval)) && Number(definition.httpInterval) > 0
        ? Number(definition.httpInterval)
        : DEFAULT_HTTP_INTERVAL,
  }
}

const normalizeBinding = (binding) => {
  if (!binding || typeof binding !== 'object') {
    return null
  }

  const variableKey = typeof binding.variableKey === 'string' ? binding.variableKey.trim() : ''
  const sourceMode = binding.sourceMode === 'http' ? 'http' : 'global'

  return {
    variableKey,
    sourceMode,
    fallbackValue:
      typeof binding.fallbackValue === 'string' && binding.fallbackValue.length
        ? binding.fallbackValue
        : DEFAULT_FALLBACK_VALUE,
    httpOverride: {
      httpUrl:
        typeof binding.httpOverride?.httpUrl === 'string'
          ? binding.httpOverride.httpUrl.trim()
          : '',
      httpMethod:
        typeof binding.httpOverride?.httpMethod === 'string' && binding.httpOverride.httpMethod
          ? binding.httpOverride.httpMethod.toUpperCase()
          : DEFAULT_HTTP_METHOD,
      httpHeaders:
        typeof binding.httpOverride?.httpHeaders === 'string'
          ? binding.httpOverride.httpHeaders.trim()
          : '',
      httpBody:
        typeof binding.httpOverride?.httpBody === 'string' ? binding.httpOverride.httpBody : '',
      httpValuePath:
        typeof binding.httpOverride?.httpValuePath === 'string'
          ? binding.httpOverride.httpValuePath.trim()
          : '',
      httpInterval:
        Number.isFinite(Number(binding.httpOverride?.httpInterval)) &&
        Number(binding.httpOverride.httpInterval) > 0
          ? Number(binding.httpOverride.httpInterval)
          : DEFAULT_HTTP_INTERVAL,
    },
  }
}

const createHttpOverrideBinding = (binding) => ({
  variableKey: binding.variableKey,
  sourceType: 'http',
  fallbackValue: binding.fallbackValue,
  mqttBrokerUrl: '',
  mqttTopic: '',
  mqttUsername: '',
  mqttPassword: '',
  httpUrl: binding.httpOverride.httpUrl,
  httpMethod: binding.httpOverride.httpMethod,
  httpHeaders: binding.httpOverride.httpHeaders,
  httpBody: binding.httpOverride.httpBody,
  httpValuePath: binding.httpOverride.httpValuePath,
  httpInterval: binding.httpOverride.httpInterval,
})

const safeParseJson = (rawValue, fallbackValue = {}) => {
  if (!rawValue) return fallbackValue

  try {
    return JSON.parse(rawValue)
  } catch {
    return fallbackValue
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
  const settingsStore = useEditorSettingsStore()
  const values = ref({})
  const errors = ref({})
  const activeBindings = new Map()
  const mqttClients = new Map()
  const mqttBindingRefs = new Map()
  const httpPollers = new Map()

  const setValue = (variableKey, value) => {
    if (!variableKey) return

    values.value[variableKey] = value
    delete errors.value[variableKey]
  }

  const setError = (variableKey, message) => {
    if (!variableKey || !message) return

    errors.value[variableKey] = message
  }

  const clearValue = (variableKey) => {
    if (!variableKey) return

    delete values.value[variableKey]
    delete errors.value[variableKey]
  }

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
          setValue(binding.variableKey, normalizeValue(nextValue, binding.fallbackValue))
        })
      })

      client.on('error', (error) => {
        const message = error instanceof Error ? error.message : 'MQTT 连接失败'
        record.topicBindings.forEach((bindingIds) => {
          bindingIds.forEach((bindingId) => {
            const binding = activeBindings.get(bindingId)
            if (binding?.variableKey) {
              setError(binding.variableKey, message)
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

  const registerMqttBinding = (bindingId, binding) => {
    if (!binding.mqttBrokerUrl || !binding.mqttTopic || !binding.variableKey) {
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
    mqttBindingRefs.set(bindingId, {
      clientKey: record.key,
      topic: binding.mqttTopic,
    })

    if (isFirstSubscriber) {
      record.client.subscribe(binding.mqttTopic, (error) => {
        if (error) {
          setError(binding.variableKey, error.message || 'MQTT 订阅失败')
        }
      })
    }
  }

  const unregisterMqttBinding = (bindingId) => {
    const bindingRef = mqttBindingRefs.get(bindingId)
    if (!bindingRef) return

    const record = mqttClients.get(bindingRef.clientKey)
    if (!record) {
      mqttBindingRefs.delete(bindingId)
      return
    }

    const topicBindings = record.topicBindings.get(bindingRef.topic)
    topicBindings?.delete(bindingId)

    if (topicBindings && topicBindings.size === 0) {
      record.client.unsubscribe(bindingRef.topic)
      record.topicBindings.delete(bindingRef.topic)
    }

    mqttBindingRefs.delete(bindingId)
    releaseClientRecord(bindingRef.clientKey)
  }

  const fetchHttpValue = async (binding) => {
    if (!binding.httpUrl || !binding.variableKey) return

    try {
      const headers = safeParseJson(binding.httpHeaders)
      const requestInit = {
        method: binding.httpMethod,
        headers,
      }

      if (binding.httpMethod !== 'GET' && binding.httpBody) {
        requestInit.body = binding.httpBody
      }

      const response = await fetch(binding.httpUrl, requestInit)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const contentType = response.headers.get('content-type') || ''
      const payload = contentType.includes('application/json')
        ? await response.json()
        : await response.text()

      const nextValue = binding.httpValuePath ? get(payload, binding.httpValuePath) : payload
      setValue(binding.variableKey, normalizeValue(nextValue, binding.fallbackValue))
    } catch (error) {
      setError(binding.variableKey, error instanceof Error ? error.message : 'HTTP 获取变量值失败')
    }
  }

  const registerHttpBinding = (bindingId, binding) => {
    if (!binding.httpUrl || !binding.variableKey) {
      return
    }

    fetchHttpValue(binding)
    const timerId = window.setInterval(() => {
      fetchHttpValue(binding)
    }, binding.httpInterval)

    httpPollers.set(bindingId, timerId)
  }

  const unregisterHttpBinding = (bindingId) => {
    const timerId = httpPollers.get(bindingId)
    if (!timerId) return

    window.clearInterval(timerId)
    httpPollers.delete(bindingId)
  }

  const unregisterBinding = (bindingId) => {
    const binding = activeBindings.get(bindingId)
    if (!binding) return

    if (binding.sourceType === 'mqtt') {
      unregisterMqttBinding(bindingId)
    } else {
      unregisterHttpBinding(bindingId)
    }

    activeBindings.delete(bindingId)
  }

  const registerBinding = (bindingId, rawBinding) => {
    unregisterBinding(bindingId)

    const binding = normalizeBinding(rawBinding)
    if (!binding?.variableKey) {
      return
    }

    const globalDefinition = normalizeVariableDefinition(
      settingsStore.variableCenter.variables.find((item) => item.key === binding.variableKey),
    )
    const resolvedBinding =
      binding.sourceMode === 'http' ? createHttpOverrideBinding(binding) : globalDefinition

    if (!resolvedBinding?.variableKey) {
      setValue(binding.variableKey, binding.fallbackValue)
      setError(binding.variableKey, '未找到全局变量配置')
      return
    }

    resolvedBinding.fallbackValue = binding.fallbackValue || resolvedBinding.fallbackValue
    activeBindings.set(bindingId, resolvedBinding)
    setValue(
      resolvedBinding.variableKey,
      values.value[resolvedBinding.variableKey] ?? resolvedBinding.fallbackValue,
    )

    if (resolvedBinding.sourceType === 'mqtt') {
      registerMqttBinding(bindingId, resolvedBinding)
    } else {
      registerHttpBinding(bindingId, resolvedBinding)
    }
  }

  const getValue = (variableKey, fallbackValue = DEFAULT_FALLBACK_VALUE) => {
    if (!variableKey) return fallbackValue
    return values.value[variableKey] ?? fallbackValue
  }

  const getError = (variableKey) => {
    if (!variableKey) return ''
    return errors.value[variableKey] ?? ''
  }

  const resolveDisplayValue = computed(() => {
    return (binding) => {
      const normalizedBinding = normalizeBinding(binding)
      if (!normalizedBinding?.variableKey) {
        return normalizedBinding?.fallbackValue ?? DEFAULT_FALLBACK_VALUE
      }

      return getValue(normalizedBinding.variableKey, normalizedBinding.fallbackValue)
    }
  })

  const clearAllBindings = () => {
    Array.from(activeBindings.keys()).forEach((bindingId) => unregisterBinding(bindingId))
    Object.keys(values.value).forEach((key) => clearValue(key))
  }

  return {
    values,
    errors,
    registerBinding,
    unregisterBinding,
    getValue,
    getError,
    resolveDisplayValue,
    clearAllBindings,
  }
})
