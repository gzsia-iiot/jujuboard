import { get, set } from 'lodash-es'

const DEFAULT_BINDING_VALUE_TYPE = 'text'
const PSEUDO_BINDING_PROPERTIES = new Set(['value'])

const normalizeString = (value) => {
  return typeof value === 'string' ? value.trim() : ''
}

const isRuntimeSnapshot = (value) => {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      ('tagId' in value ||
        'quality' in value ||
        'timestamp' in value ||
        'connectionState' in value ||
        'sourceTimestamp' in value ||
        'sequence' in value ||
        'error' in value),
  )
}

const isNonEmptyString = (value) => normalizeString(value).length > 0

const normalizeBindingId = (rule) => {
  const bindingId = normalizeString(rule?.id)
  if (bindingId) return bindingId

  const property = normalizeString(rule?.property)
  return property ? `binding-${property.replaceAll('.', '-')}` : ''
}

const normalizeBindingRule = (rule = {}, options = {}) => {
  const property = normalizeString(rule.property)
  const tagId = normalizeString(rule.tagId)
  const requireTagId = options.requireTagId !== false

  if (!property || (requireTagId && !tagId)) {
    return null
  }

  return {
    id: normalizeBindingId(rule),
    property,
    tagId,
    fallbackValue: rule.fallbackValue,
    enabled: rule.enabled !== false,
    valueType: normalizeString(rule.valueType) || DEFAULT_BINDING_VALUE_TYPE,
    ...(rule.mode !== undefined ? { mode: rule.mode } : {}),
    ...(rule.decimals !== undefined ? { decimals: rule.decimals } : {}),
    ...(rule.format !== undefined ? { format: rule.format } : {}),
    ...(rule.valueMap !== undefined ? { valueMap: rule.valueMap } : {}),
    ...(rule.ranges !== undefined ? { ranges: rule.ranges } : {}),
    ...(rule.expression !== undefined ? { expression: rule.expression } : {}),
  }
}

export const normalizeDataBindings = (dataBinding) => {
  if (Array.isArray(dataBinding)) {
    const seenProperties = new Set()

    return dataBinding
      .map((rule) => normalizeBindingRule(rule, { requireTagId: false }))
      .filter((rule) => {
        if (!rule || seenProperties.has(rule.property)) {
          return false
        }

        seenProperties.add(rule.property)
        return true
      })
  }

  if (dataBinding && typeof dataBinding === 'object' && !Array.isArray(dataBinding)) {
    const tagId = normalizeString(dataBinding.tagId)
    if (!tagId) {
      return []
    }

    return [
      {
        id: 'binding-value',
        property: 'value',
        tagId,
        fallbackValue: dataBinding.fallbackValue,
        enabled: dataBinding.enabled !== false,
        valueType: normalizeString(dataBinding.valueType) || DEFAULT_BINDING_VALUE_TYPE,
      },
    ]
  }

  return []
}

const hasRuntimeValue = (runtimeValues, tagId) => {
  return Object.prototype.hasOwnProperty.call(runtimeValues, tagId)
}

const getRuntimeSnapshot = (runtimeValues, tagId) => {
  if (!hasRuntimeValue(runtimeValues, tagId)) {
    return null
  }

  const runtimeEntry = runtimeValues[tagId]
  if (!isRuntimeSnapshot(runtimeEntry)) {
    return null
  }

  return {
    tagId: normalizeString(runtimeEntry.tagId) || tagId,
    value: runtimeEntry.value,
    quality: normalizeString(runtimeEntry.quality),
    timestamp: normalizeString(runtimeEntry.timestamp),
    sourceTimestamp: normalizeString(runtimeEntry.sourceTimestamp),
    connectionState: normalizeString(runtimeEntry.connectionState),
    error: normalizeString(runtimeEntry.error),
    sequence: Number.isFinite(runtimeEntry.sequence) ? runtimeEntry.sequence : null,
  }
}

const getRuntimeValue = (runtimeValues, tagId) => {
  if (!hasRuntimeValue(runtimeValues, tagId)) {
    return undefined
  }

  const runtimeEntry = runtimeValues[tagId]
  return isRuntimeSnapshot(runtimeEntry) ? runtimeEntry.value : runtimeEntry
}

const normalizeNumberValue = (value, fallbackValue, literalValue) => {
  const nextValue = Number(value)
  if (Number.isFinite(nextValue)) {
    return nextValue
  }

  const fallbackNumber = Number(fallbackValue)
  if (Number.isFinite(fallbackNumber)) {
    return fallbackNumber
  }

  return literalValue
}

const normalizeBooleanValue = (value, fallbackValue, literalValue) => {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false

  if (typeof fallbackValue === 'boolean') return fallbackValue
  if (fallbackValue === 'true') return true
  if (fallbackValue === 'false') return false

  return literalValue
}

const normalizeResolvedValue = (rule, runtimeValue, literalValue) => {
  if (rule.valueType === 'number') {
    return normalizeNumberValue(runtimeValue, rule.fallbackValue, literalValue)
  }

  if (rule.valueType === 'boolean') {
    return normalizeBooleanValue(runtimeValue, rule.fallbackValue, literalValue)
  }

  if (runtimeValue == null || runtimeValue === '') {
    return rule.fallbackValue ?? literalValue
  }

  return String(runtimeValue)
}

export const resolveBindingValue = (rule, runtimeValue, literalValue) => {
  return normalizeResolvedValue(rule, runtimeValue, literalValue)
}

const setResolvedBindingValue = (targetNode, rule, nextValue) => {
  if (PSEUDO_BINDING_PROPERTIES.has(rule.property)) {
    set(targetNode.bindingValues, rule.property, nextValue)
    return
  }

  set(targetNode, rule.property, nextValue)
}

export const resolveNodeBindings = (node = {}, runtimeValues = {}) => {
  const normalizedBindings = normalizeDataBindings(node.dataBinding)
  const resolvedNode = {
    ...node,
    dataBinding: normalizedBindings,
    bindingValues: { ...(node.bindingValues ?? {}) },
    bindingSnapshots: { ...(node.bindingSnapshots ?? {}) },
  }

  normalizedBindings.forEach((rule) => {
    if (!rule.enabled || !isNonEmptyString(rule.tagId)) {
      return
    }

    const literalValue = PSEUDO_BINDING_PROPERTIES.has(rule.property)
      ? get(resolvedNode.bindingValues, rule.property)
      : get(resolvedNode, rule.property)

    const runtimeSnapshot = getRuntimeSnapshot(runtimeValues, rule.tagId)
    const runtimeValue = getRuntimeValue(runtimeValues, rule.tagId)

    const nextValue = normalizeResolvedValue(rule, runtimeValue, literalValue)
    setResolvedBindingValue(resolvedNode, rule, nextValue)

    if (runtimeSnapshot) {
      set(resolvedNode.bindingSnapshots, rule.property, runtimeSnapshot)
    }
  })

  return resolvedNode
}
