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

export interface DataBindingInput {
  tagId: string
  fallbackValue?: unknown
  enabled?: boolean
  valueType?: BindingValueType
}

export interface NodeEvent {
  id: string
  trigger: string
  enabled: boolean
  actionIds: string[]
}

export interface NodeAction {
  id: string
  type: 'open-modal' | 'navigate-screen' | 'send-command' | 'control-pipeline' | (string & {})
  enabled: boolean
  targetNodeId?: string
  targetScreenId?: string
  commandTopic?: string
  commandPayload?: Record<string, unknown>
  flowEnabled?: boolean
  [key: string]: unknown
}

export interface NodeProperties {
  visible: boolean
  [key: string]: unknown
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
  locked?: boolean
  groupId?: string
  properties: NodeProperties
  dataBinding?: DataBindingRule[] | DataBindingInput
  events?: NodeEvent[]
  actions?: NodeAction[]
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
  getSubscribedTagIds: () => string[]
  getConnectionState: () => string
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
