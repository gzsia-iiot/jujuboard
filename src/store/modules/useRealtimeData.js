import { computed, shallowReactive } from 'vue'
import { defineStore } from 'pinia'

const DEFAULT_FALLBACK_VALUE = '--'

const normalizeVariableKey = (variableKey) => {
  if (typeof variableKey !== 'string') return ''
  return variableKey.trim()
}

// errors 有什么用？
export const useRealtimeDataStore = defineStore('realtime-data', () => {
  const values = shallowReactive({})
  const errors = shallowReactive({})

  const setValue = (variableKey, value) => {
    const key = normalizeVariableKey(variableKey)
    if (!key) return

    values[key] = value
    delete errors[key]
  }

  const setValues = (payload = {}) => {
    if (!payload || typeof payload !== 'object') return

    Object.entries(payload).forEach(([variableKey, value]) => {
      setValue(variableKey, value)
    })
  }

  const setError = (variableKey, message) => {
    const key = normalizeVariableKey(variableKey)
    if (!key || !message) return

    errors[key] = String(message)
  }

  const clearValue = (variableKey) => {
    const key = normalizeVariableKey(variableKey)
    if (!key) return

    delete values[key]
    delete errors[key]
  }

  const clearAll = () => {
    Object.keys(values).forEach((key) => {
      delete values[key]
    })
    Object.keys(errors).forEach((key) => {
      delete errors[key]
    })
  }

  const getValue = (variableKey, fallbackValue = DEFAULT_FALLBACK_VALUE) => {
    const key = normalizeVariableKey(variableKey)
    if (!key) return fallbackValue
    return values[key] ?? fallbackValue
  }

  const getError = (variableKey) => {
    const key = normalizeVariableKey(variableKey)
    if (!key) return ''
    return errors[key] ?? ''
  }

  const hasValue = (variableKey) => {
    const key = normalizeVariableKey(variableKey)
    if (!key) return false
    return Object.prototype.hasOwnProperty.call(values, key)
  }

  const hasError = (variableKey) => {
    const key = normalizeVariableKey(variableKey)
    if (!key) return false
    return Object.prototype.hasOwnProperty.call(errors, key)
  }

  const snapshot = computed(() => ({
    values: { ...values },
    errors: { ...errors },
  }))

  return {
    values,
    errors,
    setValue,
    setValues,
    setError,
    clearValue,
    clearAll,
    getValue,
    getError,
    hasValue,
    hasError,
    snapshot,
  }
})
