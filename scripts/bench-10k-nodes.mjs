// 一次性基准：量化 1 万节点场景下"快照批次 -> 渲染配置"链路的 JS 侧成本。
// 用项目真实实现：tagRuntime + resolveNodeBindings + 预览页的 computed 拆分逻辑。
import { createTagRuntime } from '../src/runtime/tagRuntime.js'
import { resolveNodeBindings, normalizeDataBindings } from '../src/utils/propertyBindings.js'

const NODE_COUNT = 10000
const BOUND_COUNT = 4000 // 40% 节点有绑定
const BATCH_SIZE = 50 // 每批变化的 tag 数

const buildNodes = () => {
  const nodes = []
  for (let i = 0; i < NODE_COUNT; i += 1) {
    const node = {
      id: `node-${i}`,
      type: 'arc-tags',
      x: (i % 100) * 20,
      y: Math.floor(i / 100) * 20,
      width: 150,
      height: 40,
      text: '{value}',
      fontSize: 22,
      properties: { visible: true },
    }
    if (i < BOUND_COUNT) {
      node.dataBinding = { tagId: `tag-${i}`, fallbackValue: '--' }
    }
    nodes.push(node)
  }
  return nodes
}

const nodes = buildNodes()
const hasActiveBindings = (node) =>
  normalizeDataBindings(node?.dataBinding).some((rule) => rule.enabled && rule.tagId)

const staticNodes = nodes.filter((n) => !hasActiveBindings(n))
const boundNodes = nodes.filter((n) => hasActiveBindings(n))
console.log(`nodes=${nodes.length} bound=${boundNodes.length} static=${staticNodes.length}`)

const runtime = createTagRuntime()
runtime.setSnapshots(
  boundNodes.map((n, i) => ({ tagId: `tag-${i}`, value: i, quality: 'good', timestamp: new Date().toISOString() })),
)

const time = (label, fn, rounds = 20) => {
  fn() // warmup
  const start = performance.now()
  for (let i = 0; i < rounds; i += 1) fn()
  const ms = (performance.now() - start) / rounds
  console.log(`${label}: ${ms.toFixed(2)} ms/次`)
  return ms
}

// 1. tagRuntime 合并一批快照
time(`setSnapshots(${BATCH_SIZE} 条/批)`, () => {
  runtime.setSnapshots(
    Array.from({ length: BATCH_SIZE }, (_, i) => ({
      tagId: `tag-${i}`,
      value: Math.random(),
      quality: 'good',
      timestamp: new Date().toISOString(),
    })),
  )
})

// 2. syncRuntimeState 里的整体浅拷贝（当前实现每批都做）
time(`getAllSnapshots() 浅拷贝(${BOUND_COUNT} 个 tag)`, () => {
  runtime.getAllSnapshots()
})

// 3. 当前实现：一批快照到达后 bound 节点全部重算 + 合并 Map 重建
const snapshots = runtime.getAllSnapshots()
time(`bound 节点全量 resolveNodeBindings(${boundNodes.length} 个)`, () => {
  boundNodes.forEach((node) => resolveNodeBindings(node, snapshots))
})
time(`合并 Map 重建(new Map, ${NODE_COUNT} 项)`, () => {
  new Map([...staticNodes.map((n) => [n.id, n]), ...boundNodes.map((n) => [n.id, n])])
})

// 4. 对照：per-key 粒度下只重算受影响的节点
const changedTagIds = new Set(Array.from({ length: BATCH_SIZE }, (_, i) => `tag-${i}`))
const affected = boundNodes.filter((n) => changedTagIds.has(n.dataBinding.tagId))
time(`per-key 粒度仅重算受影响节点(${affected.length} 个)`, () => {
  affected.forEach((node) => resolveNodeBindings(node, snapshots))
})
