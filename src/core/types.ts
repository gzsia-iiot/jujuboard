export type NodeType = 'rect' | 'circle' | 'text' | 'dom-iframe' | 'dom-echarts' | 'dom-vue'

export interface ViewportState {
  x: number
  y: number
  scale: number
}

export interface BindingRule {
  pointId: string
  prop: string // Konva 属性如 'text'/'fill'，或 DOM 组件数据字段如 'value'/'seriesData'
  ruleType: 'raw' | 'template' | 'threshold'
  template?: string
  thresholds?: Array<{ min: number; value: any }>
}

export interface NodeAction {
  type: 'openModal' | 'navigate' | 'sendCommand'
  payload: Record<string, any>
}

export interface NodeSchema {
  id: string
  name: string
  type: NodeType
  x: number
  y: number
  width?: number
  height?: number
  radius?: number
  scaleX?: number
  scaleY?: number
  rotation?: number
  fill?: string
  text?: string
  fontSize?: number
  visible?: boolean
  // DOM 组件专属配置（如 iframe url、echarts option、vue 组件名与 props）
  domProps?: Record<string, any>
  // 运行态测点绑定与点击事件
  bindings?: BindingRule[]
  events?: { onClick?: NodeAction }
}

export interface CanvasSchema {
  width: number
  height: number
  backgroundColor?: string
  nodes: NodeSchema[]
}

export interface LayerItem {
  id: string
  name: string
  type: NodeType
  visible: boolean
}

export interface BaseCallbacks {
  onViewportChange?: (vp: ViewportState) => void
  onDomWidgetsChange?: (widgets: NodeSchema[]) => void
}
