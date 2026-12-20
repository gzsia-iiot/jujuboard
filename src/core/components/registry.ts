import { basicComponents } from './basicComponents.ts'
import { dataComponents } from './dataComponents.ts'
import { equipmentComponents } from './equipmentComponents.ts'
import { VISIBLE_PROPERTY } from '../bindings/BindingCompiler.ts'
import type { BoardNode } from '../types.ts'
import { TEMPLATE_COMPONENT } from '../templates/templateComponent.ts'
import { createBindableProp } from './types.ts'
import type { BindableProp, ComponentDefinition } from './types.ts'

export const builtInComponents: readonly ComponentDefinition[] = [
  ...basicComponents,
  ...dataComponents,
  ...equipmentComponents,
  // 引用的设备，从模板库拖入，不在素材面板中。
  { component: TEMPLATE_COMPONENT },
]

const definitions = new Map(
  builtInComponents.map((definition) => [definition.component, definition]),
)

export const getComponentDefinition = (component: string) => definitions.get(component)

/** 注册或覆盖组件，返回的函数恢复注册前的状态。 */
export const registerComponent = (definition: ComponentDefinition) => {
  const { component } = definition
  const previous = definitions.get(component)
  definitions.set(component, definition)

  return () => {
    if (previous) definitions.set(component, previous)
    else definitions.delete(component)
  }
}

export const isDomComponent = (component: string) =>
  Boolean(getComponentDefinition(component)?.domWidget)

/** 可被“打开弹窗”动作选为目标的组件。 */
export const isModalComponent = (component: string) =>
  getComponentDefinition(component)?.actionTarget === 'modal'

const visibleProp: BindableProp = {
  ...createBindableProp(VISIBLE_PROPERTY, '可见性', 'boolean'),
  fallbackValue: true,
}

/** 图元可以绑定的属性。除弹窗外都能绑定可见性，弹窗由动作打开。 */
export const getBindableProps = ({ component }: Pick<BoardNode, 'component'>): BindableProp[] => {
  const definition = getComponentDefinition(component)
  // 设备的数据在模板中配置，画面中只填写参数。
  if (!definition || component === TEMPLATE_COMPONENT) return []
  const { bindableProps = [] } = definition
  return isModalComponent(component) ? bindableProps : [...bindableProps, visibleProp]
}

export const isCacheableComponent = (component: string) =>
  !isDomComponent(component) && getComponentDefinition(component)?.cacheable !== false

/** 图元及其子图元中没有定义的组件名，不重复。 */
export const getUnknownComponents = (nodes: BoardNode[]): string[] => {
  const names = new Set<string>()
  const visit = ({ component, children = [] }: BoardNode) => {
    if (!getComponentDefinition(component)) names.add(component)
    children.forEach(visit)
  }
  nodes.forEach(visit)
  return [...names]
}
