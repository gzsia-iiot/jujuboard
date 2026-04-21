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
      { label: '默认填充', key: 'themeSettings.defaultFill', type: EDITOR_TYPES.COLOR },
      { label: '默认边框', key: 'themeSettings.defaultStroke', type: EDITOR_TYPES.COLOR },
      {
        label: '默认边框宽度',
        key: 'themeSettings.defaultStrokeWidth',
        type: EDITOR_TYPES.NUMBER,
        min: 0,
      },
      { label: '显示网格', key: 'canvasState.showGrid', type: EDITOR_TYPES.SWITCH },
      { label: '显示标尺', key: 'canvasState.showRulers', type: EDITOR_TYPES.SWITCH },
    ],
  },
]

const connectorSizeProps = [
  {
    title: '尺寸',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 0 },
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

const rectSizeProps = [
  {
    title: '尺寸',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 1 },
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

const shapePropsWithoutCornerRadius = shapeProps.map((group) => ({
  ...group,
  items: group.items.filter((item) => item.key !== 'cornerRadius'),
}))

const circleProps = [
  {
    title: '圆形',
    items: [{ label: '半径', key: 'radius', type: EDITOR_TYPES.NUMBER, min: 1 }],
  },
]

const starProps = [
  {
    title: '星形',
    items: [
      { label: '角数', key: 'numPoints', type: EDITOR_TYPES.NUMBER, min: 3 },
      { label: '内半径', key: 'innerRadius', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '外半径', key: 'outerRadius', type: EDITOR_TYPES.NUMBER, min: 1 },
    ],
  },
]

const polygonProps = [
  {
    title: '多边形',
    items: [
      { label: '边数', key: 'sides', type: EDITOR_TYPES.NUMBER, min: 3 },
      { label: '半径', key: 'radius', type: EDITOR_TYPES.NUMBER, min: 1 },
    ],
  },
]

const connectorStyleProps = [
  {
    title: '线条样式',
    items: [
      { label: '颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 1 },
    ],
  },
]

const arrowProps = [
  {
    title: '箭头',
    items: [
      { label: '箭头颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '箭头长度', key: 'pointerLength', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '箭头宽度', key: 'pointerWidth', type: EDITOR_TYPES.NUMBER, min: 1 },
    ],
  },
]

const polylineProps = [
  {
    title: '折线',
    items: [
      { label: '首拐点 X', key: 'firstBendX', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '次拐点 X', key: 'secondBendX', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '折线高度', key: 'bendY', type: EDITOR_TYPES.NUMBER, min: 0 },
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
  if (['konva-rect', 'arc-image', 'arc-svg'].includes(node.component)) {
    config = [...config, ...rectSizeProps]
  }

  if (node.component === 'konva-rect') {
    config = [...config, ...shapeProps]
  } else if (node.component === 'konva-circle') {
    config = [...config, ...circleProps, ...shapePropsWithoutCornerRadius]
  } else if (node.component === 'konva-star') {
    config = [...config, ...starProps, ...shapePropsWithoutCornerRadius]
  } else if (node.component === 'konva-regular-polygon') {
    config = [...config, ...polygonProps, ...shapePropsWithoutCornerRadius]
  } else if (node.component === 'arc-line') {
    config = [...config, ...connectorSizeProps, ...connectorStyleProps]
  } else if (node.component === 'arc-arrow') {
    config = [...config, ...connectorSizeProps, ...connectorStyleProps, ...arrowProps]
  } else if (node.component === 'arc-polyline') {
    config = [...config, ...connectorSizeProps, ...connectorStyleProps, ...polylineProps]
  } else if (node.component === 'konva-text') {
    config = [...config, ...textProps]
  }

  return config
}
