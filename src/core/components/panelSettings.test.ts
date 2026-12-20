import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import Konva from 'konva'

import { createKonvaNode, destroyKonvaNode, mountKonvaNode, updateKonvaNode } from '../Node.ts'
import type { CanvasNode } from '../Node.ts'
import { installKonvaTestEnvironment } from '../testing/konvaTestEnvironment.ts'
import type { BoardNode, TagSnapshot } from '../types.ts'
import { createNodeFromElement } from './palette.ts'
import { builtInComponents } from './registry.ts'
import type { ComponentDefinition, PropertyItem } from './types.ts'

const NOW = 1_000_000

/** 不直接体现在图形属性上的设置，由各自的测试覆盖。 */
const TESTED_ELSEWHERE: Record<string, string[]> = {
  // 图片异步加载，见 ContentBindings.test.ts。
  'arc-custom-image': ['imageUrl'],
  // autoRoute 同下；其余只影响动画，见 renderers/pipeline.ts 的 syncAnimation。
  'arc-pipeline': ['autoRoute', 'flowEnabled', 'flowSpeed', 'flowReverse'],
  // autoRoute 由编辑器处理，见 ConnectorRoute.test.ts；stroke 只在带电时使用，见 WireRenderer.test.ts。
  'arc-wire': ['autoRoute', 'stroke'],
  // 只影响动画或只在停止时使用，见 EquipmentRenderer.test.ts。
  // 计算绑定时使用，见 VariableDisplay.test.ts。
  'arc-tags': ['decimals'],
  'arc-fan': ['speed', 'reverse', 'inactiveFill'],
  'arc-pump': ['speed', 'reverse', 'inactiveFill'],
  'arc-mixer': ['speed', 'inactiveFill'],
  'arc-valve': ['activeFill'],
}

const snapshot = (patch: Partial<TagSnapshot>) =>
  ({
    tagId: 't',
    value: true,
    quality: 'good',
    timestamp: new Date(NOW).toISOString(),
    connectionState: 'connected',
    ...patch,
  }) as TagSnapshot

/** 有些设置只在特定的数据状态下起作用，例如离线颜色。 */
const SCENARIOS = [
  null,
  snapshot({}),
  snapshot({ value: false }),
  snapshot({ value: 12 }),
  snapshot({ quality: 'bad' }),
  snapshot({ connectionState: 'disconnected' }),
]

const getItems = (definition: ComponentDefinition, node: BoardNode): PropertyItem[] => {
  const { properties = [] } = definition
  const groups = typeof properties === 'function' ? properties(node) : properties
  return groups.flatMap(({ items }) => items)
}

const getChangedValue = (item: PropertyItem, current: unknown) => {
  switch (item.type) {
    case 'number':
    case 'slider':
      return Number(current ?? 10) + 7
    case 'color':
      return '#12ab56'
    case 'switch':
      return !(current ?? item.defaultValue)
    case 'select':
      return item.options!.filter(({ value }) => value !== current).pop()!.value
    default:
      return 'changed'
  }
}

/** 只保留 Konva 认识的属性，图元上的其他字段不影响显示。 */
const describe = (node: CanvasNode): unknown => ({
  attrs: Object.fromEntries(
    Object.entries(node.attrs).filter(
      ([key, value]) =>
        typeof value !== 'function' && typeof (node as any)[key] === 'function',
    ),
  ),
  children: (node instanceof Konva.Container ? node.getChildren() : []).map(describe),
})

const withSnapshot = (node: BoardNode, value: TagSnapshot | null): BoardNode =>
  value
    ? { ...node, bindingValues: { value: value.value }, bindingSnapshots: { value } }
    : node

test('every canvas setting in the property panel changes what is drawn', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: NOW })
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)

  for (const definition of builtInComponents) {
    const { component, renderer, elements } = definition
    if (!renderer) continue
    const base = createNodeFromElement(
      { id: '', name: '', category: '', props: {}, ...elements?.[0], component },
      'node',
    )
    const draw = (node: BoardNode, patch: Partial<BoardNode> = {}) => {
      const konvaNode = createKonvaNode(node)
      mountKonvaNode(konvaNode, node)
      updateKonvaNode(konvaNode, patch, node)
      const result = JSON.stringify(describe(konvaNode))
      destroyKonvaNode(konvaNode)
      return result
    }

    for (const item of getItems(definition, base)) {
      if (TESTED_ELSEWHERE[component]?.includes(item.key)) continue
      const patch = { [item.key]: getChangedValue(item, base[item.key]) }
      const isEffective = SCENARIOS.some((scenario) => {
        const node = withSnapshot(base, scenario)
        return draw(node, patch) !== draw(node)
      })
      assert.ok(isEffective, `${component} 的“${item.label}”没有效果`)
    }
  }
})

test('every setting of a DOM component is read by its widget', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const host = read('../../components/dom/CanvasDomHost.vue')
  const sources = {
    iframe: host + read('../../components/dom/IframeWidget.vue'),
    'numeric-input':
      host + read('../../components/dom/NumericInputWidget.vue') + read('../runtime/nodeCommands.ts'),
  }
  // 由 RuntimeEngine 下发命令时读取。
  const readByRuntime = ['waitReadback']

  for (const definition of builtInComponents) {
    if (!definition.domWidget) continue
    const source = sources[definition.domWidget]
    for (const sourceKind of ['screen', 'url']) {
      for (const { key, label } of getItems(definition, { sourceKind } as unknown as BoardNode)) {
        if (readByRuntime.includes(key)) continue
        assert.match(source, new RegExp(`(schema|view)\\.${key}\\b`), `${definition.component}：${label}`)
      }
    }
  }
})
