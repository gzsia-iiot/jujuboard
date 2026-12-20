import test from 'node:test'
import assert from 'node:assert/strict'

import type { ActionResult, CommandReadback, TagSnapshot } from '../types.ts'
import {
  CommandService,
  READBACK_TIMEOUT_MS,
  SUCCESS_FEEDBACK_MS,
  isReadbackMatch,
} from './CommandService.ts'
import type { CommandContext } from './CommandService.ts'
import { adjustValue } from './nodeCommands.ts'
import type { NodeCommand } from './nodeCommands.ts'
import { TagStore } from './TagStore.ts'

const context = (patch: Partial<CommandContext> = {}): CommandContext => ({
  nodeId: 'n',
  nodeName: '节点',
  contextVars: {},
  waitReadback: true,
  ...patch,
})

const command = (value: unknown, patch: Partial<NodeCommand> = {}): NodeCommand => ({
  tagId: 't',
  value,
  source: 'test',
  ...patch,
})

const setup = (
  t: test.TestContext,
  execute: () => ActionResult | Promise<ActionResult> = () => ({ ok: true }),
  confirm?: () => boolean | Promise<boolean>,
) => {
  t.mock.timers.enable({
    apis: ['Date', 'setTimeout'],
    now: Date.parse('2026-12-19T00:00:00.000Z'),
  })
  const tags = new TagStore()
  const feedback: Array<{ state: string; message: string; code: string }> = []
  const readbacks: CommandReadback[] = []
  const service = new CommandService({
    tags,
    gateway: { execute: async () => execute() },
    getScreenId: () => 'screen',
    confirm,
    onFeedback: (_nodeId, value) => feedback.push(value as (typeof feedback)[number]),
    onReadback: (readback) => readbacks.push(readback),
  })
  const push = (value: unknown, patch: Partial<TagSnapshot> = {}) => {
    tags.apply([{
      tagId: 't',
      value,
      timestamp: new Date().toISOString(),
      connectionState: 'connected',
      ...patch,
    }])
    service.checkReadbacks()
  }
  return {
    service,
    tags,
    push,
    readbacks,
    last: () => feedback.at(-1)!,
    statuses: () => readbacks.map(({ status }) => status),
  }
}

test('an accepted command succeeds only after a reliable readback of the target value', async (t) => {
  const { service, push, last, readbacks } = setup(t)
  push(5)
  await service.execute(command(80), context())
  assert.equal(last().state, 'awaiting')

  push(42)
  push(80, { quality: 'bad' })
  push(80, { quality: 'uncertain' })
  push(80, { connectionState: 'disconnected' })
  assert.equal(last().state, 'awaiting')

  push(80)
  assert.equal(last().state, 'success')
  assert.deepEqual(readbacks, [
    { nodeId: 'n', tagId: 't', expected: 80, actual: 80, status: 'confirmed' },
  ])

  t.mock.timers.tick(SUCCESS_FEEDBACK_MS)
  assert.equal(last().state, 'idle')
})

test('a missing readback times out with the current value and recovers when it arrives late', async (t) => {
  const { service, push, last, statuses } = setup(t)
  push(5)
  await service.execute(command(80), context())
  t.mock.timers.tick(READBACK_TIMEOUT_MS - 1)
  assert.equal(last().state, 'awaiting')
  t.mock.timers.tick(1)
  assert.equal(last().code, 'readback-timeout')
  assert.match(last().message, /当前值 5/)

  push(80)
  assert.equal(last().state, 'success')
  assert.deepEqual(statuses(), ['timeout', 'confirmed'])
})

test('a late readback does not hide a newer input error', async (t) => {
  const { service, push, last } = setup(t)
  await service.execute(command(80), context())
  t.mock.timers.tick(READBACK_TIMEOUT_MS)
  assert.match(last().message, /当前值不可用/)

  service.reject('n', { ok: false, code: 'out-of-range', message: '超限' })
  push(80)
  assert.equal(last().code, 'out-of-range')
})

test('a gateway timeout is resolved by readback while a rejection is final', async (t) => {
  let result: ActionResult = { ok: false, code: 'timeout', message: '结果未知' }
  const { service, push, last, statuses } = setup(t, () => result)
  await service.execute(command(80), context())
  assert.equal(last().state, 'error')
  push(80)
  assert.equal(last().state, 'success')

  result = { ok: false, code: 'http-400', message: '拒绝' }
  await service.execute(command(90), context())
  push(90)
  t.mock.timers.tick(READBACK_TIMEOUT_MS)
  assert.equal(last().code, 'http-400')
  assert.deepEqual(statuses(), ['confirmed'])
})

test('a target value seen before the gateway answers still confirms the command', async (t) => {
  let answer: (result: ActionResult) => void = () => {}
  const { service, push, last, statuses } = setup(
    t,
    () => new Promise<ActionResult>((resolve) => { answer = resolve }),
  )
  const sent = service.execute(command(true), context())
  push(true)
  push(false)
  assert.equal(last().state, 'sending')
  assert.deepEqual(statuses(), [])

  answer({ ok: true })
  await sent
  assert.equal(last().state, 'success')
})

test('a newer command replaces the one awaiting readback and cancelling keeps it', async (t) => {
  let confirmed = true
  const { service, push, last, readbacks } = setup(t, undefined, () => confirmed)
  await service.execute(command(10), context())
  assert.equal(service.isPending('n'), false)

  confirmed = false
  assert.equal((await service.execute(command(15), context())).code, 'cancelled')
  assert.equal(last().state, 'awaiting')

  confirmed = true
  await service.execute(command(20), context())
  push(10)
  assert.equal(last().state, 'awaiting')
  push(20)
  t.mock.timers.tick(READBACK_TIMEOUT_MS)
  assert.deepEqual(readbacks.map(({ expected, status }) => [expected, status]), [[20, 'confirmed']])
})

test('commands that do not wait for a readback finish once accepted', async (t) => {
  const { service, last, statuses } = setup(t)
  await service.execute(command(true), context({ waitReadback: false }))
  assert.equal(last().state, 'success')
  assert.equal(last().message, '命令已发送')
  t.mock.timers.tick(60000)
  assert.deepEqual(statuses(), [])
})

test('reset discards timers and readbacks of the previous screen', async (t) => {
  const { service, push, last, statuses } = setup(t)
  await service.execute(command(80), context())
  service.reset()
  push(80)
  t.mock.timers.tick(60000)
  assert.equal(last().state, 'awaiting')
  assert.deepEqual(statuses(), [])
})

test('readback comparison follows the command value type', () => {
  for (const [actual, expected] of [
    ['on', true], [1, true], ['0', false], [true, 1],
    [80.0999985, 80.1], ['80', 80], ['auto', 'auto'],
  ]) {
    assert.equal(isReadbackMatch(actual, expected), true, `${actual} = ${expected}`)
  }
  for (const [actual, expected] of [
    [null, 0], ['', 0], [undefined, false], ['unknown', false], [80.2, 80.1], ['abc', 80],
  ]) {
    assert.equal(isReadbackMatch(actual, expected), false, `${actual} ≠ ${expected}`)
  }
})

test('refusing a new command keeps tracking the readback of the previous one', async (t) => {
  const { service, tags, push, readbacks, last } = setup(t)
  push(0)
  await service.execute(command(1), context())
  tags.setConnectionState('disconnected')
  const result = await service.execute(command(2), context())
  assert.equal(result.code, 'offline')
  assert.deepEqual([last().state, last().code], ['error', 'offline'])

  tags.setConnectionState('connected')
  push(1)
  assert.deepEqual(readbacks.map(({ expected, status }) => [expected, status]), [[1, 'confirmed']])
})

test('losing the connection while confirming keeps the previous readback', async (t) => {
  let onConfirm = () => {}
  const { service, tags, push, readbacks } = setup(t, undefined, () => {
    onConfirm()
    return true
  })
  push(0)
  await service.execute(command(1), context())
  onConfirm = () => tags.setConnectionState('disconnected')
  assert.equal((await service.execute(command(2), context())).code, 'offline')

  tags.setConnectionState('connected')
  push(1)
  assert.deepEqual(readbacks.map(({ expected }) => expected), [1])
})

const writeTag = (tagId: string, value: unknown) => command(value, { tagId })

test('commands of one node to different tags are tracked separately', async (t) => {
  const { service, push, readbacks, last, statuses } = setup(t)
  await service.execute(writeTag('first', 1), context())
  await service.execute(writeTag('second', 1), context())
  await service.execute(writeTag('third', 1), context())

  // 较早命令的结论要上报，但不能改动最后一条命令的状态。
  push(1, { tagId: 'first' })
  assert.equal(last().state, 'awaiting')
  push(1, { tagId: 'third' })
  assert.equal(last().state, 'success')
  t.mock.timers.tick(READBACK_TIMEOUT_MS)
  // 成功提示已自行消失，较早命令的超时不能显示出来。
  assert.equal(last().state, 'idle')
  assert.deepEqual(readbacks.map(({ tagId }) => tagId), ['first', 'third', 'second'])
  assert.deepEqual(statuses(), ['confirmed', 'confirmed', 'timeout'])
})

test('leaving the screen keeps tracking sent commands without touching the new screen', async (t) => {
  let answer: (result: ActionResult) => void = () => {}
  let reply = (): ActionResult | Promise<ActionResult> => ({ ok: true })
  const { service, push, last, statuses } = setup(t, () => reply())
  await service.execute(writeTag('accepted', 1), context())
  await service.execute(writeTag('silent', 1), context())
  reply = () => new Promise((resolve) => { answer = resolve })
  const waiting = service.execute(writeTag('waiting', 1), context())
  const shown = last()

  service.leaveScreen()
  assert.deepEqual(service.getTrackedTagIds(), ['accepted', 'silent', 'waiting'])
  assert.equal(service.isPending('n'), false)
  answer({ ok: true })
  await waiting
  push(1, { tagId: 'accepted' })
  push(1, { tagId: 'waiting' })
  t.mock.timers.tick(READBACK_TIMEOUT_MS)
  assert.deepEqual(statuses(), ['confirmed', 'confirmed', 'timeout'])
  assert.equal(last(), shown)
  assert.deepEqual(service.getTrackedTagIds(), [])
})

test('a rejected command is no longer tracked after leaving the screen', async (t) => {
  let answer: (result: ActionResult) => void = () => {}
  const { service, statuses } = setup(t, () => new Promise((resolve) => { answer = resolve }))
  const sent = service.execute(command(1), context())
  service.leaveScreen()
  answer({ ok: false, code: 'interlock' })
  await sent
  t.mock.timers.tick(60000)
  assert.deepEqual([service.getTrackedTagIds(), statuses()], [[], []])
})

test('adjusting computes a clean value and refuses instead of clamping', () => {
  const limits = { min: 0, max: 100 }
  const cases: Array<[unknown, number, number]> = [
    [50, 5, 55],
    ['50', -5, 45],
    [95, 5, 100],
    [0.1, 0.2, 0.3],
    [Math.fround(72.1), 0.5, 72.6],
    [12.345678901, 1, 13.345678901],
  ]
  for (const [current, step, value] of cases) {
    assert.deepEqual(adjustValue(current, { step, ...limits }), { value })
  }
  const refused: Array<[unknown, Parameters<typeof adjustValue>[1], RegExp]> = [
    [98, { step: 5, ...limits }, /103.*≥ 0，≤ 100/],
    [3, { step: -5, ...limits }, /-2/],
    [50, { step: 5, min: 0 }, /上限/],
    [50, { step: -5, max: 100 }, /下限/],
    [50, { step: 0, ...limits }, /增减量/],
    ...[undefined, null, '', '手动', true, Number.NaN].map(
      (current): [unknown, { step: number; max: number }, RegExp] => [
        current, { step: 5, max: 100 }, /当前值未知/,
      ],
    ),
  ]
  for (const [current, adjust, message] of refused) {
    const result = adjustValue(current, adjust)
    assert.match('error' in result ? result.error : '', message, String(current))
  }
})

test('an adjustment waits for the previous readback of its tag', async (t) => {
  const { service, push } = setup(t)
  const add = (nodeId = 'n') =>
    service.execute(command(undefined, { adjust: { step: 5, max: 100 } }), context({ nodeId }))
  push(50)
  assert.equal((await add()).ok, true)
  // 还没有回读，同一图元和其他图元都不能按旧值再算。
  assert.equal((await add()).code, 'pending')
  assert.equal((await add('other')).code, 'pending')
  push(55)
  assert.equal((await add('other')).ok, true)
  // 一直没有回读时，报过超时后可以重试。
  t.mock.timers.tick(READBACK_TIMEOUT_MS)
  assert.equal((await add()).ok, true)
})

test('an adjustment needs a usable current value', async (t) => {
  const { service, push, last } = setup(t)
  const add = (tagId = 't') =>
    service.execute(command(undefined, { tagId, adjust: { step: 5, max: 100 } }), context())
  assert.match((await add()).message!, /当前值未知/)
  assert.match((await add('')).message!, /变量/)
  push(50, { quality: 'bad' })
  assert.match((await add()).message!, /当前值未知/)
  assert.equal(last().state, 'error')
})

test('values of uncertain quality are not used to toggle or adjust', async (t) => {
  const sent: string[] = []
  const { service, push, last } = setup(t, () => {
    sent.push('sent')
    return { ok: true }
  })
  const toggle = command(undefined, { toggle: true })
  const adjust = command(undefined, { adjust: { step: 5, max: 100 } })

  // 约定以外的质量也按不确定处理。
  for (const quality of ['uncertain', '0']) {
    push(1, { quality })
    for (const [input, message] of [[toggle, /质量不确定，无法切换/], [adjust, /质量不确定，无法增减/]] as const) {
      const result = await service.execute(input, context())
      assert.equal(result.code, 'uncertain-value')
      assert.match(result.message!, message)
      assert.equal(last().state, 'error')
    }
  }
  assert.equal(sent.length, 0)

  // 直接写入固定值不依赖当前值。
  assert.equal((await service.execute(command(0), context())).ok, true)
  push(0)
  assert.equal((await service.execute(toggle, context())).ok, true)
  push(1)
  assert.equal((await service.execute(adjust, context())).ok, true)
  assert.equal(sent.length, 3)
})
