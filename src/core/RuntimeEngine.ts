import { createActionExecutor } from '../utils/actionExecutor.js'
import { normalizeDataBindings } from '../utils/propertyBindings.js'
import { compileBinding } from './bindings/BindingCompiler.ts'
import {
  getBindingStatusText,
  isSameBindingValue,
} from './bindings/bindingOutput.ts'
import type { BindingOutput } from './bindings/bindingOutput.ts'
import { getNodeActionsByIds, getNodeEventsForTrigger } from '../utils/runtimeEvents.js'
import { createTagRuntime } from '../runtime/tagRuntime.js'
import {
  createButtonCommandPayload,
  shouldSwallowButtonNodeClick,
} from '../elements/buttonCommand.js'
import {
  createCommandFeedback,
  createCommandFeedbackFromResult,
} from '../elements/componentStateProtocol.js'
import { resolveSnapshotVisualState } from '../elements/snapshotVisualState.js'
import { BaseCanvas } from './BaseCanvas.ts'
import { isDomComponent, mergeBoardNodeView, updateKonvaNode } from './Node.ts'
import type { CompiledBinding } from './bindings/BindingCompiler.ts'
import type { CanvasNode } from './Node.ts'
import type {
  ActionResult,
  BaseCallbacks,
  BaseCanvasOptions,
  BoardDocument,
  BoardNode,
  CommandGateway,
  DataBindingRule,
  NodeAction,
  NodeEvent,
  RuntimeTransport,
  TagSnapshot,
} from './types.ts'

const getPath = (source: unknown, path: string) => {
  return path.split('.').reduce<unknown>((value, key) => {
    return value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined
  }, source)
}

const setPath = (target: Record<string, unknown>, path: string, value: unknown) => {
  const keys = path.split('.').filter(Boolean)
  if (!keys.length) return
  let current = target
  for (const key of keys.slice(0, -1)) {
    const child = current[key]
    if (!child || typeof child !== 'object') current[key] = {}
    current = current[key] as Record<string, unknown>
  }
  current[keys.at(-1)!] = value
}

type BindingTarget = {
  kind: 'konva' | 'dom'
  compiled: CompiledBinding
  rule: DataBindingRule
}

const UNCACHED_COMPONENTS = new Set([
  'arc-time',
  'arc-pipeline',
  'arc-image',
  'arc-custom-image',
  'arc-svg',
  'arc-numeric-input',
  'arc-iframe',
  'arc-modal-iframe',
])

export interface RuntimeCallbacks extends BaseCallbacks {
  onActionTrigger?: (action: NodeAction, schema: BoardNode) => void
  onActionResults?: (results: ActionResult[]) => void
  onDomTelemetry?: (updates: Map<string, Record<string, any>>) => void
  onOpenModal?: (nodeId: string) => void
  onNavigate?: (screenId: string) => void
  onCommandResult?: (entry: Record<string, unknown>) => void
  onConnectionStateChange?: (state: string) => void
  onRuntimeError?: (error: Error) => void
}

export interface RuntimeEngineOptions extends BaseCanvasOptions {
  transport?: RuntimeTransport
  commandGateway?: CommandGateway
}

export class RuntimeEngine extends BaseCanvas {
  private callbacks: RuntimeCallbacks
  private bindingIndex = new Map<string, BindingTarget[]>()
  protected runtimeViews = new Map<string, BoardNode>()
  private tagRuntime = createTagRuntime()
  private dirtyTargets = new Set<BindingTarget>()
  private lastOutputs = new Map<string, BindingOutput>()
  private rafId: number | null = null
  private transport: RuntimeTransport | null
  private commandGateway: CommandGateway | null
  private transportDisposers: Array<() => void> = []
  private commandPending = new Set<string>()
  private actionExecutor: ReturnType<typeof createActionExecutor>
  private runtimeDestroyed = false

  constructor(
    container: HTMLDivElement,
    callbacks: RuntimeCallbacks = {},
    options: RuntimeEngineOptions = {},
  ) {
    super(container, callbacks, { minScale: 0.01, ...options })
    this.callbacks = callbacks
    this.transport = options.transport ?? null
    this.commandGateway = options.commandGateway ?? null
    this.actionExecutor = createActionExecutor({
      openModal: (nodeId: string) => this.callbacks.onOpenModal?.(nodeId),
      navigateToScreen: (screenId: string) => this.callbacks.onNavigate?.(screenId),
      updateNodeProperty: (nodeId: string, property: string, value: unknown) =>
        this.updateNodeProperty(nodeId, property, value),
      commandGateway: {
        execute: (command: { topic: string; payload: Record<string, unknown> }) =>
          this.executeCommand(command),
      },
    })
    this.bindTransport()
  }

  public override loadDocument(document: BoardDocument) {
    this.cancelFlush()
    this.bindingIndex.clear()
    this.lastOutputs.clear()
    this.runtimeViews.clear()
    this.commandPending.clear()
    super.loadDocument(document)
    for (const [id, schema] of this.schemaMap) {
      this.runtimeViews.set(id, structuredClone(schema))
    }
    this.compileBindings()
    this.cacheStaticNodes()
    this.markAllBindingsDirty()
    this.scheduleFlush()

    const { width, height } = this.documentShell.settings.canvasState
    this.fitToContainer(width, height)
  }

  public async connectRuntime() {
    if (this.transport) {
      await this.transport.connect()
      await this.transport.subscribe([...this.bindingIndex.keys()])
      this.markAllBindingsDirty()
      this.scheduleFlush()
    }
    await this.dispatchScreenEnterEvents()
  }

  public disconnectRuntime() {
    if (this.transport) {
      this.transport.unsubscribe(this.transport.getSubscribedTagIds())
      this.transport.disconnect()
    }
    this.tagRuntime.clearAll()
    this.markAllBindingsDirty()
    this.scheduleFlush()
  }

  public pushTelemetry(updates: Record<string, unknown>) {
    const timestamp = new Date().toISOString()
    this.pushSnapshots(
      Object.entries(updates).map(([tagId, value]) => ({
        tagId,
        value,
        quality: 'good',
        timestamp,
        sourceTimestamp: timestamp,
        connectionState: this.tagRuntime.getConnectionState(),
        error: '',
        sequence: null,
      })),
    )
  }

  public pushSnapshots(snapshots: TagSnapshot[]) {
    const previous = new Map(
      snapshots.map((snapshot) => [snapshot.tagId, this.tagRuntime.getSnapshot(snapshot.tagId)]),
    )
    const normalized = this.tagRuntime.setSnapshots(snapshots) as TagSnapshot[]

    for (const snapshot of normalized) {
      if (!this.bindingIndex.has(snapshot.tagId)) continue
      const before = previous.get(snapshot.tagId)
      if (!before || this.isSnapshotChanged(before, snapshot)) {
        const targets = this.bindingIndex.get(snapshot.tagId) ?? []
        targets.forEach((target) => this.dirtyTargets.add(target))
      }
    }
    this.scheduleFlush()
  }

  public async dispatchNodeTrigger(nodeId: string, trigger: string) {
    const schema = this.schemaMap.get(nodeId)
    if (!schema) return []

    const events = getNodeEventsForTrigger(schema, trigger) as NodeEvent[]
    const results: ActionResult[] = []
    for (const event of events) {
      const actions = (getNodeActionsByIds(schema.actions, event.actionIds) as Array<
        NodeAction | null
      >).filter((action): action is NodeAction => Boolean(action))
      for (const action of actions) {
        this.callbacks.onActionTrigger?.(action, schema)
        const [result] = (await this.actionExecutor.executeMany([action])) as ActionResult[]
        results.push(result)
        if (action.type === 'send-command') {
          this.reportActionCommandResult(nodeId, action, result)
        }
      }
    }
    this.callbacks.onActionResults?.(results)
    return results
  }

  public async dispatchScreenEnterEvents() {
    const results: ActionResult[] = []
    for (const id of this.zOrder) {
      results.push(...(await this.dispatchNodeTrigger(id, 'screen-enter')))
    }
    return results
  }

  public updateNodeProperty(nodeId: string, property: string, value: unknown) {
    if (!this.runtimeViews.has(nodeId)) return false
    const props: Partial<BoardNode> = {}
    setPath(props, property, value)
    this.applyRuntimeProps(nodeId, props)
    return true
  }

  public async commitNumericInput(nodeId: string, rawValue: unknown) {
    const schema = this.runtimeViews.get(nodeId)
    if (!schema || this.commandPending.has(nodeId)) return null
    const value = Number(rawValue)
    if (!Number.isFinite(value)) {
      const result = { ok: false, message: '请输入有效数字' }
      this.setCommandFeedback(nodeId, createCommandFeedback({ state: 'error', message: result.message }))
      return result
    }

    const min = Number(schema.min)
    const max = Number(schema.max)
    const clamped = Math.min(
      Number.isFinite(max) ? max : Infinity,
      Math.max(Number.isFinite(min) ? min : -Infinity, value),
    )
    const topic = typeof schema.commandTopic === 'string' ? schema.commandTopic.trim() : ''
    if (!topic || !this.commandGateway) {
      return { ok: false, code: 'unconfigured', message: 'command gateway or topic is required' }
    }

    const tagId = this.getValueTagId(schema)
    const key = typeof schema.commandValueKey === 'string' && schema.commandValueKey.trim()
      ? schema.commandValueKey.trim()
      : 'value'
    const payload: Record<string, unknown> = { [key]: clamped }
    if (tagId) payload.tagId = tagId

    return this.executeNodeCommand(nodeId, {
      topic,
      payload,
      tagId,
      value: clamped,
      source: 'arc-numeric-input',
    })
  }

  protected onNodeCreated(node: CanvasNode, schema: BoardNode) {
    node.draggable(false)
    const actions = this.getClickActions(schema)
    const directCommand = this.isDirectButtonCommandEnabled(schema)
    if (isDomComponent(schema.component) || (!actions.length && !directCommand)) return

    node.on('mouseenter', () => (this.stage.container().style.cursor = 'pointer'))
    node.on('mouseleave', () => (this.stage.container().style.cursor = 'default'))
    node.on('click tap', (event) => {
      if (directCommand) {
        const swallow = shouldSwallowButtonNodeClick({
          directCommandEnabled: true,
          swallowNodeClickAction: schema.swallowNodeClickAction !== false,
        } as any)
        if (swallow) {
          event.cancelBubble = true
          event.evt?.stopPropagation?.()
        }
        void this.executeButtonCommand(schema.id)
        if (swallow) return
      }
      void this.dispatchNodeTrigger(schema.id, 'click')
    })
  }

  protected override getNodeView(schema: BoardNode): BoardNode {
    return this.runtimeViews.get(schema.id) ?? schema
  }

  protected override onContainerResize() {
    const { width, height } = this.documentShell.settings.canvasState
    this.fitToContainer(width, height)
  }

  private bindTransport() {
    if (!this.transport) return
    this.transportDisposers.push(
      this.transport.onSnapshots((snapshots) => this.pushSnapshots(snapshots)),
      this.transport.onConnectionStateChange((state) => {
        this.tagRuntime.setConnectionState(state)
        const snapshots = Object.values(this.tagRuntime.getAllSnapshots()) as TagSnapshot[]
        this.tagRuntime.setSnapshots(
          snapshots.map((snapshot) => ({ ...snapshot, connectionState: state })),
        )
        this.callbacks.onConnectionStateChange?.(state)
        for (const nodeId of this.runtimeViews.keys()) {
          this.applyRuntimeProps(nodeId, {
            runtimeContext: { previewRuntime: { transportState: state } },
          })
        }
        this.markAllBindingsDirty()
        this.scheduleFlush()
      }),
      this.transport.onError((error) => this.callbacks.onRuntimeError?.(error)),
    )
  }

  private cacheStaticNodes() {
    if (this.schemaMap.size < 1000) return
    for (const [id, schema] of this.schemaMap) {
      const bindings = normalizeDataBindings(schema.dataBinding)
      if (bindings.length || UNCACHED_COMPONENTS.has(schema.component)) continue
      this.konvaNodeMap.get(id)?.cache({ pixelRatio: 1 })
    }
  }

  private refreshNodeCache(nodeId: string) {
    if (this.schemaMap.size < 1000) return
    const schema = this.schemaMap.get(nodeId)
    const node = this.konvaNodeMap.get(nodeId)
    if (!schema || !node) return

    node.clearCache()
    if (!normalizeDataBindings(schema.dataBinding).length && !UNCACHED_COMPONENTS.has(schema.component)) {
      node.cache({ pixelRatio: 1 })
    }
  }

  private compileBindings() {
    for (const [id, schema] of this.schemaMap) {
      const bindings = normalizeDataBindings(schema.dataBinding) as DataBindingRule[]
      const kind: BindingTarget['kind'] = isDomComponent(schema.component) ? 'dom' : 'konva'

      for (const rule of bindings) {
        if (!rule.enabled) continue
        const compiled = compileBinding(id, rule, this.bindingContextMap.get(id) ?? {})
        const target = { kind, compiled, rule }
        for (const tagId of compiled.deps) {
          const list = this.bindingIndex.get(tagId) ?? []
          list.push(target)
          this.bindingIndex.set(tagId, list)
        }
      }
    }
  }

  private scheduleFlush() {
    if (this.runtimeDestroyed || !this.dirtyTargets.size || this.rafId !== null) return
    this.rafId = requestAnimationFrame(() => this.flushTelemetry())
  }

  private flushTelemetry() {
    this.rafId = null
    const konvaUpdates = new Map<CanvasNode, Partial<BoardNode>>()
    const domUpdates = new Map<string, Record<string, any>>()

    for (const target of this.dirtyTargets) {
      const { compiled, rule } = target
      const snapshot = this.tagRuntime.getSnapshot(compiled.deps[0]) as TagSnapshot | null
      const view = this.runtimeViews.get(compiled.nodeId)
      if (!view) continue
      const literalValue = compiled.targetProp === 'value'
        ? getPath(view.bindingValues, 'value') ?? rule.fallbackValue
        : getPath(view, compiled.targetProp)
      const nextValue = compiled.evaluate(
        (tagId) => this.tagRuntime.getSnapshot(tagId)?.value,
        literalValue,
      )
      const output: BindingOutput = {
        value: nextValue,
        statusText: compiled.targetProp === 'value' ? getBindingStatusText(snapshot) : '',
      }
      const outputKey = `${compiled.nodeId}:${compiled.ruleId}`
      const previous = this.lastOutputs.get(outputKey)

      if (previous && isSameBindingValue(previous, output)) {
        this.updateBindingSnapshotOnly(compiled.nodeId, rule, snapshot)
        continue
      }
      this.lastOutputs.set(outputKey, output)

      if (target.kind === 'konva') {
        const node = this.konvaNodeMap.get(compiled.nodeId)
        if (!node) continue
        let props = konvaUpdates.get(node)
        if (!props) {
          props = {}
          konvaUpdates.set(node, props)
        }
        this.appendBindingProps(props, rule, nextValue, snapshot)
      } else {
        let props = domUpdates.get(compiled.nodeId)
        if (!props) {
          props = {}
          domUpdates.set(compiled.nodeId, props)
        }
        this.appendBindingProps(props, rule, nextValue, snapshot)
      }
    }
    this.dirtyTargets.clear()

    for (const [node, props] of konvaUpdates) {
      this.applyRuntimeProps(node.id(), props)
    }
    for (const [nodeId, props] of domUpdates) {
      this.applyRuntimeProps(nodeId, props)
    }
    if (domUpdates.size > 0) {
      this.callbacks.onDomTelemetry?.(domUpdates)
    }
    if (konvaUpdates.size > 0 || domUpdates.size > 0) this.requestDraw()
  }

  private updateBindingSnapshotOnly(
    nodeId: string,
    rule: DataBindingRule,
    snapshot: TagSnapshot | null,
  ) {
    const current = this.runtimeViews.get(nodeId)
    if (!current) return
    const props: Partial<BoardNode> = {}
    this.appendBindingSnapshot(props, rule, snapshot)
    this.runtimeViews.set(nodeId, mergeBoardNodeView(current, props))

    const schema = this.schemaMap.get(nodeId)
    const node = this.konvaNodeMap.get(nodeId)
    if (schema && node && !node.isCached() && !UNCACHED_COMPONENTS.has(schema.component)) {
      node.cache({ pixelRatio: 1 })
    }
  }

  private appendBindingSnapshot(
    props: Partial<BoardNode>,
    rule: DataBindingRule,
    snapshot: TagSnapshot | null,
  ) {
    const snapshots = typeof props.bindingSnapshots === 'object' && props.bindingSnapshots
      ? props.bindingSnapshots
      : {}
    props.bindingSnapshots = { ...snapshots, [rule.property]: snapshot }
  }

  private appendBindingProps(
    props: Partial<BoardNode>,
    rule: DataBindingRule,
    value: unknown,
    snapshot: TagSnapshot | null,
  ) {
    this.appendBindingSnapshot(props, rule, snapshot)

    if (rule.property === 'value') {
      const values = typeof props.bindingValues === 'object' && props.bindingValues
        ? props.bindingValues
        : {}
      props.bindingValues = { ...values, value }
    } else {
      setPath(props, rule.property, value)
    }
  }

  private applyRuntimeProps(nodeId: string, props: Partial<BoardNode>) {
    const current = this.runtimeViews.get(nodeId)
    if (!current) return
    this.runtimeViews.set(nodeId, mergeBoardNodeView(current, props))

    const node = this.konvaNodeMap.get(nodeId)
    if (node) updateKonvaNode(node, props, current)
    this.refreshNodeCache(nodeId)
    if (isDomComponent(current.component)) this.emitDomWidget(nodeId)
    this.requestDraw()
  }

  private async executeButtonCommand(nodeId: string) {
    const schema = this.runtimeViews.get(nodeId)
    if (!schema || this.commandPending.has(nodeId)) return null
    const binding = Array.isArray(schema.dataBinding)
      ? schema.dataBinding.find((rule) => rule.property === 'value')
      : null
    const snapshot = binding ? getPath(schema.bindingSnapshots, binding.property) : null
    const visualState = resolveSnapshotVisualState({ snapshot } as any)
    if (visualState.isOffline) return null

    const currentValue = getPath(schema.bindingValues, 'value') ?? binding?.fallbackValue ?? false
    const tagId = this.getValueTagId(schema)
    const payload = createButtonCommandPayload({
      currentValue,
      commandValueMode: schema.commandValueMode,
      commandValueKey: schema.commandValueKey,
      tagId,
    }) as Record<string, unknown>

    return this.executeNodeCommand(nodeId, {
      topic: String(schema.commandTopic ?? '').trim(),
      payload,
      tagId,
      value: payload[String(schema.commandValueKey ?? '').trim() || 'value'],
      source: 'arc-button',
    })
  }

  private async executeNodeCommand(
    nodeId: string,
    command: {
      topic: string
      payload: Record<string, unknown>
      tagId: string
      value: unknown
      source: string
    },
  ) {
    if (!command.topic || !this.commandGateway || this.commandPending.has(nodeId)) {
      return { ok: false, code: 'unconfigured', message: 'command gateway or topic is required' }
    }

    this.commandPending.add(nodeId)
    this.setCommandFeedback(nodeId, createCommandFeedback({ state: 'sending' }))
    try {
      const result = await this.executeCommand({ topic: command.topic, payload: command.payload })
      this.setCommandFeedback(
        nodeId,
        createCommandFeedbackFromResult(result, {
          successMessage: '命令已发送',
          errorMessage: '命令发送失败',
        }),
      )
      this.callbacks.onCommandResult?.({
        source: command.source,
        topic: command.topic,
        tagId: command.tagId,
        value: command.value,
        result,
      })
      if (result.ok && command.tagId) {
        this.syncCommandSnapshot(command.tagId, command.value)
      }
      return result
    } catch (error) {
      const result = {
        ok: false,
        message: error instanceof Error ? error.message : '命令发送失败',
      }
      this.setCommandFeedback(nodeId, createCommandFeedback({ state: 'error', message: result.message }))
      this.callbacks.onCommandResult?.({
        source: command.source,
        topic: command.topic,
        tagId: command.tagId,
        value: command.value,
        result,
      })
      return result
    } finally {
      this.commandPending.delete(nodeId)
    }
  }

  private async executeCommand(command: { topic: string; payload: Record<string, unknown> }) {
    if (!this.commandGateway) {
      return { ok: false, code: 'unconfigured', message: 'command gateway is required' }
    }
    return this.commandGateway.execute({
      ...command,
      screenId: this.documentShell.meta.screenId,
      timestamp: new Date().toISOString(),
    })
  }

  private syncCommandSnapshot(tagId: string, value: unknown) {
    const timestamp = new Date().toISOString()
    this.pushSnapshots([
      {
        tagId,
        value,
        quality: 'good',
        timestamp,
        sourceTimestamp: timestamp,
        connectionState: this.tagRuntime.getConnectionState(),
        error: '',
        sequence: null,
      },
    ])
  }

  private reportActionCommandResult(nodeId: string, action: NodeAction, result: ActionResult) {
    const payload = action.commandPayload ?? {}
    const tagId = typeof payload.tagId === 'string' ? payload.tagId : ''
    this.callbacks.onCommandResult?.({
      source: nodeId,
      topic: action.commandTopic ?? '',
      tagId,
      value: payload.value,
      result,
    })
    if (result.ok && tagId && 'value' in payload) {
      this.syncCommandSnapshot(tagId, payload.value)
    }
  }

  private setCommandFeedback(nodeId: string, feedback: unknown) {
    this.applyRuntimeProps(nodeId, { commandFeedback: feedback })
  }

  private getValueTagId(schema: BoardNode) {
    if (!Array.isArray(schema.dataBinding)) return ''
    const binding = schema.dataBinding.find((rule) => rule.property === 'value')
    return binding?.tagId?.trim() ?? ''
  }

  private isDirectButtonCommandEnabled(schema: BoardNode) {
    return (
      schema.component === 'arc-button' &&
      schema.directCommandEnabled !== false &&
      typeof schema.commandTopic === 'string' &&
      Boolean(schema.commandTopic.trim()) &&
      this.commandGateway !== null
    )
  }

  private getClickActions(schema: BoardNode): NodeAction[] {
    const events = getNodeEventsForTrigger(schema, 'click') as NodeEvent[]
    return events.flatMap((event) => {
      const actions = getNodeActionsByIds(schema.actions, event.actionIds) as Array<
        NodeAction | null
      >
      return actions.filter((action): action is NodeAction => action !== null)
    })
  }

  private markAllBindingsDirty() {
    for (const targets of this.bindingIndex.values()) {
      targets.forEach((target) => this.dirtyTargets.add(target))
    }
  }

  private isSnapshotChanged(before: TagSnapshot, next: TagSnapshot) {
    return (
      !Object.is(before.value, next.value) ||
      before.quality !== next.quality ||
      before.timestamp !== next.timestamp ||
      before.sourceTimestamp !== next.sourceTimestamp ||
      before.connectionState !== next.connectionState ||
      before.sequence !== next.sequence ||
      before.error !== next.error
    )
  }

  private cancelFlush() {
    if (this.rafId !== null) {
      globalThis.cancelAnimationFrame?.(this.rafId)
      this.rafId = null
    }
    this.dirtyTargets.clear()
  }

  public override destroy() {
    if (this.runtimeDestroyed) return
    this.runtimeDestroyed = true
    this.transportDisposers.forEach((dispose) => dispose())
    this.transportDisposers = []
    if (this.transport) {
      this.transport.unsubscribe(this.transport.getSubscribedTagIds())
      this.transport.disconnect()
    }
    this.cancelFlush()
    this.bindingIndex.clear()
    this.lastOutputs.clear()
    this.runtimeViews.clear()
    this.commandPending.clear()
    this.tagRuntime.clearAll()
    super.destroy()
  }
}
