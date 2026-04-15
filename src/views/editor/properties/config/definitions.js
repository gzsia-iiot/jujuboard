export const EDITOR_TYPES = {
  NUMBER: 'number',
  TEXT: 'text',
  COLOR: 'color',
  SLIDER: 'slider',
  SWITCH: 'switch',
  SELECT: 'select',
}

// 画布属性配置
export const getCanvasConfig = () => [
  {
    title: '画布尺寸',
    items: [
      { label: '宽度', key: 'canvasState.width', type: EDITOR_TYPES.NUMBER, min: 100 },
      { label: '高度', key: 'canvasState.height', type: EDITOR_TYPES.NUMBER, min: 100 },
    ],
  },
  {
    title: '全局样式',
    items: [
      { label: '背景颜色', key: 'themeSettings.canvasBackground', type: EDITOR_TYPES.COLOR },
      { label: '显示网格', key: 'canvasState.showGrid', type: EDITOR_TYPES.SWITCH },
      { label: '显示标尺', key: 'canvasState.showRulers', type: EDITOR_TYPES.SWITCH },
    ],
  },
]

// 节点通用属性
const commonProps = [
  {
    title: '布局',
    items: [
      { label: 'X 坐标', key: 'x', type: EDITOR_TYPES.NUMBER },
      { label: 'Y 坐标', key: 'y', type: EDITOR_TYPES.NUMBER },
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '旋转', key: 'rotation', type: EDITOR_TYPES.NUMBER },
    ],
  },
  {
    title: '基础外观',
    items: [
      { label: '不透明度', key: 'opacity', type: EDITOR_TYPES.SLIDER, min: 0, max: 1, step: 0.01 },
      { label: '可见性', key: 'properties.visible', type: EDITOR_TYPES.SWITCH },
    ],
  },
]

// 形状属性
const shapeProps = [
  {
    title: '填充与描边',
    items: [
      { label: '填充颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '描边颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '描边宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '圆角', key: 'cornerRadius', type: EDITOR_TYPES.NUMBER, min: 0 },
    ],
  },
]

// 文本属性
const textProps = [
  {
    title: '文本样式',
    items: [
      { label: '内容', key: 'text', type: EDITOR_TYPES.TEXT },
      { label: '字号', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 12 },
      { label: '颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
    ],
  },
]

export const getNodeConfig = (node) => {
  if (!node) return []

  let config = [...commonProps]

  // 根据组件类型添加特定属性
  // 注意：这里假设组件名是 konva-rect 等，根据实际项目可能需要调整
  if (
    ['konva-rect', 'konva-circle', 'konva-star', 'konva-regular-polygon'].includes(node.component)
  ) {
    config = [...config, ...shapeProps]
  } else if (node.component === 'konva-text') {
    config = [...config, ...textProps]
  }

  return config
}
