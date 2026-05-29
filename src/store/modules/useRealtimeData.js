import { computed, shallowReactive } from 'vue'
import { defineStore } from 'pinia'

const DEFAULT_FALLBACK_VALUE = '--'

const normalizeTagId = (tagId) => {
  if (typeof tagId !== 'string') return ''
  return tagId.trim()
}

// errors 有什么用？
export const useRealtimeDataStore = defineStore('realtime-data', () => {
  const values = shallowReactive({})
  const errors = shallowReactive({})

  const setValue = (tagId, value) => {
    const key = normalizeTagId(tagId)
    if (!key) return

    values[key] = value
    delete errors[key]
  }

  const setValues = (payload = {}) => {
    if (!payload || typeof payload !== 'object') return

    Object.entries(payload).forEach(([tagId, value]) => {
      setValue(tagId, value)
    })
  }

  const setError = (tagId, message) => {
    const key = normalizeTagId(tagId)
    if (!key || !message) return

    errors[key] = String(message)
  }

  const clearValue = (tagId) => {
    const key = normalizeTagId(tagId)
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

  const getValue = (tagId, fallbackValue = DEFAULT_FALLBACK_VALUE) => {
    const key = normalizeTagId(tagId)
    if (!key) return fallbackValue
    return values[key] ?? fallbackValue
  }

  const getError = (tagId) => {
    const key = normalizeTagId(tagId)
    if (!key) return ''
    return errors[key] ?? ''
  }

  const hasValue = (tagId) => {
    const key = normalizeTagId(tagId)
    if (!key) return false
    return Object.prototype.hasOwnProperty.call(values, key)
  }

  const hasError = (tagId) => {
    const key = normalizeTagId(tagId)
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
