export const EDITOR_TYPES = {
  NUMBER: 'number',
  TEXT: 'text',
  COLOR: 'color',
  SLIDER: 'slider',
  SWITCH: 'switch',
  SELECT: 'select',
}

const horizontalAlignOptions = [
  { label: '左对齐', value: 'left' },
  { label: '居中', value: 'center' },
  { label: '右对齐', value: 'right' },
]

const variableSourceOptions = [
  { label: '全局变量', value: 'global' },
  { label: '本地 HTTP', value: 'http' },
]

const httpMethodOptions = [
  { label: 'GET', value: 'GET' },
  { label: 'POST', value: 'POST' },
  { label: 'PUT', value: 'PUT' },
  { label: 'PATCH', value: 'PATCH' },
]

const iframeSourceOptions = [
  { label: '组态画面', value: 'screen' },
  { label: '外部 URL', value: 'url' },
]

// 画布属性配置
export const getCanvasConfig = () => [
  {
    title: '画面信息',
    items: [
      { label: '画面标题', key: 'documentMeta.title', type: EDITOR_TYPES.TEXT },
      { label: '画面标识', key: 'documentMeta.screenId', type: EDITOR_TYPES.TEXT },
    ],
  },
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

const variableDisplayProps = [
  {
    title: '尺寸',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '内边距', key: 'padding', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '圆角', key: 'cornerRadius', type: EDITOR_TYPES.NUMBER, min: 0 },
    ],
  },
  {
    title: '显示样式',
    items: [
      { label: '显示模板', key: 'text', type: EDITOR_TYPES.TEXT },
      { label: '字体大小', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 8 },
      { label: '文字颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '背景颜色', key: 'backgroundFill', type: EDITOR_TYPES.COLOR },
      { label: '边框颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '边框宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
      {
        label: '水平对齐',
        key: 'align',
        type: EDITOR_TYPES.SELECT,
        options: horizontalAlignOptions,
      },
    ],
  },
  {
    title: '变量绑定',
    items: [
      {
        label: '绑定方式',
        key: 'dataBinding.sourceMode',
        type: EDITOR_TYPES.SELECT,
        options: variableSourceOptions,
      },
      { label: '全局变量', key: 'dataBinding.variableKey', type: EDITOR_TYPES.SELECT },
      { label: '空值占位', key: 'dataBinding.fallbackValue', type: EDITOR_TYPES.TEXT },
    ],
  },
]

const variableHttpOverrideProps = [
  {
    title: 'HTTP 覆盖',
    items: [
      { label: '变量标识', key: 'dataBinding.variableKey', type: EDITOR_TYPES.TEXT },
      { label: '请求地址', key: 'dataBinding.httpOverride.httpUrl', type: EDITOR_TYPES.TEXT },
      {
        label: '请求方法',
        key: 'dataBinding.httpOverride.httpMethod',
        type: EDITOR_TYPES.SELECT,
        options: httpMethodOptions,
      },
      {
        label: '请求头 JSON',
        key: 'dataBinding.httpOverride.httpHeaders',
        type: EDITOR_TYPES.TEXT,
      },
      { label: '请求体', key: 'dataBinding.httpOverride.httpBody', type: EDITOR_TYPES.TEXT },
      { label: '取值路径', key: 'dataBinding.httpOverride.httpValuePath', type: EDITOR_TYPES.TEXT },
      {
        label: '轮询间隔(ms)',
        key: 'dataBinding.httpOverride.httpInterval',
        type: EDITOR_TYPES.NUMBER,
        min: 500,
      },
    ],
  },
]

const iframeSourceProps = [
  {
    title: '目标来源',
    items: [
      {
        label: '来源类型',
        key: 'sourceKind',
        type: EDITOR_TYPES.SELECT,
        options: iframeSourceOptions,
      },
      { label: '显示标题', key: 'title', type: EDITOR_TYPES.TEXT },
    ],
  },
]

const iframeScreenTargetProps = [
  {
    title: '组态画面',
    items: [{ label: '画面标识', key: 'screenId', type: EDITOR_TYPES.TEXT }],
  },
]

const iframeUrlTargetProps = [
  {
    title: '外部地址',
    items: [{ label: '目标地址', key: 'url', type: EDITOR_TYPES.TEXT }],
  },
]

const iframeBoxProps = [
  {
    title: '容器尺寸',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '圆角', key: 'borderRadius', type: EDITOR_TYPES.NUMBER, min: 0 },
    ],
  },
]

const iframeAppearanceProps = [
  {
    title: '容器样式',
    items: [
      { label: '背景颜色', key: 'backgroundFill', type: EDITOR_TYPES.COLOR },
      { label: '边框颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '边框宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
    ],
  },
]

const modalIframeProps = [
  {
    title: '弹窗设置',
    items: [
      { label: '弹窗标题', key: 'modalTitle', type: EDITOR_TYPES.TEXT },
      { label: '弹窗宽度', key: 'modalWidth', type: EDITOR_TYPES.NUMBER, min: 320 },
      { label: '弹窗高度', key: 'modalHeight', type: EDITOR_TYPES.NUMBER, min: 200 },
      { label: '默认打开', key: 'defaultOpen', type: EDITOR_TYPES.SWITCH },
      { label: '显示关闭', key: 'modalClosable', type: EDITOR_TYPES.SWITCH },
      { label: '遮罩关闭', key: 'maskClosable', type: EDITOR_TYPES.SWITCH },
    ],
  },
]

export const getNodeConfig = (node, options = {}) => {
  if (!node) return []

  let config = [...commonProps]
  const variableOptions = Array.isArray(options.variableOptions) ? options.variableOptions : []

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
  } else if (node.component === 'arc-tags') {
    config = [...config, ...variableDisplayProps]

    const variableBindingGroup = config.find((group) => group.title === '变量绑定')
    const variableSelectItem = variableBindingGroup?.items.find(
      (item) => item.key === 'dataBinding.variableKey',
    )

    if (variableSelectItem) {
      variableSelectItem.options = variableOptions.length
        ? variableOptions
        : [{ label: '暂无全局变量', value: '' }]
    }

    if (node.dataBinding?.sourceMode === 'http') {
      config = [...config, ...variableHttpOverrideProps]
    }
  } else if (node.component === 'arc-iframe' || node.component === 'arc-modal-iframe') {
    config = [...config, ...iframeSourceProps]

    if (node.sourceKind === 'url') {
      config = [...config, ...iframeUrlTargetProps]
    } else {
      config = [...config, ...iframeScreenTargetProps]
    }

    config = [...config, ...iframeBoxProps, ...iframeAppearanceProps]

    if (node.component === 'arc-modal-iframe') {
      config = [...config, ...modalIframeProps]
    }
  }

  return config
}
