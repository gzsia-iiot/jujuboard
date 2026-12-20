import { parseBooleanValue } from './booleanValue.ts'

const DEFAULT_BINDING_VALUE_TYPE = 'text'

const normalizeString = (value) => {
  return typeof value === 'string' ? value.trim() : ''
}

const normalizeBindingId = (rule) => {
  const bindingId = normalizeString(rule?.id)
  if (bindingId) return bindingId

  const property = normalizeString(rule?.property)
  return property ? `binding-${property.replaceAll('.', '-')}` : ''
}

/** 保留还没有选择变量的规则，编辑时需要继续显示。 */
const normalizeBindingRule = (rule) => {
  const property = normalizeString(rule?.property)
  if (!property) return null

  return {
    id: normalizeBindingId(rule),
    property,
    tagId: normalizeString(rule.tagId),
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
  if (!Array.isArray(dataBinding)) return []

  const seenProperties = new Set()
  return dataBinding.map(normalizeBindingRule).filter((rule) => {
    if (!rule || seenProperties.has(rule.property)) return false
    seenProperties.add(rule.property)
    return true
  })
}

const normalizeNumberValue = (value, fallbackValue, literalValue) => {
  const nextValue = Number(value)
  if (Number.isFinite(nextValue)) {
    return nextValue
  }

  // 面板中留空的回退值是 ''，Number('') 为 0，不能当作用户填了 0。
  const isBlankFallback = fallbackValue == null || String(fallbackValue).trim() === ''
  const fallbackNumber = isBlankFallback ? Number.NaN : Number(fallbackValue)
  if (Number.isFinite(fallbackNumber)) {
    return fallbackNumber
  }

  return literalValue
}

const normalizeBooleanValue = (value, fallbackValue, literalValue) =>
  parseBooleanValue(value) ?? parseBooleanValue(fallbackValue) ?? literalValue

export const resolveBindingValue = (rule, runtimeValue, literalValue) => {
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
