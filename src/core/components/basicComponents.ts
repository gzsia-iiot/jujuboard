import { circleRenderer, rectRenderer, starRenderer, textRenderer } from '../renderers/basic.ts'
import { arrowRenderer, lineRenderer } from '../renderers/connectors.ts'
import { customImageRenderer, imageRenderer } from '../renderers/images.ts'
import { pipelineRenderer } from '../renderers/pipeline.ts'
import { wireRenderer } from '../renderers/wire.ts'
import {
  arrowProps,
  circleProps,
  connectorSizeProps,
  connectorStyleProps,
  imageProps,
  pipelineProps,
  rectSizeProps,
  routeProps,
  shapeProps,
  shapePropsWithoutCornerRadius,
  starProps,
  textDisplayProps,
  wireProps,
} from './propertyGroups.ts'
import { createBindableProp } from './types.ts'
import type { ComponentDefinition } from './types.ts'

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

const pipelineBindableProps = [
  ...commonPositionBindings,
  createBindableProp('width', '宽度', 'number'),
  createBindableProp('stroke', '管线颜色', 'color'),
  createBindableProp('flowEnabled', '流动状态', 'boolean'),
  createBindableProp('flowSpeed', '流动速度', 'number'),
]

/**
 * 不同介质的管道行为完全一样，只有颜色不同，所以共用一个组件。
 * 颜色参考 GB 7231 的基本识别色，现场另有规定时以现场为准。
 */
const pipelineMedia = [
  { id: 'pipeline', name: '管道', stroke: '#94a3b8', flowColor: '#0369a1' },
  { id: 'pipe-water', name: '水管', stroke: '#16a34a', flowColor: '#ecfeff' },
  { id: 'pipe-gas', name: '天然气管', stroke: '#eab308', flowColor: '#713f12' },
  { id: 'pipe-steam', name: '蒸汽管', stroke: '#dc2626', flowColor: '#ffffff' },
  { id: 'pipe-air', name: '压缩空气管', stroke: '#cbd5e1', flowColor: '#475569' },
]

const createPipelineElement = ({ id, name, stroke, flowColor }: (typeof pipelineMedia)[number]) => ({
  id: `connector-${id}`,
  name,
  category: '连接线',
  icon: `/icons/${id}.svg`,
  props: {
    points: [0, 0, 220, 0],
    width: 220,
    height: 1,
    autoRoute: true,
    stroke,
    strokeWidth: 16,
    lineCap: 'butt',
    lineJoin: 'round',
    cornerRadius: 20,
    flowColor,
    flowWidth: 4,
    flowEnabled: true,
    flowSpeed: 60,
    flowDashLength: 14,
    flowDashGap: 10,
    flowReverse: false,
  },
})

const sizeBindings = [
  ...commonPositionBindings,
  createBindableProp('width', '宽度', 'number'),
  createBindableProp('height', '高度', 'number'),
]

const createImageBindableProps = (urlKey: string) => [
  createBindableProp(urlKey, '图片地址', 'text'),
  ...sizeBindings,
]

const textBindableProps = [
  { ...createBindableProp('text', '文本内容', 'text'), fallbackValue: '--' },
  createBindableProp('fill', '文字颜色', 'color'),
  createBindableProp('backgroundFill', '背景颜色', 'color'),
  ...sizeBindings,
]

export const basicComponents: ComponentDefinition[] = [
  {
    component: 'konva-rect',
    useThemeFill: true,
    useThemeStroke: true,
    renderer: rectRenderer,
    bindableProps: rectBindableProps,
    properties: [...rectSizeProps, ...shapeProps],
    elements: [
      {
        id: 'shape-rect',
        name: '矩形',
        category: '基础图形',
        icon: '/icons/rect.svg',
        props: {
          width: 150,
          height: 100,
          cornerRadius: 12,
        },
      },
      {
        id: 'shape-square',
        name: '正方形',
        category: '基础图形',
        icon: '/icons/square.svg',
        props: {
          width: 120,
          height: 120,
          cornerRadius: 12,
        },
      },
    ],
  },
  {
    component: 'konva-circle',
    useThemeFill: true,
    useThemeStroke: true,
    renderer: circleRenderer,
    bindableProps: circleBindableProps,
    properties: [...circleProps, ...shapePropsWithoutCornerRadius],
    elements: [
      {
        id: 'shape-circle',
        name: '圆形',
        category: '基础图形',
        icon: '/icons/circle.svg',
        props: {
          radius: 60,
        },
      },
    ],
  },
  {
    component: 'konva-star',
    useThemeFill: true,
    useThemeStroke: true,
    renderer: starRenderer,
    bindableProps: circleBindableProps,
    properties: [...starProps, ...shapePropsWithoutCornerRadius],
    elements: [
      {
        id: 'shape-star',
        name: '五角星',
        category: '基础图形',
        icon: '/icons/star.svg',
        props: {
          numPoints: 5,
          innerRadius: 26,
          outerRadius: 60,
        },
      },
    ],
  },
  {
    component: 'arc-line',
    renderer: lineRenderer,
    useThemeStroke: true,
    bindableProps: lineBindableProps,
    properties: [...connectorSizeProps, ...connectorStyleProps],
    elements: [
      {
        id: 'connector-line',
        name: '直线',
        category: '基础图形',
        icon: '/icons/line.svg',
        props: {
          points: [0, 0, 220, 0],
          width: 220,
          height: 1,
          strokeWidth: 4,
          lineCap: 'round',
        },
      },
    ],
  },
  {
    component: 'arc-arrow',
    useThemeFill: 'stroke',
    useThemeStroke: true,
    renderer: arrowRenderer,
    bindableProps: lineBindableProps,
    properties: [
      ...connectorSizeProps,
      ...connectorStyleProps,
      ...arrowProps,
    ],
    elements: [
      {
        id: 'connector-arrow',
        name: '箭头',
        category: '基础图形',
        icon: '/icons/arrow-right.svg',
        props: {
          width: 240,
          height: 1,
          strokeWidth: 4,
          pointerLength: 18,
          pointerWidth: 18,
          lineCap: 'round',
        },
      },
    ],
  },
  {
    component: 'arc-custom-image',
    renderer: customImageRenderer,
    cacheable: false,
    bindableProps: createImageBindableProps('imageUrl'),
    properties: [...rectSizeProps, ...imageProps],
    elements: [
      {
        id: 'image-custom',
        name: '自定义图片',
        category: '基础图形',
        icon: '/icons/image.svg',
        props: {
          width: 120,
          height: 120,
          imageUrl: '',
        },
      },
    ],
  },
  {
    component: 'arc-pipeline',
    renderer: pipelineRenderer,
    cacheable: false,
    bindableProps: pipelineBindableProps,
    properties: [...connectorSizeProps, ...routeProps, ...pipelineProps],
    elements: pipelineMedia.map(createPipelineElement),
  },
  {
    component: 'arc-wire',
    renderer: wireRenderer,
    // 缓存的图片按图元范围裁剪，会切掉连接点。
    cacheable: false,
    bindableProps: [
      { ...createBindableProp('energized', '是否带电', 'boolean'), fallbackValue: false },
      createBindableProp('stroke', '带电颜色', 'color'),
    ],
    properties: [...connectorSizeProps, ...routeProps, ...wireProps],
    elements: [
      {
        id: 'connector-wire',
        name: '电线',
        category: '连接线',
        icon: '/icons/wire.svg',
        props: {
          points: [0, 0, 220, 0],
          width: 220,
          height: 1,
          autoRoute: true,
          energized: false,
          stroke: '#f97316',
          inactiveStroke: '#94a3b8',
          strokeWidth: 3,
          startDot: false,
          endDot: false,
        },
      },
    ],
  },
  {
    component: 'arc-text',
    renderer: textRenderer,
    bindableProps: textBindableProps,
    properties: [...textDisplayProps],
    elements: [
      {
        id: 'text',
        name: '文本',
        category: '基础图形',
        icon: '/icons/text.svg',
        props: {
          width: 160,
          height: 40,
          text: '文本内容',
          fontSize: 18,
          lineHeight: 1.2,
          fill: '#0f172a',
          backgroundFill: 'transparent',
          stroke: 'transparent',
          strokeWidth: 0,
          cornerRadius: 0,
          padding: 8,
          align: 'center',
          verticalAlign: 'middle',
          wrap: 'word',
          fontFamily: 'Arial',
          fontStyle: 'normal',
        },
      },
    ],
  },

  // 没有内置素材，由图片素材清单提供。
  {
    component: 'arc-image',
    renderer: imageRenderer,
    cacheable: false,
    bindableProps: createImageBindableProps('url'),
    properties: [...rectSizeProps],
  },
]
