import { parseBooleanValue } from '../../utils/booleanValue.ts'
import { resolveBindingValue } from '../../utils/propertyBindings.js'
import { compileExpression } from './evaluateExpression.ts'
import type { DataBindingRule } from '../types.ts'

export type BindingValueReader = (tagId: string) => unknown

export interface CompiledBinding {
  nodeId: string
  ruleId: string
  targetProp: string
  deps: string[]
  evaluate: (getValue: BindingValueReader, literalValue?: unknown) => unknown
  error?: string
}

/** 还含有没有值的模板变量，例如 ${$dev}.temp。 */
export const isUnresolvedVariable = (value: string) => /\$\{\$[^}]+\}/.test(value)

export const resolveBindingVariables = (
  value: string,
  contextVars: Record<string, string> = {},
) => {
  return value.replace(
    /\$\{(\$[^}]+)\}/g,
    (_, name: string) => contextVars[name] ?? `\${${name}}`,
  )
}

export const resolveExpressionVariables = (
  expression: string,
  contextVars: Record<string, string> = {},
) => {
  return expression.replace(/\$\{([^}]+)\}(\.[A-Za-z0-9_$.]+)?/g, (_, content: string, suffix = '') => {
    const [root, ...rest] = content.trim().split('.')
    const replacement = contextVars[root]
    if (!replacement) {
      // 参数还没有值（例如在编辑器中）时，把后缀并入变量名，公式仍能解析。
      return root.startsWith('$')
        ? `\${${content.trim()}${suffix}}`
        : `\${${content.trim()}}${suffix}`
    }
    return `\${${replacement}${rest.length ? `.${rest.join('.')}` : ''}${suffix}}`
  })
}

export const VISIBLE_PROPERTY = 'properties.visible'

/** 绑定结果不是开关值时按空值回退处理，没有回退值就显示：警告图标不能因为数据异常而消失。 */
export const resolveVisibility = (output: unknown, fallbackValue: unknown) =>
  parseBooleanValue(output) ?? parseBooleanValue(fallbackValue) ?? true

/** 查找映射键。优先按原样匹配，其次把 true、1、on 等开关量写法视为相同。 */
const findMapKey = (rule: DataBindingRule, raw: unknown) => {
  const keys = Object.keys(rule.valueMap ?? {})
  if (keys.includes(String(raw))) return String(raw)
  const state = parseBooleanValue(raw)
  return state === null ? undefined : keys.find((key) => parseBooleanValue(key) === state)
}

const NO_VALUE = Symbol()

export const isBlank = (value: unknown) =>
  value == null || (typeof value === 'string' && !value.trim())

/** Tag 已上报但没有值。数值和布尔绑定中的空字符串同样不是有效值。 */
export const isEmptyTagValue = (rule: DataBindingRule, raw: unknown) =>
  raw === null ||
  (isBlank(raw) &&
    raw !== undefined &&
    (rule.mode === 'range' || ['number', 'boolean'].includes(rule.valueType)))

/** 开关量绑定收到了无法识别的值，例如 2 或“运行”。 */
export const isInvalidBoolean = (rule: DataBindingRule, raw: unknown) =>
  rule.valueType === 'boolean' &&
  (rule.mode ?? 'direct') === 'direct' &&
  !isBlank(raw) &&
  parseBooleanValue(raw) === null

/** 直接交给画布的数值，例如位置和尺寸，不能是文字。 */
const isCanvasNumber = ({ property, valueType }: DataBindingRule) =>
  valueType === 'number' && property !== 'value' && property !== 'text'

/** 属性面板中的输出值按文字保存，使用前转换为属性需要的类型，无法转换时返回 NO_VALUE。 */
const convertOutput = (rule: DataBindingRule, value: unknown): unknown => {
  if (rule.valueType === 'boolean') return parseBooleanValue(value) ?? NO_VALUE
  if (!isCanvasNumber(rule)) return value
  const numeric = isBlank(value) ? Number.NaN : Number(value)
  return Number.isFinite(numeric) ? numeric : NO_VALUE
}

/** 没有填写，或者填写的内容不能用于该属性时返回 undefined。 */
const getFallback = (rule: DataBindingRule) => {
  const fallback = isBlank(rule.fallbackValue)
    ? NO_VALUE
    : convertOutput(rule, rule.fallbackValue)
  return fallback === NO_VALUE ? undefined : fallback
}

/** 映射或区间匹配到的输出，没有匹配或输出不能用于该属性时返回 NO_VALUE。 */
const findMatch = (rule: DataBindingRule, raw: unknown): unknown => {
  if (rule.mode === 'map') {
    const key = findMapKey(rule, raw)
    return key === undefined ? NO_VALUE : convertOutput(rule, rule.valueMap![key])
  }
  const numeric = isBlank(raw) ? Number.NaN : Number(raw)
  const matched = Number.isFinite(numeric)
    ? rule.ranges?.find(({ min = -Infinity, max = Infinity }) => numeric >= min && numeric < max)
    : undefined
  return matched ? convertOutput(rule, matched.value) : NO_VALUE
}

/** Tag 有值，但映射或区间没有对应的输出，也没有填写空值回退。 */
export const isUnmatched = (rule: DataBindingRule, raw: unknown) =>
  (rule.mode === 'map' || rule.mode === 'range') &&
  raw !== undefined &&
  !isEmptyTagValue(rule, raw) &&
  getFallback(rule) === undefined &&
  findMatch(rule, raw) === NO_VALUE

/** 没有可用输出时的显示。显示内容的属性不保留上一个值，否则旧值看起来像刚更新的。 */
const getEmptyOutput = (rule: DataBindingRule, literalValue: unknown) => {
  if (rule.property === 'value') return null
  if (rule.property === 'text') return '--'
  // 位置、尺寸等没有回退值时保持当前布局，避免元素跳动。
  if (rule.valueType === 'number') return literalValue
  // 颜色、图片等由状态映射而来，保留上一个输出会显示成错误的状态。
  if ((rule.mode ?? 'direct') !== 'direct') return rule.fallbackValue
  if (rule.valueType === 'boolean') return literalValue
  return rule.fallbackValue ?? literalValue
}

const resolveDecimals = (decimals: number | undefined) => {
  return Number.isInteger(decimals) && decimals! >= 0 && decimals! <= 20 ? decimals : undefined
}

/** 小数位数和格式只用于显示内容，开关、颜色、位置和尺寸不能变成带单位的文字。 */
export const isFormattable = (rule: DataBindingRule) =>
  (rule.mode === undefined || ['direct', 'expression'].includes(rule.mode)) &&
  !['boolean', 'color'].includes(rule.valueType) &&
  !isCanvasNumber(rule)

/** 没有设置小数位数时只去掉浮点误差，例如 3.3000000000000003。 */
const formatNumber = (value: number, decimals: number | undefined) => {
  if (decimals === undefined) {
    return Number.isInteger(value) ? value : Number(value.toPrecision(15))
  }
  const text = value.toFixed(decimals)
  // -0.04 保留 1 位时不显示成 -0.0。
  return Number(text) === 0 ? text.replace('-', '') : text
}

const createFormatter = (rule: DataBindingRule) => {
  if (!isFormattable(rule)) return (value: unknown) => value
  const decimals = resolveDecimals(rule.decimals)
  return (value: unknown) => {
    let output = value
    if (typeof value === 'number' && Number.isFinite(value)) {
      output = formatNumber(value, decimals)
      if (rule.valueType !== 'number') output = String(output)
    } else if (decimals !== undefined && typeof value === 'string' && value.trim()) {
      // 有的数据源用文字传数值。
      const numeric = Number(value)
      if (Number.isFinite(numeric)) output = formatNumber(numeric, decimals)
    }
    return rule.format ? rule.format.replaceAll('{val}', String(output)) : output
  }
}

export const compileBinding = (
  nodeId: string,
  rule: DataBindingRule,
  contextVars: Record<string, string> = {},
): CompiledBinding => {
  const realTagId = resolveBindingVariables(rule.tagId ?? '', contextVars)
  const mode = rule.mode ?? 'direct'
  const format = createFormatter(rule)
  const getFallbackOutput = (literalValue: unknown) =>
    getFallback(rule) ?? getEmptyOutput(rule, literalValue)
  if (mode === 'expression') {
    const expression = compileExpression(
      resolveExpressionVariables(rule.expression ?? '', contextVars),
    )
    return {
      nodeId,
      ruleId: rule.id,
      targetProp: rule.property,
      deps: expression.deps,
      error: expression.error,
      evaluate: (getValue, literalValue) => {
        const result = expression.evaluate(getValue)
        const isFailed = result === undefined || Number.isNaN(result)
        const output = isFailed ? NO_VALUE : convertOutput(rule, result)
        return output === NO_VALUE ? getFallbackOutput(literalValue) : format(output)
      },
    }
  }

  const ruleWithoutFallback = { ...rule, fallbackValue: undefined }

  return {
    nodeId,
    ruleId: rule.id,
    targetProp: rule.property,
    deps: realTagId ? [realTagId] : [],
    evaluate: (getValue, literalValue) => {
      const raw = getValue(realTagId)
      const isEmpty = isEmptyTagValue(rule, raw) || isInvalidBoolean(rule, raw)
      if (isEmpty && isBlank(rule.fallbackValue)) return getEmptyOutput(rule, literalValue)
      if (mode !== 'direct') {
        const matched = isEmpty || raw === undefined ? NO_VALUE : findMatch(rule, raw)
        return matched === NO_VALUE ? getFallbackOutput(literalValue) : matched
      }

      // 按文本绑定时也要在转成文字之前处理小数。
      if (typeof raw === 'number' && Number.isFinite(raw) && isFormattable(rule)) return format(raw)
      const output = isEmpty ? NO_VALUE : resolveBindingValue(ruleWithoutFallback, raw, NO_VALUE)
      if (output !== NO_VALUE) return format(output)
      // 空值回退和保留的旧结果原样显示，带上单位会像真实数据。
      return resolveBindingValue(rule, undefined, literalValue)
    },
  }
}
