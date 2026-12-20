import { parseExtraPayload } from '../core/actions/actions.ts'
import type { SendCommandAction } from '../core/types.ts'
import type { VariableDataType, VariableDefinition } from '../variables/variableCatalog.ts'

export type CommandMode = 'set' | 'toggle' | 'adjust'

const MODES: Array<{ value: CommandMode; label: string; types: VariableDataType[] }> = [
  { value: 'set', label: '设为', types: ['boolean', 'number', 'text'] },
  { value: 'toggle', label: '切换', types: ['boolean'] },
  { value: 'adjust', label: '增减', types: ['number'] },
]

export const getCommandMode = ({ toggle, adjust }: SendCommandAction): CommandMode => {
  if (adjust) return 'adjust'
  return toggle ? 'toggle' : 'set'
}

/** 变量列表中没有写明类型的 Tag 也是 text，因此只有开关量和数值是确定的。 */
export const getKnownType = (variable?: VariableDefinition) =>
  variable && variable.dataType !== 'text' ? variable.dataType : undefined

export const getValueDataType = (value: unknown): VariableDataType | undefined => {
  if (typeof value === 'boolean') return 'boolean'
  if (typeof value === 'number') return 'number'
  return typeof value === 'string' ? 'text' : undefined
}

/** 类型不确定时不限制方式。 */
export const getModeOptions = (type?: VariableDataType) =>
  MODES.filter(({ types }) => !type || types.includes(type)).map(({ value, label }) => ({
    value,
    label,
  }))

export const changeCommandMode = (step: SendCommandAction, mode: CommandMode) => ({
  ...step,
  value: undefined,
  toggle: mode === 'toggle' ? true : undefined,
  adjust: mode === 'adjust' ? { step: 1 } : undefined,
})

/** 换成其他类型的变量时，去掉不适用的方式和目标值。 */
export const changeCommandTag = (
  step: SendCommandAction,
  tagId: string,
  variable?: VariableDefinition,
): SendCommandAction => {
  const next = { ...step, tagId }
  const type = getKnownType(variable)
  if (!type) return next
  const mode = getCommandMode(step)
  if (!getModeOptions(type).some(({ value }) => value === mode)) {
    return changeCommandMode(next, 'set')
  }
  return mode === 'set' && getValueDataType(step.value) !== type
    ? { ...next, value: undefined }
    : next
}

/** 返回配置中需要修正的问题，没有问题时返回空字符串。 */
export const getCommandProblem = (step: SendCommandAction, variable?: VariableDefinition) => {
  if (!step.tagId) return '请选择要写入的变量'
  const type = getKnownType(variable)
  const mode = getCommandMode(step)
  if (!getModeOptions(type).some(({ value }) => value === mode)) return '变量类型不支持这种方式'
  if (step.adjust) {
    const { step: amount, min, max } = step.adjust
    if (!amount) return '请填写增减量，负数为减少'
    if (amount > 0 && max === undefined) return '增加数值需要设置上限'
    if (amount < 0 && min === undefined) return '减少数值需要设置下限'
    return min !== undefined && max !== undefined && min > max ? '下限不能大于上限' : ''
  }
  if (mode === 'toggle') return ''
  if (step.value === undefined) return '请填写要写入的值'
  return type && getValueDataType(step.value) !== type ? '值与变量类型不符，请重新填写' : ''
}

/** 折叠“高级设置”时也要能看出改过哪些。 */
export const getChangedSettings = (step: SendCommandAction) =>
  [
    step.waitReadback === false ? '不等待回读' : '',
    step.extraPayload ? '附加参数' : '',
  ].filter(Boolean)

export type ExtraPayloadInput =
  | { payload: Record<string, unknown>; error?: undefined }
  | { payload?: undefined; error: string }

/** 附加参数只支持 JSON 对象，留空表示没有。 */
export const parseExtraPayloadText = (text: string): ExtraPayloadInput => {
  let raw: unknown = {}
  try {
    if (text.trim()) raw = JSON.parse(text)
  } catch {
    raw = null
  }
  try {
    return { payload: parseExtraPayload(raw) }
  } catch (error) {
    return { error: (error as Error).message }
  }
}

export const formatExtraPayload = (payload?: Record<string, unknown>) =>
  payload && Object.keys(payload).length ? JSON.stringify(payload) : ''
