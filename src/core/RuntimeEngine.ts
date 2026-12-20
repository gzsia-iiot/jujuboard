import Konva from 'konva'
import { normalizeDataBindings } from '../utils/propertyBindings.js'
import { runAction } from './actions/actions.ts'
import type { ActionContext } from './actions/actions.ts'
import { getTriggerSteps } from './actions/nodeEvents.ts'
import type { ScreenParams } from './actions/screenParams.ts'
import { BaseCanvas } from './BaseCanvas.ts'
import { isUnresolvedVariable, resolveBindingVariables } from './bindings/BindingCompiler.ts'
import {
  isCacheableComponent,
  isDomComponent,
  isModalComponent,
} from './components/registry.ts'
import { mergeBoardNodeView, updateKonvaNode } from './Node.ts'
import type { CanvasNode } from './Node.ts'
import { BindingEngine } from './runtime/BindingEngine.ts'
import { CommandService } from './runtime/CommandService.ts'
import type { CommandContext } from './runtime/CommandService.ts'
import {
  createActionCommand,
  createNumericCommand,
} from './runtime/nodeCommands.ts'
import type { CommandDraft } from './runtime/nodeCommands.ts'
import { setPath } from './runtime/objectPath.ts'
import { TagStore } from './runtime/TagStore.ts'
import type {
  ActionResult,
  BaseCallbacks,
  BaseCanvasOptions,
  BoardDocument,
  BoardNode,
  CommandConfirmRequest,
  CommandGateway,
  CommandReadback,
  EventTrigger,
  NodeAction,
  RuntimeTransport,
  SendCommandAction,
  TagSnapshot,
} from './types.ts'

/** 打开画面后等待首批数据的时间。 */
const FIRST_DATA_GRACE_MS = 5000
const CACHE_NODE_THRESHOLD = 1000
/** 显示给操作员的固定文字，可以包含模板变量。 */
const DISPLAY_TEXT_PROPS = ['text', 'label', 'title', 'modalTitle']

export interface RuntimeCallbacks extends BaseCallbacks {
  onActionTrigger?: (action: NodeAction, schema: BoardNode) => void
  /** 命令以外的动作没有执行成功。命令的结果见 onCommandResult。 */
  onActionFailure?: (action: NodeAction, result: ActionResult) => void
  onActionResults?: (results: ActionResult[]) => void
  onDomTelemetry?: (updates: Map<string, Record<string, any>>) => void
  onOpenModal?: (nodeId: string, params: ScreenParams) => void
  onNavigate?: (screenId: string, params: ScreenParams) => void
  /** 跳转前检查，返回不能跳转的原因，可以跳转时返回空字符串。等待期间留在当前画面。 */
  checkNavigation?: (screenId: string) => string | Promise<string>
  onCommandResult?: (entry: Record<string, unknown>) => void
  onConnectionStateChange?: (state: string) => void
  onRuntimeError?: (error: Error) => void
  /** 收不到数据的原因，恢复正常时为空字符串。 */
  onDataProblemChange?: (problem: string) => void
  /** 命令被网关接受后的回读结论，与 onCommandResult 分开上报。 */
  onCommandReadback?: (readback: CommandReadback) => void
  /** 命令下发前的人工确认；返回 false 时不下发。未提供时直接下发。 */
  confirmCommand?: (request: CommandConfirmRequest) => boolean | Promise<boolean>
}

export interface RuntimeEngineOptions extends BaseCanvasOptions {
  transport?: RuntimeTransport
  commandGateway?: CommandGateway
}

/**
 * 运行态编排层：接通数据源、绑定、命令和画布渲染。
 * 数据时效在 TagStore，绑定求值在 BindingEngine，命令生命周期在 CommandService。
 */
export class RuntimeEngine extends BaseCanvas {
  private callbacks: RuntimeCallbacks
  protected runtimeViews = new Map<string, BoardNode>()
  private tags = new TagStore()
  private bindings = new BindingEngine(this.tags, (nodeId) => this.runtimeViews.get(nodeId))
  private commands: CommandService
  private rafId: number | null = null
  private transport: RuntimeTransport | null
  private transportDisposers: Array<() => void> = []
  private runtimeDestroyed = false
  /** 换画面或销毁时递增，用于作废旧画面中未完成的动作。 */
  private documentSession = 0
  /** 正在读取跳转目标的画面，完成前不能再次跳转。 */
  private navigationSession: number | null = null
  private firstDataTimer: ReturnType<typeof setTimeout> | null = null

  constructor(
    container: HTMLDivElement,
    callbacks: RuntimeCallbacks = {},
    options: RuntimeEngineOptions = {},
  ) {
    super(container, callbacks, { minScale: 0.01, ...options })
    this.callbacks = callbacks
    this.transport = options.transport ?? null
    this.commands = new CommandService({
      tags: this.tags,
      gateway: options.commandGateway ?? null,
      getScreenId: () => this.documentShell.meta.screenId,
      confirm: callbacks.confirmCommand,
      onFeedback: (nodeId, commandFeedback) => this.applyRuntimeProps(nodeId, { commandFeedback }),
      onResult: ({ source, tagId, value }, result) =>
        this.callbacks.onCommandResult?.({ source, tagId, value, result }),
      onReadback: (readback) => this.callbacks.onCommandReadback?.(readback),
    })
    this.bindTransport()
  }

  protected override applyDocument(document: BoardDocument) {
    this.documentSession += 1
    // 鼠标可能正停在旧画面的按钮上，它被移除后不会再触发 mouseleave。
    this.stage.container().style.cursor = 'default'
    this.cancelFlush()
    this.commands.leaveScreen()
    this.bindings.clear()
    this.runtimeViews.clear()
    super.applyDocument(document)
    for (const [id, schema] of this.schemaMap) {
      this.runtimeViews.set(id, structuredClone(schema))
    }
    this.bindings.load(
      [...this.schemaMap.values()].map((schema) => ({
        schema,
        contextVars: this.bindingContextMap.get(schema.id) ?? {},
      })),
    )
    for (const id of this.schemaMap.keys()) this.resolveDisplayTexts(id)
    this.cacheStaticNodes()
    this.scheduleFlush()
    this.clearFirstDataTimer()
    this.firstDataTimer = setTimeout(() => {
      this.bindings.endFirstDataWait()
      this.scheduleFlush()
    }, FIRST_DATA_GRACE_MS)

    const { width, height } = this.documentShell.settings.canvasState
    // 窗口与画布比例不同时四周有空白，画布外的图元不能显示在那里，也不能点击。
    this.mainLayer.clip({ x: 0, y: 0, width, height })
    this.fitToContainer(width, height)
  }

  /** 画面中是否有图元需要实时数据。 */
  public hasBindings() {
    return this.bindings.getTagIds().length > 0
  }

  /** 画面用到但没有传入的变量。缺少时绑定没有数据，命令和跳转会被拒绝。 */
  public getMissingVariables() {
    const missing = new Set<string>()
    // 图元或它的父图元自己定义的变量，没有值也不是画面缺少参数。
    const isDeclared = (id: string | null, name: string): boolean =>
      id !== null &&
      (Object.hasOwn(this.schemaMap.get(id)?.contextVars ?? {}, name) ||
        isDeclared(this.parentIds.get(id) ?? null, name))
    const check = (text: string, ownerId: string | null) => {
      const context = this.getContext(ownerId)
      for (const [, name] of text.matchAll(/\$\{\s*(\$[^}.\s]+)/g)) {
        if (!context[name!] && !isDeclared(ownerId, name!)) missing.add(name!)
      }
    }
    for (const [id, schema] of this.schemaMap) {
      const { dataBinding, text, label, title } = schema
      check(JSON.stringify(schema.contextVars ?? {}), this.parentIds.get(id) ?? null)
      const used = JSON.stringify([
        dataBinding,
        getTriggerSteps(schema, 'click'),
        text,
        label,
        title,
      ])
      check(used, id)
    }
    return [...missing]
  }

  private resolveDisplayTexts(nodeId: string, params: ScreenParams = {}) {
    const schema = this.schemaMap.get(nodeId)
    if (!schema) return
    const contextVars = { ...this.bindingContextMap.get(nodeId), ...params }
    const props: Partial<BoardNode> = {}
    for (const key of DISPLAY_TEXT_PROPS) {
      const text = schema[key]
      if (typeof text === 'string' && isUnresolvedVariable(text)) {
        props[key] = resolveBindingVariables(text, contextVars)
      }
    }
    if (Object.keys(props).length) this.applyRuntimeProps(nodeId, props)
  }

  /** 禁止当前画面下发命令，传入空字符串恢复。用于来源不受信任的画面文档。 */
  public setCommandBlockReason(reason: string) {
    this.commands.setBlockReason(reason)
  }

  public async connectRuntime() {
    if (this.transport) {
      await this.transport.connect()
      await this.transport.subscribe([
        ...new Set([
          ...this.bindings.getTagIds().filter((tagId) => !isUnresolvedVariable(tagId)),
          ...this.getCommandTagIds(),
          ...this.commands.getTrackedTagIds(),
        ]),
      ])
      this.bindings.markAll()
      this.scheduleFlush()
    }
  }

  public disconnectRuntime() {
    if (this.transport) {
      this.transport.unsubscribe(this.transport.getSubscribedTagIds())
      this.transport.disconnect()
    }
    this.tags.clear()
    this.bindings.markAll()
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
        connectionState: this.tags.getConnectionState(),
        error: '',
        sequence: null,
      })),
    )
  }

  public pushSnapshots(snapshots: TagSnapshot[]) {
    this.bindings.markTags(this.tags.apply(snapshots))
    this.commands.checkReadbacks()
    this.scheduleFlush()
  }

  /** 执行图元在该触发方式下的所有事件，各事件互不影响。 */
  public async dispatchNodeTrigger(nodeId: string, trigger: EventTrigger) {
    const schema = this.schemaMap.get(nodeId)
    if (!schema) return []

    const session = this.documentSession
    const context = this.createActionContext(nodeId)
    const results: ActionResult[] = []
    for (const steps of getTriggerSteps(schema, trigger)) {
      const leaving = await this.runSteps(schema, steps, context, results)
      if (leaving || session !== this.documentSession) break
    }
    this.callbacks.onActionResults?.(results)
    return results
  }

  /** 依次执行一个事件的动作，某一步取消或失败就停止。返回是否正在离开画面。 */
  private async runSteps(
    schema: BoardNode,
    steps: NodeAction[],
    context: ActionContext,
    results: ActionResult[],
  ) {
    const session = this.documentSession
    for (const action of steps) {
      this.callbacks.onActionTrigger?.(action, schema)
      const result = await runAction(action, context)
      results.push(result)
      // 等待期间已经换了画面，结果与新画面无关。
      if (session !== this.documentSession) return false
      // 命令有自己的结果和反馈。
      if (!result.ok && action.type !== 'send-command') {
        this.callbacks.onActionFailure?.(action, result)
      }
      if (!result.ok) return false
      // 跳转之后的动作会落在即将离开的画面上，不再执行。
      if (action.type === 'navigate-screen') return true
    }
    return false
  }

  public updateNodeProperty(nodeId: string, property: string, value: unknown) {
    if (!this.runtimeViews.has(nodeId)) return false
    const props: Partial<BoardNode> = {}
    setPath(props, property, value)
    this.applyRuntimeProps(nodeId, props)
    return true
  }

  public async commitNumericInput(
    nodeId: string,
    rawValue: unknown,
  ): Promise<ActionResult | null> {
    const view = this.runtimeViews.get(nodeId)
    if (!view || this.commands.isPending(nodeId)) return null
    return this.executeDraft(nodeId, createNumericCommand(view, rawValue))
  }

  protected onNodeCreated(node: CanvasNode, schema: BoardNode) {
    node.draggable(false)
    // 弹窗只在打开后显示，不能挡住下面的图元。listening 还决定 DOM 控件能否交互，不能关闭。
    if (isModalComponent(schema.component) && node instanceof Konva.Shape) node.hitFunc(() => {})
    if (isDomComponent(schema.component)) return

    const owner = this.getClickOwner(schema.id)
    if (!owner) {
      // 说明文字、装饰图形不响应点击，也不能挡住下面的图元。
      node.listening(false)
      return
    }
    node.on('mouseenter', () => (this.stage.container().style.cursor = 'pointer'))
    node.on('mouseleave', () => (this.stage.container().style.cursor = 'default'))
    node.on('click tap', ({ evt }) => {
      // Konva 的 click 也包含中键和右键，触摸事件没有 button。
      if ((evt as MouseEvent | undefined)?.button) return
      void this.dispatchNodeTrigger(owner.id, 'click')
    })
  }

  /** 响应点击的图元：自己没有配置时，由最近的父图元响应。 */
  private getClickOwner(nodeId: string): BoardNode | null {
    let id: string | undefined = nodeId
    while (id !== undefined) {
      const schema = this.schemaMap.get(id)
      if (schema && !isDomComponent(schema.component) && getTriggerSteps(schema, 'click').length) {
        return schema
      }
      id = this.parentIds.get(id)
    }
    return null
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
        this.tags.setConnectionState(state)
        this.callbacks.onConnectionStateChange?.(state)
        for (const nodeId of this.runtimeViews.keys()) {
          this.applyRuntimeProps(nodeId, {
            runtimeContext: { previewRuntime: { transportState: state } },
          })
        }
        this.bindings.markAll()
        this.commands.checkReadbacks()
        this.scheduleFlush()
      }),
      this.transport.onError((error) => this.callbacks.onRuntimeError?.(error)),
      this.transport.onProblemChange((problem) => this.callbacks.onDataProblemChange?.(problem)),
    )
  }

  // 动作写入的 Tag 不一定有图元绑定，也要订阅，否则收不到回读。
  private getCommandTagIds() {
    if (!this.commands.isConfigured) return []
    const tagIds: string[] = []
    for (const [nodeId, schema] of this.schemaMap) {
      const candidates = getTriggerSteps(schema, 'click')
        .flat()
        .filter((action) => action.type === 'send-command')
        .map((action) => createActionCommand(nodeId, action).tagId)

      const contextVars = this.bindingContextMap.get(nodeId) ?? {}
      for (const candidate of candidates) {
        const tagId = resolveBindingVariables(candidate, contextVars)
        if (tagId && !isUnresolvedVariable(tagId)) tagIds.push(tagId)
      }
    }
    return tagIds
  }

  private getCommandContext(
    nodeId: string,
    settings?: BoardNode | SendCommandAction,
  ): CommandContext {
    const schema = this.schemaMap.get(nodeId)
    return {
      nodeId,
      nodeName: schema?.name ?? '',
      contextVars: this.bindingContextMap.get(nodeId) ?? {},
      waitReadback: settings?.waitReadback !== false,
    }
  }

  private async executeDraft(nodeId: string, draft: CommandDraft): Promise<ActionResult> {
    if ('error' in draft) {
      this.commands.reject(nodeId, draft.error)
      return draft.error
    }
    return this.commands.execute(
      draft.command,
      this.getCommandContext(nodeId, this.schemaMap.get(nodeId)),
    )
  }

  private createActionContext(nodeId: string): ActionContext {
    const contextVars = this.bindingContextMap.get(nodeId) ?? {}
    const session = this.documentSession
    return {
      resolve: (text) => {
        const resolved = resolveBindingVariables(text, contextVars).trim()
        return isUnresolvedVariable(resolved) ? null : resolved
      },
      isModal: (targetId) => {
        return isModalComponent(this.schemaMap.get(targetId)?.component ?? '')
      },
      openModal: (targetId, params) => {
        this.resolveDisplayTexts(targetId, params)
        this.callbacks.onOpenModal?.(targetId, params)
      },
      checkNavigation: async (screenId) => {
        if (this.navigationSession === session) return '正在打开画面，请稍候'
        this.navigationSession = session
        try {
          return (await this.callbacks.checkNavigation?.(screenId)) ?? ''
        } finally {
          if (this.navigationSession === session) this.navigationSession = null
        }
      },
      navigate: (screenId, params) => {
        if (session === this.documentSession) this.callbacks.onNavigate?.(screenId, params)
      },
      sendCommand: (action) =>
        this.commands.execute(
          createActionCommand(nodeId, action),
          this.getCommandContext(nodeId, action),
        ),
    }
  }

  private isNodeCacheEnabled() {
    return this.schemaMap.size >= CACHE_NODE_THRESHOLD
  }

  private cacheStaticNodes() {
    if (!this.isNodeCacheEnabled()) return
    for (const [id, schema] of this.schemaMap) {
      const bindings = normalizeDataBindings(schema.dataBinding)
      if (bindings.length || !isCacheableComponent(schema.component)) continue
      this.konvaNodeMap.get(id)?.cache({ pixelRatio: 1 })
    }
  }

  private refreshNodeCache(nodeId: string) {
    const schema = this.schemaMap.get(nodeId)
    const node = this.konvaNodeMap.get(nodeId)
    if (!schema || !node) return

    // Konva 不会因属性变化自动失效缓存，节点更新后必须清除，否则画面停留在旧值。
    if (node.isCached()) node.clearCache()
    if (!this.isNodeCacheEnabled()) return
    if (!normalizeDataBindings(schema.dataBinding).length && isCacheableComponent(schema.component)) {
      node.cache({ pixelRatio: 1 })
    }
  }

  private scheduleFlush() {
    if (this.runtimeDestroyed || !this.bindings.hasPending() || this.rafId !== null) return
    this.rafId = requestAnimationFrame(() => this.flushBindings())
  }

  private flushBindings() {
    this.rafId = null
    const domUpdates = new Map<string, Record<string, any>>()
    for (const { nodeId, props, outputChanged } of this.bindings.flush()) {
      if (!outputChanged) {
        this.updateViewOnly(nodeId, props)
        continue
      }
      this.applyRuntimeProps(nodeId, props)
      if (isDomComponent(this.schemaMap.get(nodeId)?.component ?? '')) domUpdates.set(nodeId, props)
    }
    if (domUpdates.size > 0) this.callbacks.onDomTelemetry?.(domUpdates)
  }

  private updateViewOnly(nodeId: string, props: Partial<BoardNode>) {
    const current = this.runtimeViews.get(nodeId)
    if (!current) return
    this.runtimeViews.set(nodeId, mergeBoardNodeView(current, props))

    // 大画面中输出稳定下来的节点才缓存。
    const node = this.konvaNodeMap.get(nodeId)
    if (
      this.isNodeCacheEnabled() &&
      node &&
      !node.isCached() &&
      // 隐藏的图元没有可缓存的内容。
      node.visible() &&
      isCacheableComponent(current.component)
    ) {
      node.cache({ pixelRatio: 1 })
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

  private clearFirstDataTimer() {
    if (this.firstDataTimer !== null) clearTimeout(this.firstDataTimer)
    this.firstDataTimer = null
  }

  private cancelFlush() {
    if (this.rafId === null) return
    globalThis.cancelAnimationFrame?.(this.rafId)
    this.rafId = null
  }

  public override destroy() {
    if (this.runtimeDestroyed) return
    this.runtimeDestroyed = true
    this.documentSession += 1
    this.clearFirstDataTimer()
    this.commands.reset()
    this.transportDisposers.forEach((dispose) => dispose())
    this.transportDisposers = []
    if (this.transport) {
      this.transport.unsubscribe(this.transport.getSubscribedTagIds())
      this.transport.disconnect()
    }
    this.cancelFlush()
    this.bindings.clear()
    this.runtimeViews.clear()
    this.tags.clear()
    super.destroy()
  }
}
