import { fanRenderer, mixerRenderer, pumpRenderer, valveRenderer } from '../renderers/equipmentShapes.ts'
import {
  fanProps,
  mixerProps,
  rectSizeProps,
  valveProps,
} from './propertyGroups.ts'
import { createBindableProp } from './types.ts'
import type { ComponentDefinition } from './types.ts'

const CATEGORY = '动态设备'
const COLORS = { fill: '#7c9cbf', activeFill: '#22c55e', inactiveFill: '#cbd5e1' }

const createStateBindings = (key: string, label: string) => [
  { ...createBindableProp(key, label, 'boolean'), fallbackValue: false },
  createBindableProp('fill', '外壳颜色', 'color'),
]
const spinBindings = [
  ...createStateBindings('running', '运行状态'),
  createBindableProp('speed', '转速', 'number'),
]

/** 外壳不动、只有一部分会动的设备。新增时在 equipmentShapes.ts 中绘制图形。 */
export const equipmentComponents: ComponentDefinition[] = [
  {
    component: 'arc-fan',
    renderer: fanRenderer,
    cacheable: false,
    bindableProps: spinBindings,
    properties: [...rectSizeProps, ...fanProps],
    elements: [
      {
        id: 'equipment-fan',
        name: '风机',
        category: CATEGORY,
        icon: '/icons/fan.svg',
        props: { width: 160, height: 160, running: true, speed: 60, reverse: false, ...COLORS },
      },
    ],
  },
  {
    component: 'arc-pump',
    renderer: pumpRenderer,
    cacheable: false,
    bindableProps: spinBindings,
    properties: [...rectSizeProps, ...fanProps],
    elements: [
      {
        id: 'equipment-pump',
        name: '水泵',
        category: CATEGORY,
        icon: '/icons/pump.svg',
        props: { width: 160, height: 160, running: true, speed: 60, reverse: false, ...COLORS },
      },
    ],
  },
  {
    component: 'arc-mixer',
    renderer: mixerRenderer,
    cacheable: false,
    bindableProps: spinBindings,
    properties: [...rectSizeProps, ...mixerProps],
    elements: [
      {
        id: 'equipment-mixer',
        name: '搅拌罐',
        category: CATEGORY,
        icon: '/icons/mixer.svg',
        props: { width: 160, height: 220, running: true, speed: 40, ...COLORS },
      },
    ],
  },
  {
    component: 'arc-valve',
    renderer: valveRenderer,
    cacheable: false,
    bindableProps: createStateBindings('opened', '开关状态'),
    properties: [...rectSizeProps, ...valveProps],
    elements: [
      {
        id: 'equipment-valve',
        name: '电动阀',
        category: CATEGORY,
        icon: '/icons/valve.svg',
        props: { width: 160, height: 144, opened: false, ...COLORS },
      },
    ],
  },
]
