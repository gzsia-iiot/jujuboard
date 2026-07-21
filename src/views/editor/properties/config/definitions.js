import { getBindablePropsForComponent } from '../../../../elements/builtInElements.js'

export const EDITOR_TYPES = {
  NUMBER: 'number',
  TEXT: 'text',
  COLOR: 'color',
  SLIDER: 'slider',
  SWITCH: 'switch',
  SELECT: 'select',
  IMAGE: 'image',
}

const horizontalAlignOptions = [
  { label: '左对齐', value: 'left' },
  { label: '居中', value: 'center' },
  { label: '右对齐', value: 'right' },
]

const verticalAlignOptions = [
  { label: '顶部', value: 'top' },
  { label: '居中', value: 'middle' },
  { label: '底部', value: 'bottom' },
]

const wrapOptions = [
  { label: '自动换行', value: 'word' },
  { label: '不换行', value: 'none' },
  { label: '字符换行', value: 'char' },
]

const iframeSourceOptions = [
  { label: '组态画面', value: 'screen' },
  { label: '外部 URL', value: 'url' },
]

const backgroundImageFitOptions = [
  { label: '覆盖', value: 'cover' },
  { label: '包含', value: 'contain' },
  { label: '平铺', value: 'repeat' },
  { label: '原图', value: 'none' },
]

const lineCapOptions = [
  { label: '平头', value: 'butt' },
  { label: '圆头', value: 'round' },
  { label: '方头', value: 'square' },
]

const lineJoinOptions = [
  { label: '尖角', value: 'miter' },
  { label: '圆角', value: 'round' },
  { label: '斜角', value: 'bevel' },
]

const PROPERTY_SECTIONS = {
  BASIC: 'basic',
  DATA: 'data',
}

const createItemSignature = (item = {}) => `${item.key}::${item.type}`

const withSection = (groups, section) => {
  return groups.map((group) => ({
    ...group,
    section,
  }))
}

const createDataBindingGroup = () => ({
  title: '变量绑定',
  section: PROPERTY_SECTIONS.DATA,
  items: [],
})

const hasBindableContent = (node = {}) => {
  if (!node.component) return false

  if (getBindablePropsForComponent(node.component).length > 0) {
    return true
  }

  return Array.isArray(node.dataBinding)
    ? node.dataBinding.length > 0
    : Boolean(node.dataBinding && typeof node.dataBinding === 'object')
}

// 画布属性配置
export const getCanvasConfig = () =>
  withSection(
    [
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
          {
            label: '背景颜色',
            key: 'themeSettings.canvasBackground',
            type: EDITOR_TYPES.COLOR,
          },
          {
            label: '背景图片',
            key: 'themeSettings.canvasBackgroundImage',
            type: EDITOR_TYPES.IMAGE,
          },
          {
            label: '背景填充',
            key: 'themeSettings.canvasBackgroundImageFit',
            type: EDITOR_TYPES.SELECT,
            options: backgroundImageFitOptions,
          },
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
    ],
    PROPERTY_SECTIONS.BASIC,
  )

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
      { label: '锁定', key: 'locked', type: EDITOR_TYPES.SWITCH },
    ],
  },
]

const groupProps = [
  {
    title: '布局',
    items: [
      { label: 'X 坐标', key: 'x', type: EDITOR_TYPES.NUMBER },
      { label: 'Y 坐标', key: 'y', type: EDITOR_TYPES.NUMBER },
    ],
  },
  {
    title: '基础状态',
    items: [
      { label: '不透明度', key: 'opacity', type: EDITOR_TYPES.SLIDER, min: 0, max: 1, step: 0.01 },
      { label: '可见性', key: 'properties.visible', type: EDITOR_TYPES.SWITCH },
      { label: '锁定', key: 'locked', type: EDITOR_TYPES.SWITCH },
    ],
  },
  {
    title: '填充与描边',
    items: [
      { label: '填充颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '描边颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '描边宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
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

const pipelineProps = [
  {
    title: '管线样式',
    items: [
      { label: '管线颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '管线宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 1 },
      {
        label: '端点样式',
        key: 'lineCap',
        type: EDITOR_TYPES.SELECT,
        options: lineCapOptions,
      },
      {
        label: '拐角样式',
        key: 'lineJoin',
        type: EDITOR_TYPES.SELECT,
        options: lineJoinOptions,
      },
    ],
  },
  {
    title: '流动动画',
    items: [
      { label: '启用流动', key: 'flowEnabled', type: EDITOR_TYPES.SWITCH },
      { label: '流动颜色', key: 'flowColor', type: EDITOR_TYPES.COLOR },
      { label: '流动宽度', key: 'flowWidth', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '流动速度', key: 'flowSpeed', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '流动段长度', key: 'flowDashLength', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '流动间隔长度', key: 'flowDashGap', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '反向流动', key: 'flowReverse', type: EDITOR_TYPES.SWITCH },
    ],
  },
]

const imageProps = [
  {
    title: '图片',
    items: [{ label: '图片文件', key: 'imageUrl', type: EDITOR_TYPES.IMAGE }],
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

const timeDisplayProps = [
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
    title: '时间格式',
    items: [
      {
        label: '格式',
        key: 'format',
        type: EDITOR_TYPES.TEXT,
        placeholder: 'YYYY-MM-DD HH:mm:ss',
      },
      {
        label: '常用格式',
        key: 'format',
        type: EDITOR_TYPES.SELECT,
        options: [
          { label: 'YYYY-MM-DD', value: 'YYYY-MM-DD' },
          { label: 'HH:mm:ss', value: 'HH:mm:ss' },
          { label: 'YYYY-MM-DD HH:mm:ss', value: 'YYYY-MM-DD HH:mm:ss' },
          { label: 'YYYY-MM-DD HH:mm:ss dddd', value: 'YYYY-MM-DD HH:mm:ss dddd' },
          { label: 'YYYY年MM月DD HH:mm:ss', value: 'YYYY年MM月DD HH:mm:ss' },
          { label: 'YYYY年MM月DD HH:mm:ss dddd', value: 'YYYY年MM月DD HH:mm:ss dddd' },
        ],
      },
      {
        label: '语言',
        key: 'lang',
        type: EDITOR_TYPES.SELECT,
        options: [
          { label: '中文-简体', value: 'zh-cn' },
          { label: '中文-繁体', value: 'zh-hk' },
          { label: '英文', value: 'en' },
        ],
      },
    ],
  },
  {
    title: '文本样式',
    items: [
      { label: '字号', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 8 },
      { label: '颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '背景颜色', key: 'backgroundFill', type: EDITOR_TYPES.COLOR },
      { label: '边框颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '边框宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
      {
        label: '水平对齐',
        key: 'align',
        type: EDITOR_TYPES.SELECT,
        options: horizontalAlignOptions,
      },
      { label: '字体', key: 'fontFamily', type: EDITOR_TYPES.TEXT },
      { label: '字重风格', key: 'fontStyle', type: EDITOR_TYPES.TEXT },
      { label: '行高', key: 'lineHeight', type: EDITOR_TYPES.NUMBER, min: 0.5, step: 0.1 },
    ],
  },
]

const textDisplayProps = [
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
    title: '文本内容',
    items: [
      { label: '内容', key: 'text', type: EDITOR_TYPES.TEXT },
      {
        label: '换行',
        key: 'wrap',
        type: EDITOR_TYPES.SELECT,
        options: wrapOptions,
      },
    ],
  },
  {
    title: '文本样式',
    items: [
      { label: '字号', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 8 },
      { label: '颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '背景颜色', key: 'backgroundFill', type: EDITOR_TYPES.COLOR },
      { label: '边框颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '边框宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
      {
        label: '水平对齐',
        key: 'align',
        type: EDITOR_TYPES.SELECT,
        options: horizontalAlignOptions,
      },
      {
        label: '垂直对齐',
        key: 'verticalAlign',
        type: EDITOR_TYPES.SELECT,
        options: verticalAlignOptions,
      },
      { label: '字体', key: 'fontFamily', type: EDITOR_TYPES.TEXT },
      { label: '字重风格', key: 'fontStyle', type: EDITOR_TYPES.TEXT },
      { label: '行高', key: 'lineHeight', type: EDITOR_TYPES.NUMBER, min: 0.5, step: 0.1 },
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
      { label: '陈旧阈值(ms)', key: 'staleMs', type: EDITOR_TYPES.NUMBER, min: 1000 },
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
]

const statusLightProps = [
  {
    title: '状态灯',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 80 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 40 },
      { label: '标题', key: 'text', type: EDITOR_TYPES.TEXT },
      { label: '标题字号', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 10 },
      { label: '圆点半径', key: 'radius', type: EDITOR_TYPES.NUMBER, min: 8 },
      { label: '陈旧阈值(ms)', key: 'staleMs', type: EDITOR_TYPES.NUMBER, min: 1000 },
    ],
  },
  {
    title: '颜色',
    items: [
      { label: '激活颜色', key: 'activeFill', type: EDITOR_TYPES.COLOR },
      { label: '停用颜色', key: 'inactiveFill', type: EDITOR_TYPES.COLOR },
      { label: '陈旧颜色', key: 'staleFill', type: EDITOR_TYPES.COLOR },
      { label: '异常颜色', key: 'errorFill', type: EDITOR_TYPES.COLOR },
      { label: '离线颜色', key: 'offlineFill', type: EDITOR_TYPES.COLOR },
      { label: '描边颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '描边宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '标题颜色', key: 'labelFill', type: EDITOR_TYPES.COLOR },
      { label: '状态文字颜色', key: 'statusFill', type: EDITOR_TYPES.COLOR },
    ],
  },
]

const buttonDisplayProps = [
  {
    title: '按钮',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 90 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 40 },
      { label: '标题', key: 'text', type: EDITOR_TYPES.TEXT },
      { label: '字号', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 10 },
      { label: '内边距', key: 'padding', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '圆角', key: 'cornerRadius', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '陈旧阈值(ms)', key: 'staleMs', type: EDITOR_TYPES.NUMBER, min: 1000 },
      {
        label: '水平对齐',
        key: 'align',
        type: EDITOR_TYPES.SELECT,
        options: horizontalAlignOptions,
      },
    ],
  },
  {
    title: '命令',
    items: [
      { label: '启用直连命令', key: 'directCommandEnabled', type: EDITOR_TYPES.SWITCH },
      { label: '命令主题', key: 'commandTopic', type: EDITOR_TYPES.TEXT },
      {
        label: '命令值模式',
        key: 'commandValueMode',
        type: EDITOR_TYPES.SELECT,
        options: [
          { label: '切换', value: 'toggle' },
          { label: '置为真', value: 'set-true' },
          { label: '置为假', value: 'set-false' },
        ],
      },
      { label: '值字段名', key: 'commandValueKey', type: EDITOR_TYPES.TEXT },
    ],
  },
  {
    title: '颜色',
    items: [
      { label: '默认背景', key: 'backgroundFill', type: EDITOR_TYPES.COLOR },
      { label: '默认文字', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '描边颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '描边宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '激活背景', key: 'activeFill', type: EDITOR_TYPES.COLOR },
      { label: '激活描边', key: 'activeStroke', type: EDITOR_TYPES.COLOR },
      { label: '激活文字', key: 'activeTextFill', type: EDITOR_TYPES.COLOR },
      { label: '异常背景', key: 'errorFill', type: EDITOR_TYPES.COLOR },
      { label: '陈旧背景', key: 'staleFill', type: EDITOR_TYPES.COLOR },
      { label: '离线背景', key: 'offlineFill', type: EDITOR_TYPES.COLOR },
    ],
  },
]

const numericInputProps = [
  {
    title: '数值输入',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 120 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 56 },
      { label: '标题', key: 'label', type: EDITOR_TYPES.TEXT },
      { label: '字号', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 10 },
      { label: '标题字号', key: 'labelFontSize', type: EDITOR_TYPES.NUMBER, min: 10 },
      { label: '输入高度', key: 'inputHeight', type: EDITOR_TYPES.NUMBER, min: 28 },
      { label: '圆角', key: 'cornerRadius', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '陈旧阈值(ms)', key: 'staleMs', type: EDITOR_TYPES.NUMBER, min: 1000 },
    ],
  },
  {
    title: '数值范围',
    items: [
      { label: '最小值', key: 'min', type: EDITOR_TYPES.NUMBER },
      { label: '最大值', key: 'max', type: EDITOR_TYPES.NUMBER },
      { label: '步进', key: 'step', type: EDITOR_TYPES.NUMBER, min: 0.001 },
      { label: '小数位', key: 'precision', type: EDITOR_TYPES.NUMBER, min: 0 },
    ],
  },
  {
    title: '写入命令',
    items: [
      { label: '命令主题', key: 'commandTopic', type: EDITOR_TYPES.TEXT },
      { label: '值字段名', key: 'commandValueKey', type: EDITOR_TYPES.TEXT },
    ],
  },
  {
    title: '样式',
    items: [
      { label: '背景颜色', key: 'backgroundFill', type: EDITOR_TYPES.COLOR },
      { label: '描边颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '文字颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '按钮颜色', key: 'actionFill', type: EDITOR_TYPES.COLOR },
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
    items: [{ label: '背景颜色', key: 'backgroundFill', type: EDITOR_TYPES.COLOR }],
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
  } else if (node.component === 'arc-pipeline') {
    config = [...config, ...connectorSizeProps, ...pipelineProps]
  } else if (node.component === 'arc-custom-image') {
    config = [...config, ...rectSizeProps, ...imageProps]
  } else if (node.component === 'konva-text') {
    config = [...config, ...textProps]
  } else if (node.component === 'arc-tags') {
    config = [...config, ...variableDisplayProps]
  } else if (node.component === 'arc-time') {
    config = [...config, ...timeDisplayProps]
  } else if (node.component === 'arc-text') {
    config = [...config, ...textDisplayProps]
  } else if (node.component === 'arc-status-light') {
    config = [...config, ...statusLightProps]
  } else if (node.component === 'arc-button') {
    config = [...config, ...buttonDisplayProps]
  } else if (node.component === 'arc-numeric-input') {
    config = [...config, ...numericInputProps]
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

  config = withSection(config, PROPERTY_SECTIONS.BASIC)

  if (hasBindableContent(node)) {
    config = [...config, createDataBindingGroup()]
  }

  return config
}

export const getMultiNodeConfig = (nodes = []) => {
  const validNodes = nodes.filter(Boolean)
  if (!validNodes.length) return []

  const configs = validNodes.map((node) =>
    getNodeConfig(node).filter((group) => group.section === PROPERTY_SECTIONS.BASIC),
  )

  const commonItemSignatures = configs.reduce((signatureSet, groups, index) => {
    const groupSignatures = new Set(
      groups.flatMap((group) => group.items.map((item) => createItemSignature(item))),
    )

    if (index === 0) {
      return groupSignatures
    }

    return new Set([...signatureSet].filter((signature) => groupSignatures.has(signature)))
  }, new Set())

  return configs[0]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => commonItemSignatures.has(createItemSignature(item))),
    }))
    .filter((group) => group.items.length > 0)
}

export const getGroupConfig = () => {
  return withSection(groupProps, PROPERTY_SECTIONS.BASIC)
}
