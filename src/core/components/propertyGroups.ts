import type { PropertyGroup, PropertyItem } from './types.ts'

export const EDITOR_TYPES = {
  NUMBER: 'number',
  TEXT: 'text',
  COLOR: 'color',
  SLIDER: 'slider',
  SWITCH: 'switch',
  SELECT: 'select',
  IMAGE: 'image',
  SCREEN: 'screen',
} as const

export type EditorType = (typeof EDITOR_TYPES)[keyof typeof EDITOR_TYPES]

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

const fontWeightOptions = [
  { label: '常规', value: 'normal' },
  { label: '加粗', value: 'bold' },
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

export const connectorSizeProps: PropertyGroup[] = [
  {
    title: '尺寸',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 0 },
    ],
  },
]

export const rectSizeProps: PropertyGroup[] = [
  {
    title: '尺寸',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 1 },
    ],
  },
]

export const shapeProps: PropertyGroup[] = [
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

export const shapePropsWithoutCornerRadius: PropertyGroup[] = shapeProps.map((group) => ({
  ...group,
  items: group.items.filter((item) => item.key !== 'cornerRadius'),
}))

export const circleProps: PropertyGroup[] = [
  {
    title: '圆形',
    items: [{ label: '半径', key: 'radius', type: EDITOR_TYPES.NUMBER, min: 1 }],
  },
]

export const starProps: PropertyGroup[] = [
  {
    title: '星形',
    items: [
      { label: '角数', key: 'numPoints', type: EDITOR_TYPES.NUMBER, min: 3 },
      { label: '内半径', key: 'innerRadius', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '外半径', key: 'outerRadius', type: EDITOR_TYPES.NUMBER, min: 1 },
    ],
  },
]

export const connectorStyleProps: PropertyGroup[] = [
  {
    title: '线条样式',
    items: [
      { label: '颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 1 },
    ],
  },
]

/** 管道和电线的走线方式。 */
export const routeProps: PropertyGroup[] = [
  {
    title: '走线',
    items: [{ label: '自动走直角', key: 'autoRoute', type: EDITOR_TYPES.SWITCH }],
  },
]

export const pipelineProps: PropertyGroup[] = [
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
      { label: '弯头半径', key: 'cornerRadius', type: EDITOR_TYPES.NUMBER, min: 0 },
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

export const wireProps: PropertyGroup[] = [
  {
    title: '电线',
    items: [
      { label: '带电', key: 'energized', type: EDITOR_TYPES.SWITCH },
      { label: '带电颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '断电颜色', key: 'inactiveStroke', type: EDITOR_TYPES.COLOR },
      { label: '线宽', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '起点圆点', key: 'startDot', type: EDITOR_TYPES.SWITCH },
      { label: '终点圆点', key: 'endDot', type: EDITOR_TYPES.SWITCH },
    ],
  },
]

export const imageProps: PropertyGroup[] = [
  {
    title: '图片',
    items: [{ label: '图片文件', key: 'imageUrl', type: EDITOR_TYPES.IMAGE }],
  },
]

export const arrowProps: PropertyGroup[] = [
  {
    title: '箭头',
    items: [
      { label: '箭头颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
      { label: '箭头长度', key: 'pointerLength', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '箭头宽度', key: 'pointerWidth', type: EDITOR_TYPES.NUMBER, min: 1 },
    ],
  },
]

export const timeDisplayProps: PropertyGroup[] = [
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

export const textDisplayProps: PropertyGroup[] = [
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

export const variableDisplayProps: PropertyGroup[] = [
  {
    title: '显示内容',
    items: [
      { label: '名称', key: 'label', type: EDITOR_TYPES.TEXT, placeholder: '选择变量后自动填入' },
      { label: '单位', key: 'unit', type: EDITOR_TYPES.TEXT, placeholder: '选择变量后自动填入' },
      { label: '小数位数', key: 'decimals', type: EDITOR_TYPES.NUMBER, min: 0, max: 20 },
      { label: '开的文字', key: 'trueText', type: EDITOR_TYPES.TEXT, placeholder: '开，例如：运行' },
      { label: '关的文字', key: 'falseText', type: EDITOR_TYPES.TEXT, placeholder: '关，例如：停止' },
    ],
  },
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
      { label: '字体大小', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 8 },
      { label: '字体', key: 'fontFamily', type: EDITOR_TYPES.TEXT, placeholder: 'Arial' },
      {
        label: '粗细',
        key: 'fontStyle',
        type: EDITOR_TYPES.SELECT,
        options: fontWeightOptions,
        defaultValue: 'normal',
      },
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
      {
        label: '垂直对齐',
        key: 'verticalAlign',
        type: EDITOR_TYPES.SELECT,
        options: verticalAlignOptions,
        defaultValue: 'middle',
      },
    ],
  },
]

const runningItem: PropertyItem = { label: '运行', key: 'running', type: EDITOR_TYPES.SWITCH }
const speedItem: PropertyItem = {
  label: '转速',
  key: 'speed',
  type: EDITOR_TYPES.SLIDER,
  min: 0,
  max: 120,
}

const createEquipmentColors = (activeLabel: string, inactiveLabel: string): PropertyGroup => ({
  title: '颜色',
  items: [
    { label: '外壳颜色', key: 'fill', type: EDITOR_TYPES.COLOR },
    { label: activeLabel, key: 'activeFill', type: EDITOR_TYPES.COLOR },
    { label: inactiveLabel, key: 'inactiveFill', type: EDITOR_TYPES.COLOR },
  ],
})

/** 风机和水泵。 */
export const fanProps: PropertyGroup[] = [
  {
    title: '运行',
    items: [
      runningItem,
      speedItem,
      { label: '反向转动', key: 'reverse', type: EDITOR_TYPES.SWITCH },
    ],
  },
  createEquipmentColors('运行颜色', '停止颜色'),
]

/** 从侧面看不出桨叶的转动方向，所以没有“反向转动”。 */
export const mixerProps: PropertyGroup[] = [
  { title: '运行', items: [runningItem, speedItem] },
  createEquipmentColors('运行颜色', '停止颜色'),
]

export const valveProps: PropertyGroup[] = [
  { title: '阀门', items: [{ label: '打开', key: 'opened', type: EDITOR_TYPES.SWITCH }] },
  createEquipmentColors('打开颜色', '关闭颜色'),
]

export const statusLightProps: PropertyGroup[] = [
  {
    title: '状态灯',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 80 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 40 },
      { label: '标题', key: 'text', type: EDITOR_TYPES.TEXT },
      { label: '标题字号', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 10 },
      { label: '圆点半径', key: 'radius', type: EDITOR_TYPES.NUMBER, min: 8 },
    ],
  },
  {
    title: '颜色',
    items: [
      { label: '激活颜色', key: 'activeFill', type: EDITOR_TYPES.COLOR },
      { label: '停用颜色', key: 'inactiveFill', type: EDITOR_TYPES.COLOR },
      { label: '描边颜色', key: 'stroke', type: EDITOR_TYPES.COLOR },
      { label: '描边宽度', key: 'strokeWidth', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '标题颜色', key: 'labelFill', type: EDITOR_TYPES.COLOR },
    ],
  },
]

export const buttonDisplayProps: PropertyGroup[] = [
  {
    title: '按钮',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 90 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 40 },
      { label: '标题', key: 'text', type: EDITOR_TYPES.TEXT },
      { label: '字号', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 10 },
      { label: '内边距', key: 'padding', type: EDITOR_TYPES.NUMBER, min: 0 },
      { label: '圆角', key: 'cornerRadius', type: EDITOR_TYPES.NUMBER, min: 0 },
      {
        label: '水平对齐',
        key: 'align',
        type: EDITOR_TYPES.SELECT,
        options: horizontalAlignOptions,
      },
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
    ],
  },
]

export const numericInputProps: PropertyGroup[] = [
  {
    title: '数值输入',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 120 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 56 },
      { label: '标题', key: 'label', type: EDITOR_TYPES.TEXT },
      { label: '字号', key: 'fontSize', type: EDITOR_TYPES.NUMBER, min: 10 },
      { label: '标题字号', key: 'labelFontSize', type: EDITOR_TYPES.NUMBER, min: 10 },
      { label: '圆角', key: 'cornerRadius', type: EDITOR_TYPES.NUMBER, min: 0 },
    ],
  },
  {
    title: '数值范围',
    items: [
      { label: '最小值', key: 'min', type: EDITOR_TYPES.NUMBER },
      { label: '最大值', key: 'max', type: EDITOR_TYPES.NUMBER },
      { label: '步进', key: 'step', type: EDITOR_TYPES.NUMBER, min: 0.001 },
      {
        label: '最多小数位',
        key: 'precision',
        type: EDITOR_TYPES.NUMBER,
        min: 0,
        max: 10,
        placeholder: '不限',
      },
    ],
  },
  {
    title: '写入命令',
    items: [
      {
        label: '等待回读',
        key: 'waitReadback',
        type: EDITOR_TYPES.SWITCH,
        defaultValue: true,
      },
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

export const iframeSourceProps: PropertyGroup[] = [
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

export const iframeScreenTargetProps: PropertyGroup[] = [
  {
    title: '组态画面',
    items: [{ label: '画面', key: 'screenId', type: EDITOR_TYPES.SCREEN, nested: true }],
  },
]

export const iframeUrlTargetProps: PropertyGroup[] = [
  {
    title: '外部地址',
    items: [{ label: '目标地址', key: 'url', type: EDITOR_TYPES.TEXT }],
  },
]

export const iframeBoxProps: PropertyGroup[] = [
  {
    title: '容器尺寸',
    items: [
      { label: '宽度', key: 'width', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '高度', key: 'height', type: EDITOR_TYPES.NUMBER, min: 1 },
      { label: '圆角', key: 'borderRadius', type: EDITOR_TYPES.NUMBER, min: 0 },
    ],
  },
]

export const iframeAppearanceProps: PropertyGroup[] = [
  {
    title: '容器样式',
    items: [{ label: '背景颜色', key: 'backgroundFill', type: EDITOR_TYPES.COLOR }],
  },
]

export const modalIframeProps: PropertyGroup[] = [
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
