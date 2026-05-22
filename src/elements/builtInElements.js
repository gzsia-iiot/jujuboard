const createBindableProp = (key, label, valueType = 'text') => ({
  key,
  label,
  valueType,
})

const commonPositionBindings = [
  createBindableProp('x', 'X 坐标', 'number'),
  createBindableProp('y', 'Y 坐标', 'number'),
]

const rectBindableProps = [
  ...commonPositionBindings,
  createBindableProp('width', '宽度', 'number'),
  createBindableProp('height', '高度', 'number'),
  createBindableProp('fill', '填充颜色', 'color'),
  createBindableProp('stroke', '描边颜色', 'color'),
]

const circleBindableProps = [
  ...commonPositionBindings,
  createBindableProp('radius', '半径', 'number'),
  createBindableProp('fill', '填充颜色', 'color'),
  createBindableProp('stroke', '描边颜色', 'color'),
]

const lineBindableProps = [
  ...commonPositionBindings,
  createBindableProp('width', '宽度', 'number'),
  createBindableProp('stroke', '线条颜色', 'color'),
]

const arcTagsBindableProps = [createBindableProp('value', '变量值', 'text')]

export const builtInShapeElements = [
  {
    id: 'shape-rect',
    name: '矩形',
    component: 'konva-rect',
    category: '基础图形',
    width: 150,
    height: 100,
    fill: 'transparent',
    stroke: '#f3f3f3',
    strokeWidth: 1,
    cornerRadius: 12,
    bindableProps: rectBindableProps,
    url: '/icons/rect.svg',
  },
  {
    id: 'shape-square',
    name: '正方形',
    component: 'konva-rect',
    category: '基础图形',
    width: 120,
    height: 120,
    fill: '#0f766e',
    stroke: '#134e4a',
    strokeWidth: 1,
    cornerRadius: 12,
    bindableProps: rectBindableProps,
    url: '/icons/square.svg',
  },
  {
    id: 'shape-circle',
    name: '圆形',
    component: 'konva-circle',
    category: '基础图形',
    radius: 60,
    fill: '#dc2626',
    stroke: '#7f1d1d',
    strokeWidth: 1,
    bindableProps: circleBindableProps,
    previewType: 'circle',
    url: '/icons/circle.svg',
  },
  {
    id: 'shape-star',
    name: '五角星',
    component: 'konva-star',
    category: '基础图形',
    numPoints: 5,
    innerRadius: 26,
    outerRadius: 60,
    fill: 'transparent',
    stroke: '#92400e',
    strokeWidth: 1,
    bindableProps: circleBindableProps,
    previewType: 'star',
    url: '/icons/star.svg',
  },
  {
    id: 'connector-line',
    name: '直线',
    component: 'arc-line',
    category: '基础图形',
    points: [0, 0, 220, 0],
    width: 220,
    height: 1,
    stroke: '#0f172a',
    strokeWidth: 4,
    lineCap: 'round',
    bindableProps: lineBindableProps,
    url: '/icons/line.svg',
  },
  {
    id: 'connector-arrow',
    name: '箭头',
    component: 'arc-arrow',
    category: '基础图形',
    width: 240,
    height: 1,
    stroke: '#0f766e',
    fill: '#0f766e',
    strokeWidth: 4,
    pointerLength: 18,
    pointerWidth: 18,
    lineCap: 'round',
    bindableProps: lineBindableProps,
    url: '/icons/arrow-right.svg',
  },
]

export const builtInControllerElements = [
  {
    id: 'controller-tags',
    name: '变量值',
    component: 'arc-tags',
    category: '数据组件',
    width: 150,
    height: 40,
    text: '{value}',
    fontSize: 14,
    lineHeight: 1.2,
    fill: '#111827',
    backgroundFill: 'transparent',
    stroke: '#d1d5db',
    strokeWidth: 1,
    cornerRadius: 0,
    padding: 12,
    align: 'center',
    bindableProps: arcTagsBindableProps,
    dataBinding: [
      {
        id: 'binding-value',
        property: 'value',
        variableId: 'demo.variable',
        fallbackValue: '--',
        enabled: true,
        valueType: 'text',
      },
    ],
    url: '/icons/tag.svg',
  },
  {
    id: 'controller-iframe',
    name: 'Iframe',
    component: 'arc-iframe',
    category: '数据组件',
    width: 480,
    height: 300,
    title: '组态 Iframe',
    sourceKind: 'screen',
    screenId: '',
    url: '',
    backgroundFill: '#ffffff',
    stroke: '#d1d5db',
    strokeWidth: 1,
    borderRadius: 0,
    previewType: 'iframe',
  },
  {
    id: 'controller-modal-iframe',
    name: 'Modal Iframe',
    component: 'arc-modal-iframe',
    category: '数据组件',
    width: 420,
    height: 240,
    title: '弹窗 Iframe',
    sourceKind: 'screen',
    screenId: '',
    url: '',
    backgroundFill: '#ffffff',
    stroke: '#d1d5db',
    strokeWidth: 1,
    borderRadius: 0,
    modalTitle: '弹窗画面',
    modalWidth: 960,
    modalHeight: 640,
    modalClosable: true,
    maskClosable: true,
    defaultOpen: true,
    previewType: 'modal-iframe',
  },
]

export const builtInEditorElements = [...builtInShapeElements, ...builtInControllerElements]

export const getBindablePropsForComponent = (component) => {
  const element = builtInEditorElements.find((item) => item.component === component)
  return Array.isArray(element?.bindableProps) ? element.bindableProps : []
}
