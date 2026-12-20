import type {
  ActionResult,
  BoardNode,
  SendCommandAction,
  ValueAdjustment,
} from '../types.ts'

/** 各字段可以包含模板变量，由 CommandService 解析。 */
export interface NodeCommand {
  tagId: string
  value?: unknown
  /** 随命令发送的其他字段。 */
  extraPayload?: Record<string, unknown>
  source: string
  /** 下发时由 CommandService 按 tagId 的当前状态取反，填入 value。 */
  toggle?: boolean
  /** 下发时由 CommandService 在 tagId 的当前值上增减，填入 value。 */
  adjust?: ValueAdjustment
}

export type CommandDraft =
  | { command: NodeCommand }
  | { error: ActionResult & { message: string } }

const toText = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const parseLimit = (value: unknown, fallback: number) => {
  if (value === null || value === undefined || value === '') return fallback
  const limit = Number(value)
  return Number.isFinite(limit) ? limit : fallback
}

/** 数值输入写回它直接绑定的变量。映射和公式的结果不能写回。 */
export const getNodeCommandTagId = (node: Pick<BoardNode, 'dataBinding'>) => {
  const rule = node.dataBinding?.find(
    ({ property }) => property === 'value',
  )
  const isDirect = rule?.enabled !== false && (rule?.mode ?? 'direct') === 'direct'
  return isDirect ? toText(rule?.tagId) : ''
}

export const formatLimits = (min = -Infinity, max = Infinity) =>
  [Number.isFinite(min) ? `≥ ${min}` : '', Number.isFinite(max) ? `≤ ${max}` : '']
    .filter(Boolean)
    .join('，')

const toNumericValue = (value: unknown) => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value
  if (typeof number !== 'number' || !Number.isFinite(number)) return null
  // 设备常用单精度浮点，72.1 会上报成 72.0999985，按原来的写法计算。
  const short = Number(number.toPrecision(7))
  return Math.fround(short) === number ? short : number
}

/** 计算增减后的值。超限时拒绝，不能改成上下限再下发。 */
export const adjustValue = (
  currentValue: unknown,
  { step, min, max }: ValueAdjustment,
): { value: number } | { error: string } => {
  if (!step) return { error: '未设置增减量' }
  if (step > 0 && max === undefined) return { error: '增加数值需要设置上限' }
  if (step < 0 && min === undefined) return { error: '减少数值需要设置下限' }
  const current = toNumericValue(currentValue)
  if (current === null) return { error: '当前值未知，无法增减' }
  // 去掉 0.1 + 0.2 这类计算误差。
  const value = Number((current + step).toPrecision(12))
  if (value < (min ?? -Infinity) || value > (max ?? Infinity)) {
    return { error: `增减后为 ${value}，超出允许范围（${formatLimits(min, max)}），未下发` }
  }
  return { value }
}

export const createNumericCommand = (view: BoardNode, rawValue: unknown): CommandDraft => {
  const value = rawValue === '' || rawValue == null ? Number.NaN : Number(rawValue)
  if (!Number.isFinite(value)) {
    return { error: { ok: false, code: 'invalid-value', message: '请输入有效数字' } }
  }

  // 超限直接拒绝，不能改成另一个值再下发。
  const min = parseLimit(view.min, -Infinity)
  const max = parseLimit(view.max, Infinity)
  if (value < min || value > max) {
    return {
      error: {
        ok: false,
        code: 'out-of-range',
        message: `超出允许范围（${formatLimits(min, max)}），未下发`,
      },
    }
  }

  // 同样只拒绝，不能替用户四舍五入。
  const precision = parseLimit(view.precision, Infinity)
  if (Number.isFinite(precision) && Number(value.toFixed(Math.min(Math.max(0, precision), 100))) !== value) {
    const allowed = precision > 0 ? `最多允许 ${precision} 位小数` : '只能输入整数'
    return { error: { ok: false, code: 'invalid-value', message: `${allowed}，未下发` } }
  }

  return {
    command: {
      tagId: getNodeCommandTagId(view),
      value,
      source: 'arc-numeric-input',
    },
  }
}

export const createActionCommand = (nodeId: string, action: SendCommandAction): NodeCommand => ({
  tagId: action.tagId,
  value: action.value,
  extraPayload: action.extraPayload,
  source: nodeId,
  toggle: action.toggle,
  adjust: action.adjust,
})
