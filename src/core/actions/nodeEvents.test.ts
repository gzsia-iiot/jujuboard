import test from 'node:test'
import assert from 'node:assert/strict'

import { BoardDocumentError, parseBoardDocument } from '../../utils/boardDocuments.ts'
import { ACTION_OPTIONS } from './actions.ts'

const parseEvents = (events: unknown, children = false) => {
  const node = { id: 'n', component: 'konva-rect', events }
  const nodes = children ? [{ id: 'parent', component: 'konva-rect', children: [node] }] : [node]
  const [root] = parseBoardDocument({ nodes }).nodes
  return (children ? root!.children![0] : root)!.events
}

const parse = (steps: unknown, children = false) =>
  parseEvents([{ trigger: 'click', steps }], children)![0]!.steps

test('actions are completed and only keep fields of their type', () => {
  for (const children of [false, true]) {
    assert.deepEqual(
      parse(
        [
          { type: 'send-command', tagId: ' t ', value: 0, commandTopic: 'old', extraPayload: {}, waitReadback: false },
          { type: 'send-command', toggle: true, tagId: 't', value: 1, waitReadback: true, extraPayload: { by: 'hmi' } },
          { id: 'go', type: 'navigate-screen', enabled: false, targetScreenId: 'b', toggle: true },
        ],
        children,
      ),
      [
        {
          id: 'step-1',
          type: 'send-command',
          enabled: true,
          tagId: 't',
          value: 0,
          waitReadback: false,
        },
        {
          id: 'step-2',
          type: 'send-command',
          enabled: true,
          tagId: 't',
          toggle: true,
          extraPayload: { by: 'hmi' },
        },
        { id: 'go', type: 'navigate-screen', enabled: false, targetScreenId: 'b' },
      ],
    )
  }
  assert.equal(parseEvents([]), undefined)
})

test('saving and reopening keeps actions unchanged', () => {
  const actions = parse(ACTION_OPTIONS.map(({ value }) => ({ type: value })))
  assert.equal(actions.length, ACTION_OPTIONS.length)
  assert.deepEqual(parse(JSON.parse(JSON.stringify(actions))), actions)
})

test('unsupported actions and payloads are refused with their position', () => {
  const invalid: Array<[unknown, RegExp]> = [
    [{ type: 'control-pipeline' }, /nodes\[0\].*events\[0\]\.steps\[0\].*control-pipeline/],
    [{ type: 'toString' }, /toString/],
    [null, /steps\[0\]/],
    [{ type: 'send-command', value: { a: 1 } }, /steps\[0\].*写入的值/],
    [{ type: 'send-command', extraPayload: { tagId: 'x' } }, /steps\[0\].*不能包含/],
    ...['close', [1], 5].map((extraPayload): [unknown, RegExp] => [
      { type: 'send-command', extraPayload },
      /steps\[0\].*JSON 对象/,
    ]),
  ]
  for (const [action, message] of invalid) {
    assert.throws(
      () => parse([action]),
      (error: Error) => error instanceof BoardDocumentError && message.test(error.message),
    )
  }
})

test('events are an array that only accepts clicks', () => {
  assert.deepEqual(
    parseEvents([{ trigger: 'click', steps: [] }, { id: 'b', trigger: 'click', enabled: false, steps: [] }]),
    [
      { id: 'event-1', trigger: 'click', enabled: true, steps: [] },
      { id: 'b', trigger: 'click', enabled: false, steps: [] },
    ],
  )
  // 已移除的触发方式和没有 steps 的旧数据只丢掉自己。
  assert.equal(
    parseEvents([
      { trigger: 'dblclick', steps: [] },
      { trigger: 'screen-enter', steps: [] },
      { trigger: 'click' },
      null,
    ]),
    undefined,
  )
  for (const trigger of ['hover', 'toString', undefined]) {
    assert.throws(() => parseEvents([{ trigger, steps: [] }]), /events\[0\] 不支持触发方式/)
  }
})

test('value adjustments are validated and kept', () => {
  const adjust = (value: unknown, patch = {}) =>
    (parse([{ type: 'send-command', adjust: value, ...patch }])[0] as { adjust?: unknown }).adjust
  assert.deepEqual(adjust({ step: -5, min: 0, max: '9', other: 1 }), { step: -5, min: 0 })
  assert.deepEqual(adjust({ step: '5' }), { step: 0 })
  assert.equal(adjust(undefined), undefined)
  assert.throws(() => adjust(5), /steps\[0\].*数值增减/)
  assert.throws(() => adjust({ step: 5 }, { toggle: true }), /steps\[0\].*不能同时/)
})
