import test from 'node:test'
import assert from 'node:assert/strict'
import type Konva from 'konva'

import { createTagSnapshot } from '../runtime/tagSnapshot.ts'
import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode, DataBindingRule, RuntimeTransport, TagSnapshot } from './types.ts'

class TestRuntime extends RuntimeEngine {
  getContent() {
    const group = this.konvaNodeMap.get('tag') as Konva.Group
    const text = (name: string) => {
      const node = group.findOne<Konva.Text>(name)!
      return node.visible() ? node.text() : ''
    }
    const label = group.findOne<Konva.Text>('.label')!
    const unit = group.findOne<Konva.Text>('.unit')!
    const caption = group.findOne<Konva.Text>('.caption')!
    return {
      shown: [text('.caption'), text('.label'), text('.unit')],
      position: [label.x(), label.y(), label.width(), label.height(), label.fontSize()],
      captionEnd: caption.x() + caption.width(),
      labelX: label.x(),
      unitX: unit.x(),
      unitSize: unit.fontSize(),
      statusText: text('.status'),
      badge: group.findOne('.badge')!.visible()
        ? group.findOne<Konva.Text>('.badge-symbol')!.text()
        : '',
    }
  }

  getLook() {
    const group = this.konvaNodeMap.get('tag') as Konva.Group
    const label = group.findOne<Konva.Text>('.label')!
    return {
      text: label.text(),
      fill: label.fill(),
      background: group.findOne<Konva.Rect>('.background')!.fill(),
      status: group.findOne<Konva.Text>('.status')!.text(),
    }
  }
}

const value: DataBindingRule = {
  id: 'value',
  property: 'value',
  tagId: 'temp',
  enabled: true,
  valueType: 'text',
  fallbackValue: '--',
}
const color = (property: string, output: string, tagId = 'temp'): DataBindingRule => ({
  id: property,
  property,
  tagId,
  enabled: true,
  valueType: 'color',
  mode: 'range',
  ranges: [{ min: 60, value: output }],
})

const setup = (t: test.TestContext, patch: Partial<BoardNode>) => {
  const environment = installKonvaTestEnvironment()
  let listener: (snapshots: TagSnapshot[]) => void = () => {}
  const transport: RuntimeTransport = {
    connect: async () => {},
    disconnect: () => {},
    subscribe: async () => {},
    unsubscribe: () => {},
    onSnapshots: (next) => {
      listener = next
      return () => {}
    },
    onConnectionStateChange: () => () => {},
    onError: () => () => {},
    onProblemChange: () => () => {},
    getSubscribedTagIds: () => [],
    getConnectionState: () => 'connected',
  }
  const runtime = new TestRuntime(environment.createContainer(), {}, { transport })
  t.after(() => {
    runtime.destroy()
    environment.restore()
  })
  runtime.loadDocument(
    createBoardDocument({
      nodes: [
        {
          id: 'tag',
          name: 'tag',
          component: 'arc-tags',
          x: 0,
          y: 0,
          width: 150,
          height: 40,
          fill: '#111111',
          backgroundFill: '#eeeeee',
          properties: { visible: true },
          ...patch,
        },
      ],
    }),
  )
  const push = (tags: Record<string, unknown>, quality = 'good') => {
    listener(
      Object.entries(tags).map(
        ([tagId, item]) =>
          createTagSnapshot({ tagId, value: item, quality, connectionState: 'connected' }) as TagSnapshot,
      ),
    )
    environment.flushAnimationFrames()
    return runtime.getLook()
  }
  return Object.assign(push, { getContent: () => runtime.getContent() })
}

test('variable colors follow the value and return to the design colors', (t) => {
  const push = setup(t, {
    dataBinding: [value, color('fill', '#ff0000'), color('backgroundFill', '#330000')],
  })
  const normal = { fill: '#111111', background: '#eeeeee', status: '' }
  assert.deepEqual(push({ temp: 20 }), { text: '20', ...normal })
  assert.deepEqual(push({ temp: 60 }), {
    text: '60',
    fill: '#ff0000',
    background: '#330000',
    status: '',
  })
  assert.deepEqual(push({ temp: 59.9 }), { text: '59.9', ...normal })

  // 坏质量时不能根据坏值变色。
  const bad = push({ temp: 99 }, 'bad')
  assert.equal(bad.background, '#eeeeee')
  assert.notEqual(bad.fill, '#ff0000')
  assert.equal(bad.status, '坏质量')
})

test('bad data behind a color is reported even when the value is good', (t) => {
  const push = setup(t, { dataBinding: [value, color('fill', '#ff0000', 'limit')] })
  assert.equal(push({ temp: 20, limit: 10 }).status, '')
  assert.equal(push({ limit: 99 }, 'bad').status, '坏质量')
})

test('a number wider than the box shows ### instead of a part of it', (t) => {
  // 测试环境中每个字符宽 10，与字号无关。
  const push = setup(t, { width: 64, dataBinding: [value] })
  assert.equal(push({ temp: 1450 }).text, '1450')
  assert.equal(push({ temp: 14500 }).text, '###')
  assert.equal(push({ temp: -12 }).text, '-12')
  assert.equal(push({ temp: 'running' }).text, 'running')
})

// 测试环境中每个字符宽 10，与字号无关。
const named = { label: '温度', unit: 'rpm', decimals: 1, dataBinding: [value] }

test('name, value and unit are separate and the unit follows the value', (t) => {
  const push = setup(t, { ...named, width: 200, padding: 10, align: 'right', fontSize: 20 })
  push({ temp: 56.78 })
  const { shown, labelX, unitX, unitSize } = push.getContent()
  assert.deepEqual(shown, ['温度', '56.8', 'rpm'])
  assert.equal(labelX, 10 + 20 + 8)
  // 右对齐时单位的右边缘贴着内边距，数值变长也不移动。
  assert.equal(unitX + 30, 190)
  push({ temp: 1450 })
  assert.deepEqual(push.getContent().shown, ['温度', '1450.0', 'rpm'])
  assert.equal(push.getContent().unitX, unitX)
  assert.equal(unitSize, 15)
})

test('the unit follows the value for every alignment', (t) => {
  for (const [align, expected] of [['left', 10 + 40 + 4], ['center', 100 - 37 + 44]] as const) {
    const push = setup(t, { ...named, label: '', width: 200, padding: 10, align })
    push({ temp: 56.7 })
    assert.equal(push.getContent().unitX, expected, align)
  }
})

test('unit is hidden for texts and missing data', (t) => {
  const push = setup(t, { ...named, width: 300 })
  // 还没有数据时也不带单位。
  push({ temp: 1 })
  for (const [input, expected] of [
    ['运行', ['温度', '运行', '']],
    [null, ['温度', '--', '']],
    [0, ['温度', '0.0', 'rpm']],
    ['12.34', ['温度', '12.3', 'rpm']],
  ] as const) {
    push({ temp: input })
    assert.deepEqual(push.getContent().shown, expected)
  }
})

test('a numeric fallback is shown as written without a unit', (t) => {
  const push = setup(t, { ...named, width: 300, dataBinding: [{ ...value, fallbackValue: 99 }] })
  push({ temp: null })
  assert.deepEqual(push.getContent().shown, ['温度', '99', ''])
  push({ temp: 5 })
  assert.deepEqual(push.getContent().shown, ['温度', '5.0', 'rpm'])
})

test('the value never moves when data becomes abnormal', (t) => {
  for (const [width, height, statusText, badge] of [
    [200, 40, '坏质量', ''],
    [200, 24, '', '!'],
    // 宽度放不下文字时不显示成“…”。
    [50, 40, '', '!'],
  ] as const) {
    const push = setup(t, { ...named, width, height, fontSize: 14 })
    push({ temp: 20 })
    const normal = push.getContent()
    assert.deepEqual([normal.statusText, normal.badge], ['', ''])
    push({ temp: 20 }, 'bad')
    const bad = push.getContent()
    assert.deepEqual(bad.position, normal.position)
    assert.deepEqual(bad.shown, normal.shown)
    assert.deepEqual([bad.statusText, bad.badge], [statusText, badge])
    push({ temp: 20 })
    assert.deepEqual(push.getContent(), normal)
  }
})

test('badges differ in shape as well as color', (t) => {
  const push = setup(t, { ...named, width: 200, height: 24 })
  const badges = ['bad', 'uncertain'].map((quality) => {
    push({ temp: 1 }, quality)
    return push.getContent().badge
  })
  push({ temp: null })
  assert.deepEqual([...badges, push.getContent().badge], ['!', '?', '×'])
})

test('the name gives way to the value', (t) => {
  const push = setup(t, { ...named, label: '一号水泵出口温度', width: 124, padding: 12 })
  push({ temp: 1 })
  // 内容宽 100：名称最多占一半，1.0 rpm 放不下时再缩短名称。
  const { shown, captionEnd, labelX } = push.getContent()
  assert.deepEqual(shown.slice(1), ['1.0', 'rpm'])
  assert.ok(captionEnd < labelX)
  push({ temp: 123456 })
  assert.deepEqual(push.getContent().shown.slice(1), ['###', ''])
})

test('a leftover format in the rule does not add a second unit', (t) => {
  const push = setup(t, {
    ...named,
    width: 300,
    dataBinding: [{ ...value, format: '{val} °C', decimals: 3 }],
  })
  push({ temp: 5 })
  assert.deepEqual(push.getContent().shown, ['温度', '5.0', 'rpm'])
})

test('switch values are shown as words that can be changed', (t) => {
  const push = setup(t, { ...named, width: 300 })
  const show = (input: unknown) => {
    push({ temp: input })
    return push.getContent().shown.slice(1)
  }
  assert.deepEqual([show(true), show(false)], [['开', ''], ['关', '']])
  // 0 和 1 也可能是数值，不转换。
  assert.deepEqual(show(1), ['1.0', 'rpm'])

  const custom = setup(t, { ...named, width: 300, trueText: '运行', falseText: '停止' })
  custom({ temp: true })
  assert.equal(custom.getContent().shown[1], '运行')
  custom({ temp: false })
  assert.equal(custom.getContent().shown[1], '停止')
})

test('mapped outputs are shown exactly as written', (t) => {
  const push = setup(t, {
    ...named,
    width: 300,
    dataBinding: [{ ...value, mode: 'map', valueMap: { 1: 'true' } }],
  })
  push({ temp: 1 })
  assert.equal(push.getContent().shown[1], 'true')
})

test('vertical alignment keeps the value inside and leaves room for the reason', (t) => {
  const look = (verticalAlign: string, height: number) => {
    const push = setup(t, { ...named, width: 200, height, fontSize: 14, verticalAlign })
    push({ temp: 1 })
    const normal = push.getContent()
    push({ temp: 1 }, 'bad')
    assert.deepEqual(push.getContent().position, normal.position)
    return [normal.position[1], push.getContent().statusText]
  }
  assert.deepEqual(look('top', 100), [12, '坏质量'])
  assert.deepEqual(look('middle', 100), [0, '坏质量'])
  assert.deepEqual(look('bottom', 100), [-12, '坏质量'])
  // 很矮的图元中内边距缩小到 0。
  assert.deepEqual(look('top', 14), [0, ''])
})

test('the editor shows which variable an element uses', (t) => {
  const environment = installKonvaTestEnvironment()
  class TestEditor extends EditorEngine {
    getText(id: string) {
      const group = this.konvaNodeMap.get(id) as Konva.Group
      return ['.caption', '.label', '.unit'].map((name) => {
        const node = group.findOne<Konva.Text>(name)!
        return node.visible() ? node.text() : ''
      })
    }
  }
  const editor = new TestEditor(environment.createContainer())
  t.after(() => {
    editor.destroy()
    environment.restore()
  })
  const cases: Array<[Partial<BoardNode>, string[]]> = [
    [{}, ['', '未绑定', '']],
    [{ label: '温度', unit: '°C' }, ['温度', '未绑定', '']],
    [{ dataBinding: [value] }, ['', 'temp', '']],
    [{ dataBinding: [{ ...value, tagId: '' }] }, ['', '未绑定', '']],
    [{ dataBinding: [{ ...value, enabled: false }] }, ['', '绑定已停用', '']],
    [{ dataBinding: [{ ...value, mode: 'expression', expression: '${a} + 1' }] }, ['', '公式', '']],
    [{ dataBinding: [value], label: '温度', unit: '°C' }, ['温度', '--', '°C']],
    // 编号中的数字不是数值，放不下时不显示成 ###。
    [{ dataBinding: [{ ...value, tagId: 'pump_01.temp' }], width: 60 }, ['', 'pump_01.temp', '']],
  ]
  editor.loadDocument(
    createBoardDocument({
      nodes: cases.map(([patch], index) => ({
        id: `n${index}`,
        name: '变量',
        component: 'arc-tags',
        x: 0,
        y: 0,
        width: 300,
        height: 40,
        properties: { visible: true },
        ...patch,
      })),
    }),
  )
  cases.forEach(([, expected], index) => assert.deepEqual(editor.getText(`n${index}`), expected))

  editor.updateNodeProps('n0', { dataBinding: [value] })
  assert.deepEqual(editor.getText('n0'), ['', 'temp', ''])
})
