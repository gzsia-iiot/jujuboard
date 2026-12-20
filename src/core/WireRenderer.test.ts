import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { createNodeFromElement, getBuiltInElements } from './components/palette.ts'
import { getComponentDefinition } from './components/registry.ts'
import { createKonvaNode, updateKonvaNode } from './Node.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode, TagSnapshot } from './types.ts'

const LIVE = '#f97316'
const DEAD = '#94a3b8'

const createWire = (patch: Partial<BoardNode> = {}): BoardNode => ({
  ...createNodeFromElement(getBuiltInElements().find(({ id }) => id === 'connector-wire')!, 'w'),
  ...patch,
})

class TestRuntime extends RuntimeEngine {
  getLine() {
    return (this.konvaNodeMap.get('w') as Konva.Group).findOne<Konva.Line>('.line')!
  }
}

test('a wire shows live, dead and unknown as different looks', (t) => {
  const environment = installKonvaTestEnvironment()
  const runtime = new TestRuntime(environment.createContainer())
  t.after(() => {
    runtime.destroy()
    environment.settleAnimationFrames()
    environment.restore()
  })
  const { fallbackValue } = getComponentDefinition('arc-wire')!.bindableProps!.find(
    ({ key }) => key === 'energized',
  )!
  runtime.loadDocument(createBoardDocument({
    nodes: [createWire({
      dataBinding: [
        { id: 'b', property: 'energized', tagId: 't', enabled: true, valueType: 'boolean', fallbackValue },
      ],
    })],
  }))
  const look = (value: unknown, quality = 'good') => {
    runtime.pushSnapshots([{
      tagId: 't',
      value,
      quality,
      timestamp: new Date().toISOString(),
      connectionState: 'connected',
    } as TagSnapshot])
    environment.flushAnimationFrames()
    const line = runtime.getLine()
    return { color: line.stroke(), isDashed: (line.dash()?.length ?? 0) > 0 }
  }
  assert.deepEqual(look(true), { color: LIVE, isDashed: false })
  assert.deepEqual(look('off'), { color: DEAD, isDashed: false })
  assert.deepEqual(look(1), { color: LIVE, isDashed: false })
  for (const quality of ['bad', 'uncertain']) {
    const unknown = look(1, quality)
    assert.equal(unknown.isDashed, true, quality)
    assert.ok(![LIVE, DEAD].includes(unknown.color as string), quality)
  }
  assert.deepEqual(look(0), { color: DEAD, isDashed: false })
})

test('junction dots follow the ends and do not enlarge the wire', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const wire = createWire({ x: 0, y: 0 })
  const group = createKonvaNode(wire) as Konva.Group
  const bounds = group.getClientRect()
  updateKonvaNode(group, { startDot: true, endDot: true, energized: true }, wire)
  const dots = ['.start-dot', '.end-dot'].map((name) => {
    const dot = group.findOne<Konva.Circle>(name)!
    return [dot.x(), dot.y(), dot.visible(), dot.fill()]
  })
  assert.deepEqual(dots, [[0, 0, true, LIVE], [220, 0, true, LIVE]])
  assert.deepEqual(group.getClientRect(), bounds)
})
