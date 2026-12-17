import { createBoardDocument } from '../src/utils/boardDocuments.ts'
import { RuntimeEngine } from '../src/core/RuntimeEngine.ts'
import { installKonvaTestEnvironment } from '../src/core/testing/konvaTestEnvironment.ts'

const NODE_COUNT = 10000
const BOUND_COUNT = 4000
const BATCH_SIZE = 50
const ROUNDS = 12

const createSnapshot = (tagId, value) => {
  const timestamp = new Date().toISOString()
  return {
    tagId,
    value,
    quality: 'good',
    timestamp,
    sourceTimestamp: timestamp,
    connectionState: 'connected',
    error: '',
    sequence: null,
  }
}

const createNodes = (mode) => {
  return Array.from({ length: NODE_COUNT }, (_, index) => {
    const bound = index < BOUND_COUNT
    const tagId = `tag-${index % BATCH_SIZE}`
    return {
      id: `node-${index}`,
      name: `文本 ${index}`,
      component: 'arc-text',
      x: (index % 100) * 20,
      y: Math.floor(index / 100) * 20,
      width: 150,
      height: 40,
      text: '文本',
      properties: { visible: true },
      ...(bound
        ? {
            dataBinding: [
              mode === 'direct'
                ? {
                    id: `binding-${index}`,
                    property: 'width',
                    tagId,
                    fallbackValue: 150,
                    enabled: true,
                    valueType: 'number',
                  }
                : {
                    id: `binding-${index}`,
                    property: 'fill',
                    tagId,
                    mode: 'range',
                    fallbackValue: '#64748b',
                    enabled: true,
                    valueType: 'color',
                    ranges: [
                      { max: 60, value: '#22c55e' },
                      { min: 60, value: '#ef4444' },
                    ],
                  },
            ],
          }
        : {}),
    }
  })
}

const measure = (label, rounds, run) => {
  run()
  const start = performance.now()
  for (let index = 0; index < rounds; index += 1) run()
  const elapsed = (performance.now() - start) / rounds
  console.log(`${label}: ${elapsed.toFixed(2)} ms/次`)
  return elapsed
}

const runSuite = (mode, environment) => {
  const runtime = new RuntimeEngine(environment.createContainer())
  const nodes = createNodes(mode)
  const tagIds = Array.from({ length: BATCH_SIZE }, (_, index) => `tag-${index}`)

  const loadStart = performance.now()
  runtime.loadDocument(createBoardDocument({ nodes }))
  environment.settleAnimationFrames()
  console.log(`${mode} 加载及初始求值: ${(performance.now() - loadStart).toFixed(2)} ms`)

  let value = 10
  measure(`${mode} 50 个 tag 有效输出更新`, ROUNDS, () => {
    value += 1
    runtime.pushSnapshots(tagIds.map((tagId) => createSnapshot(tagId, value)))
    environment.flushAnimationFrames()
  })

  measure(`${mode} 50 个 tag 相同输出跳过渲染`, ROUNDS, () => {
    runtime.pushSnapshots(tagIds.map((tagId) => createSnapshot(tagId, value)))
    environment.flushAnimationFrames()
  })

  runtime.destroy()
  environment.settleAnimationFrames()
}

const environment = installKonvaTestEnvironment()
console.log(`nodes=${NODE_COUNT} bound=${BOUND_COUNT} batch=${BATCH_SIZE} rounds=${ROUNDS}`)
console.log('说明：测量真实 RuntimeEngine 的编译、求值、去重与 Konva 更新，不包含真实 GPU 光栅化成本。')

try {
  runSuite('direct', environment)
  runSuite('range', environment)
  console.log(`heapUsed: ${(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2)} MB`)
} finally {
  environment.restore()
}
