import { parseAction } from '../core/actions/actions.ts'
import { toParamName } from '../core/actions/screenParams.ts'
import { TEMPLATE_COMPONENT } from '../core/templates/templateComponent.ts'
import type { ScreenParams } from '../core/actions/screenParams.ts'
import { isDomComponent } from '../core/components/registry.ts'
import type { ActionType, NodeAction, NodeEvent } from '../core/types.ts'
import { createUuid } from './createUuid.ts'

const createItemId = (prefix: string) => `${prefix}-${createUuid().slice(0, 8)}`

/** 数值输入和 iframe 等 DOM 组件的点击由组件自己使用，不能配置事件。 */
export const supportsEvents = (component: string) =>
  !isDomComponent(component) && component !== TEMPLATE_COMPONENT

export const createNodeAction = (type: ActionType = 'open-modal'): NodeAction =>
  parseAction({ type }, createItemId('step'))

export const createNodeEvent = (): NodeEvent => ({
  id: createItemId('event'),
  trigger: 'click',
  enabled: true,
  steps: [createNodeAction()],
})

/** 把一项移动到相邻位置，超出范围时不变。 */
export const moveItem = <T>(items: T[], index: number, offset: number): T[] => {
  const target = index + offset
  if (target < 0 || target >= items.length) return items
  const next = [...items]
  next.splice(target, 0, ...next.splice(index, 1))
  return next
}

/** 用不重复的默认名称添加一个空参数。 */
export const addParam = (params: ScreenParams): ScreenParams => {
  let name = '$dev'
  for (let index = 2; name in params; index += 1) name = `$dev${index}`
  return { ...params, [name]: '' }
}

/** 改名并保持顺序，名称无效或重复时返回 null。 */
export const renameParam = (
  params: ScreenParams,
  from: string,
  text: string,
): ScreenParams | null => {
  const to = toParamName(text)
  if (!to || (to !== from && to in params)) return null
  return Object.fromEntries(
    Object.entries(params).map(([name, value]) => [name === from ? to : name, value]),
  )
}
