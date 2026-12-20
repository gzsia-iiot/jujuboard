import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import type { ScreenParams } from './actions/screenParams.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type {
  ActionResult,
  BoardNode,
  NodeAction,
  RuntimeTransport,
  SendCommandAction,
} from './types.ts'

const send = (id: string, patch: Partial<SendCommandAction> = {}): NodeAction => ({
  id,
  type: 'send-command',
  enabled: true,
  tagId: id,
  value: true,
  ...patch,
})
const go = (targetScreenId = 'next', params?: ScreenParams): NodeAction => ({
  id: 'go',
  type: 'navigate-screen',
  enabled: true,
  targetScreenId,
  params,
})
const open = (targetNodeId = 'modal', params?: ScreenParams): NodeAction => ({
  id: 'open',
  type: 'open-modal',
  enabled: true,
  targetNodeId,
  params,
})
class TestRuntime extends RuntimeEngine {
  getView(id: string) {
    return this.runtimeViews.get(id)!
  }

  isListening(id: string) {
    return this.konvaNodeMap.get(id)!.listening()
  }

  fire(id: string, event: string, evt: object = {}) {
    this.konvaNodeMap.get(id)!.fire(event, { evt }, true)
  }
}

/** 点击时依次执行全部动作的图元。 */
const node = (id: string, steps: NodeAction[], patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  properties: { visible: true },
  events: [{ id: 'event', trigger: 'click', enabled: true, steps }],
  ...patch,
})

const modal = (id = 'modal') => node(id, [], { component: 'arc-modal-iframe' })

const setup = (
  t: test.TestContext,
  nodes: BoardNode[],
  callbacks: ConstructorParameters<typeof RuntimeEngine>[1] = {},
  execute: () => Promise<ActionResult> = async () => ({ ok: true }),
) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const log: string[] = []
  const commands: Array<{ topic: string; payload: Record<string, unknown> }> = []
  let emitState: (state: string) => void = () => {}
  const subscribed: string[][] = []
  const transport: RuntimeTransport = {
    connect: async () => {},
    disconnect: () => {},
    subscribe: async (tagIds) => {
      subscribed.push(tagIds)
    },
    unsubscribe: () => {},
    onSnapshots: () => () => {},
    onConnectionStateChange: (listener) => {
      emitState = listener
      return () => {}
    },
    onError: () => () => {},
    onProblemChange: () => () => {},
    getSubscribedTagIds: () => [],
    getConnectionState: () => '',
  }
  const runtime = new TestRuntime(
    environment.createContainer(),
    {
      onNavigate: (screenId) => log.push(`go:${screenId}`),
      onOpenModal: (nodeId) => log.push(`open:${nodeId}`),
      onActionFailure: ({ type }, { message }) => log.push(`fail:${type}:${message}`),
      onCommandResult: ({ result }) => {
        const { ok, code } = result as ActionResult
        if (!ok) log.push(`refused:${code}`)
      },
      ...callbacks,
    },
    {
      transport,
      commandGateway: {
        execute: (command) => {
          commands.push(command)
          return execute()
        },
      },
    },
  )
  t.after(() => {
    runtime.destroy()
    environment.settleAnimationFrames()
  })
  runtime.loadDocument(createBoardDocument({ nodes }))
  return {
    runtime,
    log,
    commands,
    subscribed,
    click: (id = 'a') => runtime.dispatchNodeTrigger(id, 'click'),
    emitState: (state: string) => emitState(state),
  }
}

const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => (resolve = done))
  return { promise, resolve }
}
const settle = () => new Promise((resolve) => setImmediate(resolve))
const loadOther = (runtime: RuntimeEngine, nodes: BoardNode[] = []) =>
  runtime.loadDocument(createBoardDocument({ meta: { screenId: 'b', title: 'b' }, nodes }))

test('a cancelled command stops the remaining actions', async (t) => {
  const { click, log, commands } = setup(t, [node('a', [send('set'), go()])], {
    confirmCommand: () => false,
  })
  const results = await click()
  assert.deepEqual(results.map(({ code }) => code), ['cancelled'])
  assert.deepEqual([log, commands.length], [[], 0])
})

test('a rejected command stops the remaining actions', async (t) => {
  const { click, log } = setup(
    t,
    [node('a', [send('set'), open()]), modal()],
    {},
    async () => ({ ok: false, code: 'interlock', message: '联锁未满足' }),
  )
  await click()
  assert.deepEqual(log, ['refused:interlock'])
})

test('successful actions run in order and navigation is the last one', async (t) => {
  const { click, log, commands } = setup(t, [
    node('a', [send('set'), open(), go(), send('late')]),
    modal(),
  ])
  await click()
  assert.deepEqual(log, ['open:modal', 'go:next'])
  assert.deepEqual(commands.map(({ payload }) => payload.tagId), ['set'])
})

test('remaining actions are dropped after the screen changes or the runtime is destroyed', async (t) => {
  for (const leave of [loadOther, (runtime: RuntimeEngine) => runtime.destroy()]) {
    const reply = deferred<ActionResult>()
    const { runtime, click, log, commands } = setup(
      t,
      [node('a', [send('first'), send('second'), open()]), modal()],
      {},
      () => reply.promise,
    )
    const running = click()
    await settle()
    leave(runtime)
    reply.resolve({ ok: true })
    await running
    assert.deepEqual(commands.map(({ payload }) => payload.tagId), ['first'])
    assert.deepEqual(log, [])
  }
})

test('disabled actions are skipped', async (t) => {
  const { click, log } = setup(t, [node('a', [{ ...open('gone'), enabled: false }, open()]), modal()])
  await click()
  assert.deepEqual(log, ['open:modal'])
})

test('click events run in turn, disabled ones are skipped and a failure only stops its own', async (t) => {
  const event = (steps: NodeAction[], enabled = true) => ({
    id: 'event',
    trigger: 'click' as const,
    enabled,
    steps,
  })
  const run = async (...events: NonNullable<BoardNode['events']>) => {
    const { click, log } = setup(t, [node('a', [], { events }), modal()], {
      confirmCommand: () => false,
    })
    await click()
    return log
  }
  assert.deepEqual(await run(event([go('off')], false), event([open()])), ['open:modal'])
  assert.deepEqual(await run(event([send('set'), go()]), event([open()])), ['open:modal'])
  // 已经在离开画面，后面的事件不再执行。
  assert.deepEqual(await run(event([go()]), event([open()])), ['go:next'])
})

test('a node whose events are all disabled does not block clicks', (t) => {
  const { runtime } = setup(t, [
    node('a', [], { events: [{ id: 'e', trigger: 'click', enabled: false, steps: [go()] }] }),
    node('b', [go()]),
  ])
  assert.deepEqual([runtime.isListening('a'), runtime.isListening('b')], [false, true])
})

test('template variables are resolved everywhere and unresolved ones are refused', async (t) => {
  const actions = [
    send('set', {
      tagId: '${$dev}.run',
      value: '${$dev}',
      extraPayload: { device: '${$dev}', nested: { list: ['${$dev}-1', 2] } },
    }),
    go('${$dev}-detail'),
  ]
  const { click, log, commands } = setup(t, [
    node('a', actions, { contextVars: { $dev: 'pump' } }),
    node('b', [send('set', { extraPayload: { nested: ['${$dev}'] } })]),
    node('c', [go('${$dev}-detail')]),
  ])
  await click('a')
  assert.deepEqual(
    commands.map(({ topic, payload }) => ({ topic, payload })),
    [{
      topic: 'tag.write',
      payload: { tagId: 'pump.run', device: 'pump', nested: { list: ['pump-1', 2] }, value: 'pump' },
    }],
  )
  await click('b')
  await click('c')
  assert.equal(commands.length, 1)
  assert.deepEqual(log, [
    'go:pump-detail',
    'refused:unresolved-variable',
    'fail:navigate-screen:模板变量未配置',
  ])
})

test('commands are refused while offline, also when the connection drops during confirmation', async (t) => {
  const answer = deferred<boolean>()
  const { click, log, commands, emitState } = setup(
    t,
    [node('a', [send('set', { tagId: 't', value: 1 }), go()])],
    { confirmCommand: () => answer.promise },
  )
  for (const state of ['disconnected', 'connecting', 'error']) {
    emitState(state)
    const [result] = await click()
    assert.equal(result!.code, 'offline', state)
  }

  emitState('connected')
  const running = click()
  await settle()
  emitState('disconnected')
  answer.resolve(true)
  assert.equal((await running)[0]!.code, 'offline')
  assert.equal(commands.length, 0)
  assert.ok(log.every((entry) => entry === 'refused:offline'))

  emitState('connected')
  await click()
  assert.equal(commands.length, 1)
})

test('commands still work when no data source is configured', async (t) => {
  const { click, commands, emitState } = setup(t, [node('a', [send('set')])])
  emitState('disabled')
  await click()
  assert.equal(commands.length, 1)
})

test('misconfigured actions report why nothing happened', async (t) => {
  const { click, log } = setup(t, [
    node('d', [open('gone'), go()]),
    node('e', [open('a')]),
    node('a', [open('')]),
    node('b', [go('')]),
    node('c', [send('set', { tagId: '' })]),
  ])
  for (const id of ['a', 'b', 'c', 'd', 'e']) await click(id)
  assert.deepEqual(log, [
    'fail:open-modal:未选择目标弹窗',
    'fail:navigate-screen:未填写目标画面',
    'refused:unconfigured',
    'fail:open-modal:目标弹窗不存在',
    'fail:open-modal:目标弹窗不存在',
  ])
})

test('navigation is checked before leaving the current screen', async (t) => {
  const { click, log } = setup(t, [node('a', [go('nope')]), node('b', [go('ok')])], {
    checkNavigation: (screenId) => (screenId === 'ok' ? '' : `未找到画面 ${screenId}`),
  })
  await click('a')
  await click('b')
  assert.deepEqual(log, ['fail:navigate-screen:未找到画面 nope', 'go:ok'])
})

test('a slow navigation can not be repeated and leaves other buttons usable', async (t) => {
  let finish: (problem: string) => void = () => {}
  const { click, log } = setup(
    t,
    [node('a', [go('slow')]), node('b', [open()]), modal()],
    { checkNavigation: () => new Promise((resolve) => (finish = resolve)) },
  )
  const first = click('a')
  await settle()
  await click('a')
  await click('b')
  assert.deepEqual(log, ['fail:navigate-screen:正在打开画面，请稍候', 'open:modal'])

  finish('无法访问')
  await first
  assert.equal(log.at(-1), 'fail:navigate-screen:无法访问')

  // 失败后可以再次跳转。
  const second = click('a')
  await settle()
  finish('')
  await second
  assert.equal(log.at(-1), 'go:slow')
})

test('a navigation that finishes after the screen has changed is ignored', async (t) => {
  for (const problem of ['', '无法访问']) {
    let finish: (problem: string) => void = () => {}
    const { runtime, click, log } = setup(t, [node('a', [go('slow')])], {
      checkNavigation: () => new Promise((resolve) => (finish = resolve)),
    })
    const pending = click('a')
    await settle()
    runtime.loadDocument(createBoardDocument({ nodes: [node('a', [go('other')])] }))
    finish(problem)
    await pending
    assert.deepEqual(log, [])
  }
})

test('only the left button and touch run actions', async (t) => {
  const { runtime, log } = setup(t, [node('a', [go()])])
  for (const button of [1, 2]) runtime.fire('a', 'click', { button })
  await settle()
  assert.deepEqual(log, [])
  runtime.fire('a', 'click', { button: 0 })
  await settle()
  runtime.fire('a', 'tap')
  await settle()
  assert.deepEqual(log, ['go:next', 'go:next'])
})

test('children without actions use the nearest parent and own actions win', async (t) => {
  const { runtime, log } = setup(t, [
    node('parent', [go('parent')], {
      children: [
        node('plain', [], { children: [node('deep', [])] }),
        node('own', [go('own')]),
        node('input', [], { component: 'arc-numeric-input' }),
      ],
    }),
    node('alone', []),
  ])
  for (const id of ['plain', 'deep', 'own', 'input', 'alone']) {
    runtime.fire(id, 'click')
    await settle()
  }
  assert.deepEqual(log, ['go:parent', 'go:parent', 'go:own'])
})

test('nodes without actions do not block the ones below', (t) => {
  const { runtime } = setup(t, [
    node('button', [go()], { children: [node('icon', [])] }),
    node('label', [], { component: 'arc-text' }),
    node('off', [{ ...go(), enabled: false }]),
    node('input', [], { component: 'arc-numeric-input' }),
  ])
  assert.deepEqual(
    ['button', 'icon', 'label', 'off', 'input'].map((id) => runtime.isListening(id)),
    [true, true, false, false, true],
  )
})

test('button commands finish before the following navigation', async (t) => {
  const reply = deferred<ActionResult>()
  const { runtime, log, commands } = setup(
    t,
    [node('a', [send('set'), go()], { component: 'arc-button' })],
    {},
    () => reply.promise,
  )
  runtime.fire('a', 'click')
  await settle()
  assert.deepEqual([commands.length, log], [1, []])
  reply.resolve({ ok: true })
  await settle()
  assert.deepEqual(log, ['go:next'])
})

test('toggle commands send the opposite of the current state or nothing', async (t) => {
  const toggle = (id: string, patch: Partial<SendCommandAction>) =>
    node(id, [send('set', { toggle: true, ...patch })], { contextVars: { $dev: 'pump' } })
  const { runtime, click, commands, subscribed } = setup(t, [
    toggle('a', { tagId: '${$dev}.run', extraPayload: { by: 'hmi' } }),
    toggle('untagged', { tagId: '' }),
  ])
  await runtime.connectRuntime()
  assert.deepEqual(subscribed, [['pump.run']])

  for (const value of [undefined, null, '', 2]) {
    if (value !== undefined) runtime.pushTelemetry({ 'pump.run': value })
    const [result] = await click('a')
    assert.equal(result!.code, 'unknown-state', String(value))
  }
  assert.match((await click('untagged'))[0]!.message!, /变量/)
  assert.equal(commands.length, 0)

  for (const value of [true, 0]) {
    runtime.pushTelemetry({ 'pump.run': value })
    await click('a')
  }
  assert.deepEqual(commands.map(({ payload }) => payload), [
    { tagId: 'pump.run', value: false, by: 'hmi' },
    { tagId: 'pump.run', value: true, by: 'hmi' },
  ])
})

test('a command followed by navigation still reports its readback', async (t) => {
  const readbacks: string[] = []
  const { runtime, click, subscribed } = setup(
    t,
    [node('a', [send('set', { tagId: 't', value: 1 }), go()])],
    { onCommandReadback: ({ tagId, status }) => readbacks.push(`${tagId}:${status}`) },
  )
  await click()
  loadOther(runtime, [node('a', [])])
  await runtime.connectRuntime()
  assert.deepEqual(subscribed, [['t']])
  runtime.pushTelemetry({ t: 1 })
  assert.deepEqual(readbacks, ['t:confirmed'])
})

/** 共用的设备详情画面，用 $dev 区分设备。 */
const detail = () => [
  node('speed', [], {
    component: 'arc-tags',
    text: '${$dev} 转速',
    dataBinding: [
      { id: 'r', property: 'value', tagId: '${$dev}.speed', enabled: true },
    ] as BoardNode['dataBinding'],
  }),
  node('stop', [
    send('stop', { tagId: '${$dev}.run', value: false }),
    go('trend', { $tag: '${$dev}.speed' }),
  ]),
  node('own', [send('own', { tagId: '${$dev}.run' })], {
    contextVars: { $dev: 'fixed' },
  }),
]

test('one screen serves different devices through its parameters', async (t) => {
  const navigated: unknown[] = []
  const { runtime, click, commands, subscribed } = setup(t, [], {
    onNavigate: (screenId, params) => navigated.push([screenId, params]),
  })
  for (const dev of ['pump_01', 'pump_02']) {
    commands.length = 0
    runtime.loadDocument(createBoardDocument({ nodes: detail() }), { $dev: dev })
    assert.deepEqual(runtime.getMissingVariables(), [])
    await runtime.connectRuntime()
    // 之后可能还有上一个画面未回读完的命令。
    assert.deepEqual(subscribed.at(-1)!.slice(0, 3), [`${dev}.speed`, `${dev}.run`, 'fixed.run'])
    assert.equal(runtime.getView('speed').text, `${dev} 转速`)

    await click('stop')
    await click('own')
    assert.deepEqual(commands.map(({ payload }) => payload.tagId), [`${dev}.run`, 'fixed.run'])
    assert.deepEqual(navigated.at(-1), ['trend', { $tag: `${dev}.speed` }])
  }
})

test('a screen opened without its parameters says so and sends nothing', async (t) => {
  const { runtime, click, log, commands, subscribed } = setup(t, [])
  runtime.loadDocument(createBoardDocument({ nodes: detail() }), { $dev: 'pump_01' })
  // 上一个画面的参数不能留给下一个画面。
  runtime.loadDocument(createBoardDocument({ nodes: detail() }))
  assert.deepEqual(runtime.getMissingVariables(), ['$dev'])
  await runtime.connectRuntime()
  assert.deepEqual(subscribed, [['fixed.run']])
  await click('stop')
  assert.equal(commands.length, 0)
  assert.deepEqual(log, ['refused:unresolved-variable'])
})

test('modals receive parameters and show them in their title', async (t) => {
  const opened: unknown[] = []
  let interactive = false
  const { runtime, click } = setup(
    t,
    [
      ...['1', '2'].map((dev) => node(dev, [open('modal', { $dev: dev })])),
      modal('modal'),
    ].map((item) => (item.id === 'modal' ? { ...item, modalTitle: '${$dev} 号泵' } : item)),
    {
      onOpenModal: (id, params) => opened.push([id, params, runtime.getView(id).modalTitle]),
      onDomWidgetChange: (widget) => (interactive = widget.interactive),
    },
  )
  for (const dev of ['1', '2']) await click(dev)
  assert.deepEqual(opened, [
    ['modal', { $dev: '1' }, '1 号泵'],
    ['modal', { $dev: '2' }, '2 号泵'],
  ])
  assert.equal(interactive, true)
})

test('navigation is refused when a parameter is empty or unresolved', async (t) => {
  const withDev = (value: string) => [go('next', { $dev: value })]
  const { click, log } = setup(t, [node('a', withDev('')), node('b', withDev('${$dev}'))])
  await click('a')
  await click('b')
  assert.deepEqual(log, [
    'fail:navigate-screen:画面参数 dev 没有填写',
    'fail:navigate-screen:画面参数 dev 模板变量未配置',
  ])
})

test('adjust commands send the final value after showing the current one', async (t) => {
  const asked: unknown[] = []
  const { runtime, click, commands, log } = setup(
    t,
    [
      node('a', [
        send('set', { adjust: { step: 5, max: 100 }, tagId: '${$dev}.sp' }),
        open(),
      ], { contextVars: { $dev: 'pump' } }),
      modal(),
    ],
    {
      confirmCommand: ({ current, value }) => {
        asked.push([current, value])
        return true
      },
    },
  )
  runtime.pushTelemetry({ 'pump.sp': 98 })
  await click()
  // 超限时不询问、不下发，后面的动作也不执行。
  assert.deepEqual([asked, commands, log], [[], [], ['refused:invalid-value']])

  runtime.pushTelemetry({ 'pump.sp': 50 })
  await click()
  assert.deepEqual(asked, [[50, 55]])
  assert.deepEqual(commands.map(({ payload }) => payload), [{ tagId: 'pump.sp', value: 55 }])
  assert.deepEqual(log.slice(1), ['open:modal'])
})

test('a command without a value is refused', async (t) => {
  const { click, commands, log } = setup(t, [
    node('a', [send('set', { value: undefined }), go()]),
    node('b', [send('set', { value: '${$text}' })], { contextVars: { $text: '' } }),
  ])
  await click('a')
  await click('b')
  assert.deepEqual(commands, [])
  assert.equal(log[0], 'refused:invalid-value')
  assert.equal(log.length, 2)
})

test('a numeric input only writes back to a directly bound tag', async (t) => {
  const rule = { id: 'r', property: 'value', tagId: 't', enabled: true }
  const input = (id: string, patch: object) =>
    node(id, [], {
      component: 'arc-numeric-input',
      dataBinding: [{ ...rule, ...patch }] as BoardNode['dataBinding'],
    })
  const { runtime, commands } = setup(t, [
    input('direct', {}),
    input('off', { enabled: false }),
    input('range', { mode: 'range', ranges: [{ max: 1, value: 0 }] }),
    input('empty', { tagId: '' }),
  ])
  for (const id of ['off', 'range', 'empty', 'direct']) {
    const result = await runtime.commitNumericInput(id, 5)
    assert.equal(result!.ok, id === 'direct', id)
  }
  assert.deepEqual(commands.map(({ payload }) => payload), [{ tagId: 't', value: 5 }])
})
