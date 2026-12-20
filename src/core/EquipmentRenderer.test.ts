import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { getBindableProps } from './components/registry.ts'
import { EditorEngine } from './EditorEngine.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode, TagSnapshot } from './types.ts'

class TestRuntime extends RuntimeEngine {
  getNode(id: string): any {
    return this.konvaNodeMap.get(id)
  }
}

const fan = (id: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'arc-fan',
  x: 0,
  y: 0,
  width: 200,
  height: 100,
  running: true,
  speed: 60,
  activeFill: '#00ff00',
  inactiveFill: '#cccccc',
  fill: '#0000ff',
  properties: { visible: true },
  ...patch,
})
// 与在属性面板中新建的绑定相同。
const running = getBindableProps({ component: 'arc-fan' }).find(({ key }) => key === 'running')!
const bound = (id: string, patch: Partial<BoardNode> = {}) =>
  fan(id, {
    dataBinding: [
      {
        id: 'b',
        property: 'running',
        tagId: 't',
        enabled: true,
        valueType: 'boolean',
        fallbackValue: running.fallbackValue,
      },
    ],
    ...patch,
  })

const setup = (t: test.TestContext, nodes: BoardNode[]) => {
  // 每个动画各自读取时间，用实际时间时，电脑繁忙会让几台设备转过的角度不同。
  let time = 0
  t.mock.method(performance, 'now', () => time)
  const environment = installKonvaTestEnvironment()
  const runtime = new TestRuntime(environment.createContainer())
  t.after(() => {
    runtime.destroy()
    // Konva 的帧队列是全局的，留下未执行的帧会影响后面的测试。
    environment.settleAnimationFrames()
    environment.restore()
  })
  runtime.loadDocument(createBoardDocument({ nodes }))
  environment.settleAnimationFrames()
  const part = (id: string, name: string) => runtime.getNode(id).findOne(name)
  const flush = async () => {
    for (let count = 0; count < 3; count += 1) {
      time += 5
      environment.flushAnimationFrames()
    }
  }
  /** 播放几帧，返回叶轮转过的角度，顺时针为正。 */
  const spinAll = async (ids: string[]) => {
    const angles = () => ids.map((id): number => part(id, '.rotor').rotation())
    const before = angles()
    await flush()
    return angles().map((angle, index) => angle - before[index]!)
  }
  const spin = async (id: string) => (await spinAll([id]))[0]!
  const push = (value: unknown, patch: Partial<TagSnapshot> = {}) => {
    runtime.pushSnapshots([
      {
        tagId: 't',
        value,
        quality: 'good',
        timestamp: new Date().toISOString(),
        connectionState: 'connected',
        error: '',
        ...patch,
      } as TagSnapshot,
    ])
    environment.settleAnimationFrames()
  }
  return { runtime, part, spin, spinAll, push, flush }
}

test('only the rotor turns, following the running state', async (t) => {
  const { runtime, part, spin, push } = setup(t, [bound('f')])
  // 还没有收到数据时不能显示成正在运行。
  assert.equal(await spin('f'), 0)
  push(true)
  assert.ok((await spin('f')) > 0)
  assert.equal(part('f', '.moving-part').fill(), '#00ff00')
  assert.equal(part('f', '.housing').rotation(), 0)
  assert.equal(part('f', '.content').rotation(), 0)
  assert.equal(runtime.getNode('f').rotation(), 0)

  push(false)
  assert.equal(await spin('f'), 0)
  assert.equal(part('f', '.moving-part').fill(), '#cccccc')
})

test('a running fan stops when its data becomes unreliable and recovers', async (t) => {
  const { part, spin, push } = setup(t, [bound('f')])
  for (const patch of [
    { quality: 'bad' },
    { quality: 'uncertain' },
    { connectionState: 'disconnected' },
  ]) {
    push(true)
    assert.ok((await spin('f')) > 0)
    push(true, patch)
    assert.equal(await spin('f'), 0, JSON.stringify(patch))
    assert.notEqual(part('f', '.moving-part').fill(), '#00ff00')
    assert.ok(part('f', '.housing').dash().length > 0)
  }
  push(true)
  assert.ok((await spin('f')) > 0)
  assert.equal(part('f', '.housing').dash().length, 0)
})

test('speed, direction and visibility control the rotation', async (t) => {
  const { spinAll } = setup(t, [
    fan('normal'),
    fan('reverse', { reverse: true }),
    fan('zero', { speed: 0 }),
    fan('hidden', { properties: { visible: false } }),
    fan('top', { speed: 120 }),
    fan('over', { speed: 1450 }),
  ])
  // 同一段时间内转过的角度。
  const angles = await spinAll(['normal', 'reverse', 'zero', 'hidden', 'top', 'over'])
  const [normal = 0, reverse = 0, zero, hidden, top = 0, over = 0] = angles
  assert.ok(normal > 0 && reverse < 0)
  assert.equal(zero, 0)
  assert.equal(hidden, 0)
  // 现场转速很高，按上限显示，否则叶轮看起来会倒转。
  const isClose = (left: number, right: number) => Math.abs(left / right - 1) < 0.02
  assert.ok(isClose(top, over), `${top} ${over}`)
  assert.ok(isClose(top, normal * 2), `${top} ${normal}`)
})

test('the fan stays round when stretched', (t) => {
  const { part } = setup(t, [fan('f')])
  const content = part('f', '.content')
  assert.deepEqual([content.scaleX(), content.scaleY(), content.x(), content.y()], [0.5, 0.5, 50, 0])
})

test('equipment does not move in the editor', async (t) => {
  const environment = installKonvaTestEnvironment()
  class TestEditor extends EditorEngine {
    getRotor(): any {
      return (this.konvaNodeMap.get('f') as any).findOne('.rotor')
    }
  }
  const editor = new TestEditor(environment.createContainer())
  t.after(() => {
    editor.destroy()
    environment.settleAnimationFrames()
    environment.restore()
  })
  editor.loadDocument(createBoardDocument({ nodes: [fan('f')] }))
  await new Promise((resolve) => setTimeout(resolve, 10))
  environment.flushAnimationFrames()
  assert.equal(editor.getRotor().rotation(), 0)
})

for (const component of ['arc-pump', 'arc-mixer']) {
  test(`${component} moves and colors its moving parts while the body stays still`, async (t) => {
    const { runtime, part, push, flush } = setup(t, [bound('f', { component })])
    const moving = () => {
      const selector = component === 'arc-mixer' ? '.paddle' : '.rotor'
      const { scaleX, rotation } = part('f', selector).getAttrs()
      return [scaleX, rotation]
    }
    const housing = () => JSON.stringify(part('f', '.housing').getAbsoluteTransform().getMatrix())
    const still = housing()
    const stopped = moving()
    await flush()
    assert.deepEqual(moving(), stopped, component)
    push(true)
    await flush()
    assert.notDeepEqual(moving(), stopped, component)
    assert.equal(housing(), still)
    for (const shape of runtime.getNode('f').find('.moving-part')) {
      assert.equal(shape.fill(), '#00ff00', component)
    }
  })
}

test('a valve turns to its position and shows the known position at once', async (t) => {
  const valve = (id: string) =>
    fan(id, {
      component: 'arc-valve',
      opened: false,
      dataBinding: [
        { id: 'b', property: 'opened', tagId: 't', enabled: true, valueType: 'boolean', fallbackValue: false },
      ],
    })
  const { part, push, flush } = setup(t, [valve('f')])
  const angle = () => part('f', '.disc').rotation()
  // 打开画面时阀门本来就是开的，不能显示成刚刚打开。
  push(true)
  assert.equal(angle(), 90)
  assert.equal(part('f', '.moving-part').fill(), '#00ff00')

  push(false)
  await flush()
  assert.ok(angle() > 0 && angle() < 90)
  // 位置不可靠时停在原处。
  push(false, { quality: 'bad' })
  const stopped = angle()
  await flush()
  assert.equal(angle(), stopped)
  // 恢复后直接显示实际位置。
  push(false)
  assert.equal(angle(), 0)
})

test('a valve that was closed when the screen opened still moves when it opens', async (t) => {
  const { part, push, flush } = setup(t, [
    fan('f', {
      component: 'arc-valve',
      opened: false,
      dataBinding: [
        { id: 'b', property: 'opened', tagId: 't', enabled: true, valueType: 'boolean', fallbackValue: false },
      ],
    }),
  ])
  push(false)
  push(true)
  await flush()
  const angle = part('f', '.disc').rotation()
  assert.ok(angle > 0 && angle < 90, String(angle))
})
