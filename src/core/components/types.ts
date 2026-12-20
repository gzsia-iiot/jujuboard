import type { NodeRenderer } from '../Node.ts'
import type { BindingValueType, BoardNode } from '../types.ts'
import type { EditorType } from './propertyGroups.ts'

export interface BindableProp {
  key: string
  label: string
  valueType: BindingValueType
  /** 新建绑定时默认的空值回退。 */
  fallbackValue?: unknown
}

export interface PropertyItem {
  label: string
  key: string
  type: EditorType
  min?: number
  max?: number
  step?: number
  placeholder?: string
  options?: Array<{ label: string; value: unknown }>
  /** 画面选择：选中的画面会嵌入当前画面，不能选当前画面，也不支持变量。 */
  nested?: boolean
  /** 节点没有该属性时显示的值，应与运行时的默认行为一致。 */
  defaultValue?: unknown
}

export interface PropertyGroup {
  title: string
  items: PropertyItem[]
}

/** 素材面板条目。 */
export interface ElementPreset {
  id: string
  name: string
  category: string
  /** 素材面板中的图标，没有时按 previewType 用样式绘制。 */
  icon?: string
  previewType?: string
  /** 新建图元的初始属性，只有这部分会保存到画面中。 */
  props: Record<string, unknown>
}

export interface PaletteElement extends ElementPreset {
  component: string
}

/** 由 CanvasDomHost 渲染的 Vue 组件，新增类型时需要在那里提供实现。 */
export type DomWidgetKind = 'iframe' | 'numeric-input'

/** 一个组件的全部静态信息，新增组件只需增加一份定义。 */
export interface ComponentDefinition {
  component: string
  /** Konva 渲染器。设置 domWidget 时画布中只放透明代理矩形。 */
  renderer?: NodeRenderer
  domWidget?: DomWidgetKind
  /** 内容会自行变化（动画、异步图片）的组件设为 false，不做位图缓存。 */
  cacheable?: boolean
  bindableProps?: BindableProp[]
  /** 属性面板中的专有分组，通用的布局和外观由面板统一添加。 */
  properties?: PropertyGroup[] | ((node: Partial<BoardNode>) => PropertyGroup[])
  /** 素材没有指定填充颜色时，使用画布的默认填充；stroke 表示改用默认边框颜色。 */
  useThemeFill?: boolean | 'stroke'
  /** 素材没有指定描边颜色或宽度时，使用画布的默认边框。 */
  useThemeStroke?: boolean
  /** 可被“打开弹窗”动作选为目标。 */
  actionTarget?: 'modal'
  elements?: ElementPreset[]
}

export const createBindableProp = (
  key: string,
  label: string,
  valueType: BindingValueType = 'text',
): BindableProp => ({ key, label, valueType })
