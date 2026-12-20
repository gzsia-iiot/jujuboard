import { isVariableValue } from '../core/bindings/variableDisplay.ts'
import type { BoardNode, DataBindingRule } from '../core/types.ts'
import type { VariableDefinition } from '../variables/variableCatalog.ts'
import { getKnownType } from './commandEditing.ts'

/** 输出值使用的填写方式。 */
export const getValueKind = ({ property, valueType }: DataBindingRule) => {
  if (valueType === 'color') return 'color'
  return property === 'imageUrl' || property === 'url' ? 'image' : 'text'
}

/** 变量对应的显示设置，开关量没有单位和小数。 */
const getDisplaySettings = (variable?: VariableDefinition) => {
  if (!variable || variable.dataType === 'boolean') return {}
  return {
    format: variable.unit ? `{val} ${variable.unit}` : undefined,
    decimals: variable.decimals,
  }
}

/** 只有显示文字的属性才能带单位；图片地址和数值输入不能。 */
const isDisplayText = ({ property, valueType }: DataBindingRule) =>
  valueType === 'text' && (property === 'value' || property === 'text')

/**
 * 选择变量，并填入它的单位和小数位数。
 * 用户自己填写的内容不改动；仍是上一个变量自动填入的内容时换成新变量的，避免单位张冠李戴。
 */
export const changeBindingTag = (
  rule: DataBindingRule,
  tagId: string,
  findVariable: (tagId: string) => VariableDefinition | undefined,
): DataBindingRule => {
  const next = { ...rule, tagId }
  if ((rule.mode ?? 'direct') !== 'direct' || !isDisplayText(rule)) return next

  const variable = findVariable(tagId)
  // 手动输入的变量可能不在列表中，单位未知时保留现有设置。
  if (tagId && !variable) return next

  const previous = getDisplaySettings(findVariable(rule.tagId ?? ''))
  const settings = getDisplaySettings(variable)
  if (!rule.format || rule.format === previous.format) next.format = settings.format
  if (rule.decimals === undefined || rule.decimals === previous.decimals) {
    next.decimals = settings.decimals
  }
  return next
}

type FindVariable = (tagId: string) => VariableDefinition | undefined

const getVariableContent = (variable?: VariableDefinition) => {
  // 目录中没有名称时用编号代替，编号不适合显示在画面上。
  const label = variable && variable.name !== variable.id ? variable.name : ''
  if (!variable || variable.dataType === 'boolean') return { label, unit: '', decimals: undefined }
  return { label, unit: variable.unit, decimals: variable.decimals }
}

/**
 * 为变量图元选择变量时，一起填入名称、单位和小数位数。
 * 只替换空白的或上一个变量自动填入的内容；用户填写的和特意清空的都保留。
 */
const getContentPatch = (
  node: BoardNode,
  rule: DataBindingRule,
  tagId: string,
  findVariable: FindVariable,
): Partial<BoardNode> => {
  const variable = findVariable(tagId)
  // 手动输入的变量可能不在列表中，保留现有设置。
  if (tagId && !variable) return {}
  const previous = getVariableContent(findVariable(rule.tagId ?? ''))
  const next = getVariableContent(variable)
  const isDirect = (rule.mode ?? 'direct') === 'direct'
  return {
    ...((node.label ?? '') === previous.label ? { label: next.label } : {}),
    ...(isDirect && (node.unit ?? '') === previous.unit ? { unit: next.unit } : {}),
    ...(isDirect && (node.decimals ?? undefined) === previous.decimals
      ? { decimals: next.decimals }
      : {}),
  }
}

/** 选择变量后需要修改的图元属性，作为一次操作撤销。 */
export const changeNodeBindingTag = (
  node: BoardNode,
  bindings: DataBindingRule[],
  bindingId: string,
  tagId: string,
  findVariable: FindVariable,
): Partial<BoardNode> => {
  const rule = bindings.find(({ id }) => id === bindingId)
  if (!rule) return {}
  const isVariable = isVariableValue(node, rule)
  const next = isVariable ? { ...rule, tagId } : changeBindingTag(rule, tagId, findVariable)
  return {
    dataBinding: bindings.map((binding) => (binding === rule ? next : binding)),
    ...(isVariable ? getContentPatch(node, rule, tagId, findVariable) : {}),
  }
}

/** 直接绑定时，变量类型与属性不合适的提示。类型未知时不提示。 */
export const getBindingTypeHint = (rule: DataBindingRule, variable?: VariableDefinition) => {
  const type = getKnownType(variable)
  if (!type || (rule.mode ?? 'direct') !== 'direct') return ''
  const name = `“${variable!.name}”`
  if (rule.valueType === 'boolean' && type === 'number') {
    return `${name}是数值变量，这里只能识别 0 和 1。需要按大小判断时，请使用“区间映射”或“公式表达式”`
  }
  if (rule.valueType === 'color') {
    const mode = type === 'number' ? '区间映射' : '枚举映射'
    return `${name}的值不是颜色，请使用“${mode}”设置对应的颜色`
  }
  if (rule.valueType === 'number' && type === 'boolean') {
    return `${name}是开关变量，这里只会得到 1 或 0。请使用“枚举映射”设置对应的数值`
  }
  return ''
}
