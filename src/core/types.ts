import type { ScreenParams } from './actions/screenParams.ts'

export interface ViewportState {
  x: number
  y: number
  scale: number
}

export interface CanvasRect {
  x: number
  y: number
  width: number
  height: number
}

export type BindingValueType = 'text' | 'number' | 'boolean' | 'color' | (string & {})
export type BindingMode = 'direct' | 'map' | 'range' | 'expression'

export interface BindingRange {
  min?: number
  max?: number
  value: unknown
}

export interface DataBindingRule {
  id: string
  property: string
  tagId?: string
  fallbackValue?: unknown
  enabled: boolean
  valueType: BindingValueType
  mode?: BindingMode
  decimals?: number
  format?: string
  valueMap?: Record<string, unknown>
  ranges?: BindingRange[]
  expression?: string
}

/** 目前只有点击，新的触发方式加在这里。 */
export type EventTrigger = 'click'

export interface NodeEvent {
  id: string
  trigger: EventTrigger
  enabled: boolean
  /** 依次执行，某一步取消或失败就停止。 */
  steps: NodeAction[]
}

interface ActionBase {
  id: string
  enabled: boolean
}

export interface OpenModalAction extends ActionBase {
  type: 'open-modal'
  targetNodeId: string
  /** 传给弹窗中画面的参数，弹窗来源为外部地址时不使用。 */
  params?: ScreenParams
}

export interface NavigateScreenAction extends ActionBase {
  type: 'navigate-screen'
  targetScreenId: string
  params?: ScreenParams
}

/** 数值增减。增加时必须设置上限，减少时必须设置下限，否则不下发。 */
export interface ValueAdjustment {
  /** 每次的变化量，负数为减少。 */
  step: number
  min?: number
  max?: number
}

export type CommandValue = boolean | number | string

export interface SendCommandAction extends ActionBase {
  type: 'send-command'
  /** 要写入的 Tag，可以包含模板变量。 */
  tagId: string
  /** 要写入的值，切换和增减时不使用。没有填写时不下发。 */
  value?: CommandValue
  /** 写入当前状态的相反值。 */
  toggle?: boolean
  /** 写入当前值增减后的结果。不能与 toggle 同时使用。 */
  adjust?: ValueAdjustment
  /** 默认等待回读；false 用于会自动复位的脉冲命令，后端接收后即结束。 */
  waitReadback?: boolean
  /** 随命令发给后端的其他字段，不能包含 tagId 和 value。 */
  extraPayload?: Record<string, unknown>
}

/** 各类型的名称、校验和执行方法见 actions/actions.ts。 */
export type NodeAction = OpenModalAction | NavigateScreenAction | SendCommandAction
export type ActionType = NodeAction['type']

export interface NodeProperties {
  visible: boolean
  [key: string]: unknown
}

export interface ConnectorLink {
  nodeId: string
  portId: string
  /** 连到另一根管道上时，连接点在它全长中的比例，0 为起点，1 为终点。 */
  position?: number
}

export interface BoardNode {
  id: string
  name: string
  component: string
  x: number
  y: number
  width?: number
  height?: number
  radius?: number
  scaleX?: number
  scaleY?: number
  rotation?: number
  opacity?: number
  fill?: string
  stroke?: string
  strokeWidth?: number
  text?: string
  fontSize?: number
  points?: number[]
  /** 线条两端连接的设备接口。 */
  startLink?: ConnectorLink
  endLink?: ConnectorLink
  /** 根据两端的位置自动生成拐点。手动调整拐点后关闭。 */
  autoRoute?: boolean
  locked?: boolean
  groupId?: string
  properties: NodeProperties
  dataBinding?: DataBindingRule[]
  events?: NodeEvent[]
  animates?: unknown[]
  children?: BoardNode[]
  contextVars?: Record<string, string>
  [key: string]: unknown
}

export interface DocumentMeta {
  screenId: string
  title: string
}

export interface CanvasState {
  width: number
  height: number
  showGrid: boolean
  showRulers: boolean
  snapToGrid: boolean
  showCanvasInfo: boolean
}

export type CanvasBackgroundImageFit = 'cover' | 'contain' | 'repeat' | 'none'

export interface ThemeSettings {
  canvasBackground: string
  canvasBackgroundImage: string
  canvasBackgroundImageFit: CanvasBackgroundImageFit
  defaultFill: string
  defaultStroke: string
  defaultStrokeWidth: number
}

export interface BoardSettings {
  canvasState: CanvasState
  themeSettings: ThemeSettings
}

export interface BoardDocument {
  version: number
  meta: DocumentMeta
  nodes: BoardNode[]
  settings: BoardSettings
}

export interface LayerItem {
  id: string
  name: string
  component: string
  visible: boolean
  locked: boolean
  parentId: string | null
  groupId?: string
}

export interface DomWidgetTransform {
  x: number
  y: number
  scaleX: number
  scaleY: number
  rotation: number
}

export interface DomWidgetSnapshot {
  schema: BoardNode
  transform: DomWidgetTransform
  visible: boolean
  opacity: number
  interactive: boolean
  zIndex: number
}

export interface TagSnapshot {
  /** 收到了值但无法使用的原因，由绑定引擎标记。 */
  valueIssue?: '无效值' | '无匹配'
  tagId: string
  value: unknown
  quality: string
  timestamp: string
  sourceTimestamp: string
  connectionState: string
  error: string
  sequence: number | null
}

export interface ActionResult {
  ok: boolean
  message?: string
  code?: string
  ackId?: string
  timestamp?: string
  [key: string]: unknown
}

export interface RuntimeTransport {
  connect: () => Promise<unknown>
  disconnect: () => unknown
  subscribe: (tagIds: string[]) => Promise<unknown>
  unsubscribe: (tagIds: string[]) => unknown
  onSnapshots: (listener: (snapshots: TagSnapshot[]) => void) => () => void
  onConnectionStateChange: (listener: (state: string) => void) => () => void
  onError: (listener: (error: Error) => void) => () => void
  /** 收不到数据的原因，用于提示操作员；恢复正常时为空字符串。 */
  onProblemChange: (listener: (problem: string) => void) => () => void
  getSubscribedTagIds: () => string[]
  getConnectionState: () => string
}

export interface CommandConfirmRequest {
  nodeId: string
  nodeName: string
  tagId: string
  value: unknown
  /** 切换和增减命令依据的当前值。 */
  current?: unknown
}

/** 命令的回读结论。超时后仍可能补报一次 confirmed。 */
export interface CommandReadback {
  nodeId: string
  tagId: string
  expected: unknown
  actual: unknown
  status: 'confirmed' | 'timeout'
}

export interface CommandGateway {
  execute: (command: {
    topic: string
    payload: Record<string, unknown>
    screenId?: string
    timestamp?: string
  }) => Promise<ActionResult>
}

export interface BaseCanvasOptions {
  autoResize?: boolean
  minScale?: number
  maxScale?: number
}

export interface BaseCallbacks {
  onViewportChange?: (viewport: ViewportState) => void
  onDomWidgetsChange?: (widgets: BoardNode[]) => void
  onDomWidgetChange?: (widget: DomWidgetSnapshot) => void
  onDomWidgetRemove?: (id: string) => void
}
