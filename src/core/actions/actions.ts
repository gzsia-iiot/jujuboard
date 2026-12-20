import { parseScreenParams } from './screenParams.ts'
import type { ScreenParams } from './screenParams.ts'
import type {
  ActionResult,
  ActionType,
  CommandValue,
  NodeAction,
  SendCommandAction,
  ValueAdjustment,
} from '../types.ts'

/** 动作执行时可用的能力，由 RuntimeEngine 提供。 */
export interface ActionContext {
  /** 替换模板变量，仍有未配置的变量时返回 null。 */
  resolve: (text: string) => string | null
  isModal: (nodeId: string) => boolean
  openModal: (nodeId: string, params: ScreenParams) => void
  /** 返回不能跳转的原因，可以跳转时返回空字符串。 */
  checkNavigation: (screenId: string) => string | Promise<string>
  navigate: (screenId: string, params: ScreenParams) => void
  sendCommand: (action: SendCommandAction) => Promise<ActionResult>
}

type ActionOf<Type extends ActionType> = Extract<NodeAction, { type: Type }>
type ActionFields<Type extends ActionType> = Omit<ActionOf<Type>, 'id' | 'type' | 'enabled'>

interface ActionDefinition<Type extends ActionType> {
  label: string
  /** 从外部数据中取出本动作的字段，缺少的补默认值，无法识别时抛出原因。 */
  parse: (raw: Record<string, unknown>) => ActionFields<Type>
  run: (action: ActionOf<Type>, context: ActionContext) => ActionResult | Promise<ActionResult>
}

const toText = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const toOptionalNumber = (key: string, value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? { [key]: value } : {}

const toOptionalAdjustment = (raw: unknown): { adjust?: ValueAdjustment } => {
  if (raw === undefined || raw === null) return {}
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('数值增减必须是 JSON 对象')
  const { step, min, max } = raw as Record<string, unknown>
  return {
    adjust: {
      step: typeof step === 'number' && Number.isFinite(step) ? step : 0,
      ...toOptionalNumber('min', min),
      ...toOptionalNumber('max', max),
    },
  }
}

const toOptionalValue = (value: unknown): { value?: CommandValue } => {
  if (value === undefined || value === null || value === '') return {}
  if (!['boolean', 'number', 'string'].includes(typeof value)) {
    throw new Error('写入的值必须是开关、数值或文本')
  }
  return { value: value as CommandValue }
}

/** 附加参数会和 tagId、value 放在一起发送，不能重名。 */
export const parseExtraPayload = (raw: unknown): Record<string, unknown> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('附加参数必须是 JSON 对象')
  }
  if ('tagId' in raw || 'value' in raw) throw new Error('附加参数不能包含 tagId 和 value')
  return raw as Record<string, unknown>
}

const toOptionalExtraPayload = (raw: unknown) => {
  const extraPayload = parseExtraPayload(raw ?? {})
  return Object.keys(extraPayload).length ? { extraPayload } : {}
}

const toOptionalParams = (raw: unknown) => {
  const params = parseScreenParams(raw)
  return Object.keys(params).length ? { params } : {}
}

const runWithTarget = async (
  text: string,
  rawParams: ScreenParams = {},
  context: ActionContext,
  { emptyMessage, check, execute }: {
    emptyMessage: string
    check: (target: string) => string | Promise<string>
    execute: (target: string, params: ScreenParams) => void
  },
): Promise<ActionResult> => {
  const target = context.resolve(text)
  if (target === null) return { ok: false, message: '模板变量未配置' }
  if (target === '') return { ok: false, message: emptyMessage }

  const params: ScreenParams = {}
  for (const [name, value] of Object.entries(rawParams)) {
    const resolved = context.resolve(value)
    if (!resolved) {
      const reason = resolved === null ? '模板变量未配置' : '没有填写'
      return { ok: false, message: `画面参数 ${name.slice(1)} ${reason}` }
    }
    params[name] = resolved
  }
  // 跳转需要读取目标画面，放在最后，参数有问题时不必等待。
  const problem = await check(target)
  if (problem) return { ok: false, message: problem }
  execute(target, params)
  return { ok: true }
}

/** 每种动作的全部信息。新增动作在这里和 NodeAction 中各加一项，编辑表单在 ActionStep.vue。 */
const ACTIONS: { [Type in ActionType]: ActionDefinition<Type> } = {
  'open-modal': {
    label: '打开弹窗',
    parse: (raw) => ({
      targetNodeId: toText(raw.targetNodeId),
      ...toOptionalParams(raw.params),
    }),
    run: ({ targetNodeId, params }, context) =>
      runWithTarget(targetNodeId, params, context, {
        emptyMessage: '未选择目标弹窗',
        check: (nodeId) => (context.isModal(nodeId) ? '' : '目标弹窗不存在'),
        execute: context.openModal,
      }),
  },
  'navigate-screen': {
    label: '跳转画面',
    parse: (raw) => ({
      targetScreenId: toText(raw.targetScreenId),
      ...toOptionalParams(raw.params),
    }),
    run: ({ targetScreenId, params }, context) =>
      runWithTarget(targetScreenId, params, context, {
        emptyMessage: '未填写目标画面',
        check: context.checkNavigation,
        execute: context.navigate,
      }),
  },
  'send-command': {
    label: '发送命令',
    parse: (raw) => {
      const adjustment = toOptionalAdjustment(raw.adjust)
      if (raw.toggle === true && adjustment.adjust) throw new Error('切换和数值增减不能同时使用')
      return {
        tagId: toText(raw.tagId),
        ...(raw.toggle === true
          ? { toggle: true }
          : adjustment.adjust
            ? adjustment
            : toOptionalValue(raw.value)),
        ...(raw.waitReadback === false ? { waitReadback: false } : {}),
        ...toOptionalExtraPayload(raw.extraPayload),
      }
    },
    run: (action, context) => context.sendCommand(action),
  },
}

export const ACTION_OPTIONS = (Object.keys(ACTIONS) as ActionType[]).map((value) => ({
  label: ACTIONS[value].label,
  value,
}))

const isActionType = (type: unknown): type is ActionType =>
  typeof type === 'string' && Object.hasOwn(ACTIONS, type)

/** 校验并整理外部数据中的动作，不保留其他类型的字段。 */
export const parseAction = (raw: Record<string, unknown>, fallbackId: string): NodeAction => {
  const { type } = raw
  if (!isActionType(type)) throw new Error(`不支持动作类型 ${String(type)}`)
  return {
    id: toText(raw.id) || fallbackId,
    type,
    enabled: raw.enabled !== false,
    ...ACTIONS[type].parse(raw),
  } as NodeAction
}

export const runAction = (action: NodeAction, context: ActionContext) => {
  const { run } = ACTIONS[action.type] as ActionDefinition<ActionType>
  return run(action as never, context)
}
