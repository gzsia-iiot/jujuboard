import test from 'node:test'
import assert from 'node:assert/strict'

import type { LayerItem } from '../../../core/types.ts'
import {
  buildLayerTree,
  filterLayerTree,
  findLayerAncestors,
  flattenLayerTree,
  getDraggedLayerKeys,
  resolveLayerDrop,
} from './layerTree.ts'

const layer = (id: string, patch: Partial<LayerItem> = {}): LayerItem => ({
  id,
  name: id,
  component: 'konva-rect',
  visible: true,
  locked: false,
  parentId: null,
  ...patch,
})

const outline = (layers: LayerItem[], collapsed: string[] = [], query = '') =>
  flattenLayerTree(filterLayerTree(buildLayerTree(layers), query), new Set(collapsed)).map(
    ({ node, depth }) => '-'.repeat(depth) + node.key,
  )

test('the topmost layer is listed first and children are nested', () => {
  const layers = [layer('a'), layer('b'), layer('b1', { parentId: 'b' }), layer('b2', { parentId: 'b' }), layer('c')]
  assert.deepEqual(outline(layers), ['c', 'b', '-b2', '-b1', 'a'])
  assert.deepEqual(outline(layers, ['b']), ['c', 'b', 'a'])
})

test('grouped layers are collected at the position of the topmost member', () => {
  const layers = [layer('a', { groupId: 'g' }), layer('b'), layer('c', { groupId: 'g' }), layer('d')]
  assert.deepEqual(outline(layers), ['d', 'group:g', '-c', '-a', 'b'])
  assert.deepEqual(buildLayerTree(layers)[1]!.ids, ['c', 'a'])
  assert.deepEqual(outline([layer('a', { groupId: 'g' }), layer('b')]), ['b', 'a'])
})

test('a group is hidden or locked only when all of its members are', () => {
  const group = (...patches: Array<Partial<LayerItem>>) =>
    buildLayerTree(patches.map((patch, index) => layer(`n${index}`, { groupId: 'g', ...patch })))[0]!
  const mixed = group({ visible: false, locked: true }, {})
  assert.deepEqual([mixed.visible, mixed.locked], [true, false])
  const all = group({ visible: false, locked: true }, { visible: false, locked: true })
  assert.deepEqual([all.visible, all.locked], [false, true])
})

test('searching keeps the parents of matching layers', () => {
  const layers = [
    layer('a', { name: '水泵' }),
    layer('b', { name: '面板' }),
    layer('b1', { name: 'Pump 2', parentId: 'b' }),
    layer('c', { name: '阀门' }),
  ]
  assert.deepEqual(outline(layers, [], 'pump'), ['b', '-b1'])
  assert.deepEqual(outline(layers, [], ' 水泵 '), ['a'])
  assert.deepEqual(outline(layers, [], '没有'), [])
  assert.deepEqual(outline(layers, [], '  ').length, 4)
})

test('ancestors can be expanded to reveal a layer', () => {
  const tree = buildLayerTree([
    layer('a', { groupId: 'g' }),
    layer('b', { groupId: 'g' }),
    layer('b1', { parentId: 'b' }),
  ])
  assert.deepEqual(findLayerAncestors(tree, 'b1'), ['group:g', 'b'])
  assert.deepEqual(findLayerAncestors(tree, 'missing'), [])
})

const dropAt = (
  layers: LayerItem[],
  dragged: string[],
  hoverKey: string | null,
  isLowerHalf = false,
) => {
  const result = resolveLayerDrop(buildLayerTree(layers), dragged, hoverKey, isLowerHalf)
  return result && [result.ids.join(), result.placement, result.anchorIds.join(), result.nextKey]
}

test('a layer is dropped above the next row, or at the bottom', () => {
  // 列表从上到下为 c、b、a。
  const layers = [layer('a'), layer('b'), layer('c')]
  assert.deepEqual(dropAt(layers, ['a'], 'c'), ['a', 'above', 'c', 'c'])
  assert.deepEqual(dropAt(layers, ['a'], 'c', true), ['a', 'above', 'b', 'b'])
  assert.deepEqual(dropAt(layers, ['c'], 'a', true), ['c', 'below', 'b,a', null])
  assert.deepEqual(dropAt(layers, ['c'], null), ['c', 'below', 'b,a', null])
  assert.deepEqual(dropAt(layers, ['c', 'a'], 'b', true), ['c,a', 'below', 'b', null])
  assert.equal(dropAt(layers, ['a', 'b', 'c'], 'b'), null)
  assert.equal(dropAt(layers, [], 'b'), null)
})

test('dropping never moves a layer into or out of a group or parent', () => {
  const layers = [
    layer('a'),
    layer('g1', { groupId: 'g' }),
    layer('g2', { groupId: 'g' }),
    layer('p'),
    layer('p1', { parentId: 'p' }),
  ]
  // 指向编组成员时放到整个编组的后面。
  assert.deepEqual(dropAt(layers, ['p'], 'g2'), ['p', 'above', 'a', 'a'])
  assert.deepEqual(dropAt(layers, ['a'], 'group:g'), ['a', 'above', 'g2,g1', 'group:g'])
  assert.deepEqual(dropAt(layers, ['group:g'], 'p'), ['g2,g1', 'above', 'p', 'p'])
  assert.deepEqual(dropAt(layers, ['g2'], 'g1', true), ['g2', 'below', 'g1', null])
  assert.equal(dropAt(layers, ['g1'], 'a'), null)
  assert.equal(dropAt(layers, ['p1'], 'a'), null)
})

test('selected siblings are dragged together', () => {
  const tree = buildLayerTree([layer('a'), layer('b'), layer('c'), layer('c1', { parentId: 'c' })])
  assert.deepEqual(getDraggedLayerKeys(tree, 'a', new Set(['a', 'c', 'c1'])), ['c', 'a'])
  assert.deepEqual(getDraggedLayerKeys(tree, 'b', new Set(['a', 'c'])), ['b'])
  // 整层都选中时只拖动当前这一项。
  assert.deepEqual(getDraggedLayerKeys(tree, 'b', new Set(['a', 'b', 'c', 'c1'])), ['b'])
})
