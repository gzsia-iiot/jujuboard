import { get, set } from 'lodash-es'

const DEFAULT_BINDING_VALUE_TYPE = 'text'
const PSEUDO_BINDING_PROPERTIES = new Set(['value'])

const normalizeString = (value) => {
  return typeof value === 'string' ? value.trim() : ''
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
  const variableId = normalizeString(rule.variableId)
  const requireVariableId = options.requireVariableId !== false

  if (!property || (requireVariableId && !variableId)) {
    return null
  }

  return {
    id: normalizeBindingId(rule),
    property,
    variableId,
    fallbackValue: rule.fallbackValue,
    enabled: rule.enabled !== false,
    valueType: normalizeString(rule.valueType) || DEFAULT_BINDING_VALUE_TYPE,
  }
}

export const normalizeDataBindings = (dataBinding) => {
  if (Array.isArray(dataBinding)) {
    const seenProperties = new Set()

    return dataBinding
      .map((rule) => normalizeBindingRule(rule, { requireVariableId: false }))
      .filter((rule) => {
        if (!rule || seenProperties.has(rule.property)) {
          return false
        }

        seenProperties.add(rule.property)
        return true
      })
  }

  if (dataBinding && typeof dataBinding === 'object' && !Array.isArray(dataBinding)) {
    const variableId = normalizeString(dataBinding.variableId || dataBinding.variableKey)
    if (!variableId) {
      return []
    }

    return [
      {
        id: 'binding-value',
        property: 'value',
        variableId,
        fallbackValue: dataBinding.fallbackValue,
        enabled: dataBinding.enabled !== false,
        valueType: normalizeString(dataBinding.valueType) || DEFAULT_BINDING_VALUE_TYPE,
      },
    ]
  }

  return []
}

const hasRuntimeValue = (runtimeValues, variableId) => {
  return Object.prototype.hasOwnProperty.call(runtimeValues, variableId)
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
  }

  normalizedBindings.forEach((rule) => {
    if (!rule.enabled || !isNonEmptyString(rule.variableId)) {
      return
    }

    const literalValue = PSEUDO_BINDING_PROPERTIES.has(rule.property)
      ? get(resolvedNode.bindingValues, rule.property)
      : get(resolvedNode, rule.property)

    const runtimeValue = hasRuntimeValue(runtimeValues, rule.variableId)
      ? runtimeValues[rule.variableId]
      : undefined

    const nextValue = normalizeResolvedValue(rule, runtimeValue, literalValue)
    setResolvedBindingValue(resolvedNode, rule, nextValue)
  })

  return resolvedNode
}
