import { compileBinding } from '../core/bindings/BindingCompiler.ts'
import { getBindableProps } from '../core/components/registry.ts'
import { flattenBoardNodes } from '../core/nodeTree.ts'
import type { BoardNode, DataBindingRule } from '../core/types.ts'
import type { VariableDefinition } from '../variables/variableCatalog.ts'
import { getBindingTypeHint } from './bindingEditing.ts'
import { getCommandProblem } from './commandEditing.ts'
import { supportsEvents } from './eventEditing.ts'
import { normalizeDataBindings } from './propertyBindings.js'

export interface ScreenProblem {
  nodeId: string
  nodeName: string
  /** 所在的位置，例如“数据 · 填充颜色”。 */
  place: string
  message: string
}

export interface VariableLookup {
  findVariable: (tagId: string) => VariableDefinition | undefined
  /** 没有读取到变量列表时返回空数组。 */
  getUnlistedTagIds: (tagIds: string[]) => string[]
}

const getUnlistedMessages = (tagIds: string[], { getUnlistedTagIds }: VariableLookup) => {
  const unlisted = getUnlistedTagIds(tagIds)
  return unlisted.length ? [`变量列表中没有：${unlisted.join('、')}`] : []
}

const checkBinding = (rule: DataBindingRule, variables: VariableLookup) => {
  const { deps, error } = compileBinding(rule.id, rule)
  if (rule.mode === 'expression') {
    return [...(error ? [`公式有错误：${error}`] : []), ...getUnlistedMessages(deps, variables)]
  }
  if (!rule.tagId) return ['没有选择变量']
  const hint = getBindingTypeHint(rule, variables.findVariable(rule.tagId))
  return [...getUnlistedMessages(deps, variables), ...(hint ? [hint] : [])]
}

/** 停用的绑定、事件和动作不会执行，不检查。 */
const checkNode = (node: BoardNode, variables: VariableLookup) => {
  const problems: Array<{ place: string; message: string }> = []
  const add = (place: string, messages: string[]) =>
    problems.push(...messages.map((message) => ({ place, message })))

  const labels = new Map(getBindableProps(node).map(({ key, label }) => [key, label]))
  for (const rule of normalizeDataBindings(node.dataBinding) as DataBindingRule[]) {
    const label = labels.get(rule.property)
    if (rule.enabled && label) add(`数据 · ${label}`, checkBinding(rule, variables))
  }

  const events = supportsEvents(node.component) ? (node.events ?? []) : []
  events.forEach((event, eventIndex) => {
    if (!event.enabled) return
    const eventName = events.length > 1 ? `事件 ${eventIndex + 1}` : '事件'
    event.steps.forEach((step, index) => {
      if (!step.enabled || step.type !== 'send-command') return
      const problem = getCommandProblem(step, variables.findVariable(step.tagId))
      add(`${eventName} · 动作 ${index + 1}`, [
        ...getUnlistedMessages([step.tagId], variables),
        ...(problem ? [problem] : []),
      ])
    })
  })
  return problems
}

/** 找出画面中绑定和发送命令的问题，只检查，不修改画面。 */
export const checkScreen = (nodes: BoardNode[], variables: VariableLookup): ScreenProblem[] =>
  nodes.flatMap(flattenBoardNodes).flatMap((node) =>
    checkNode(node, variables).map((problem) => ({
      nodeId: node.id,
      nodeName: node.name || node.id,
      ...problem,
    })),
  )
