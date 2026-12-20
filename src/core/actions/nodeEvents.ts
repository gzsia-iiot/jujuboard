import type { BoardNode, EventTrigger, NodeEvent } from '../types.ts'
import { parseAction } from './actions.ts'

export const TRIGGER_LABELS: Record<EventTrigger, string> = {
  click: '点击',
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** 校验并整理外部数据中的事件，出错时抛出带位置的原因。没有 steps 的不是有效事件，直接忽略。 */
export const normalizeNodeEvents = (rawEvents: unknown, path: string): NodeEvent[] => {
  if (!Array.isArray(rawEvents)) return []
  return rawEvents.flatMap((raw, index) => {
    if (!isObject(raw) || !Array.isArray(raw.steps)) return []
    // 已移除的触发方式只丢掉事件本身，不影响画面打开。
    if (raw.trigger === 'screen-enter' || raw.trigger === 'dblclick') return []
    const eventPath = `${path}.events[${index}]`
    const trigger = raw.trigger
    if (typeof trigger !== 'string' || !Object.hasOwn(TRIGGER_LABELS, trigger)) {
      throw new Error(`${eventPath} 不支持触发方式 ${String(trigger)}`)
    }
    const steps = raw.steps.map((step: unknown, stepIndex) => {
      try {
        if (!isObject(step)) throw new Error('不是有效的动作')
        return parseAction(step, `step-${stepIndex + 1}`)
      } catch (error) {
        throw new Error(`${eventPath}.steps[${stepIndex}] ${(error as Error).message}`)
      }
    })
    return [{
      id: typeof raw.id === 'string' && raw.id ? raw.id : `event-${index + 1}`,
      trigger: trigger as EventTrigger,
      enabled: raw.enabled !== false,
      steps,
    }]
  })
}

/** 指定触发方式下要执行的步骤，每个事件一组，不含已停用的事件和步骤。 */
export const getTriggerSteps = ({ events = [] }: BoardNode, trigger: EventTrigger) =>
  events
    .filter((event) => event.enabled && event.trigger === trigger)
    .map((event) => event.steps.filter((step) => step.enabled))
    .filter((steps) => steps.length > 0)
