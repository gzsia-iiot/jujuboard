import Konva from 'konva'
import { OUTLINE, createEquipmentRenderer } from './equipment.ts'

const DARK = '#1e293b'
const METAL = '#475569'
const RING = '#e2e8f0'
const PART_STROKE = { stroke: 'rgba(15,23,42,0.45)', strokeWidth: 1, lineJoin: 'round' as const }

/** 明暗单独画在颜色上面，外壳换成任何颜色都有立体感。 */
const shadeVertical = (from: number, to: number) => ({
  fillLinearGradientStartPoint: { x: 0, y: from },
  fillLinearGradientEndPoint: { x: 0, y: to },
  fillLinearGradientColorStops: [0, 'rgba(255,255,255,0.45)', 0.45, 'rgba(255,255,255,0)', 1, 'rgba(15,23,42,0.4)'],
})
const shadeHorizontal = (from: number, to: number) => ({
  fillLinearGradientStartPoint: { x: from, y: 0 },
  fillLinearGradientEndPoint: { x: to, y: 0 },
  fillLinearGradientColorStops: [0, 'rgba(15,23,42,0.35)', 0.3, 'rgba(255,255,255,0.45)', 0.6, 'rgba(255,255,255,0)', 1, 'rgba(15,23,42,0.4)'],
})

const createBodyPath = (data: string, name: string, shade: object) => [
  new Konva.Path({ name: `${name} body-part`, data, lineJoin: 'round' }),
  new Konva.Path({ data, ...shade }),
]

type Box = { x: number; y: number; width: number; height: number; cornerRadius?: number }
const createBodyRect = (box: Box, shade: object = shadeVertical(box.y, box.y + box.height)) => [
  new Konva.Rect({ name: 'body-part', ...box, stroke: OUTLINE, strokeWidth: 2 }),
  new Konva.Rect({ ...box, ...shade }),
]

const getCirclePoints = (count: number, radius: number) =>
  Array.from({ length: count }, (_, index) => {
    const radians = (index * 2 * Math.PI) / count
    return { x: Math.cos(radians) * radius, y: Math.sin(radians) * radius }
  })

/** 绕中心转动的叶轮，分组的原点就是转轴。 */
const createRotor = (
  center: { x: number; y: number },
  blade: { data: string; count: number },
  hubRadius: number,
) => {
  const rotor = new Konva.Group({ name: 'rotor', ...center })
  for (let index = 0; index < blade.count; index += 1) {
    rotor.add(
      new Konva.Path({
        name: 'moving-part',
        data: blade.data,
        rotation: (360 / blade.count) * index,
        ...PART_STROKE,
      }),
    )
  }
  rotor.add(new Konva.Circle({ name: 'moving-part', radius: hubRadius, ...PART_STROKE }))
  for (const point of getCirclePoints(3, hubRadius * 0.62)) {
    rotor.add(new Konva.Circle({ ...point, radius: 2, fill: OUTLINE }))
  }
  rotor.add(new Konva.Circle({ radius: hubRadius * 0.3, fill: OUTLINE }))
  return rotor
}

const createWindow = (center: { x: number; y: number }, radius: number) => [
  new Konva.Circle({ ...center, radius, fill: DARK, stroke: RING, strokeWidth: 5 }),
  new Konva.Circle({ ...center, radius: radius + 3, stroke: OUTLINE, strokeWidth: 1.5 }),
]

const setRotorAngle = (content: Konva.Group, angle: number) => {
  content.findOne<Konva.Group>('.rotor')?.rotation(angle)
}

const FAN_CENTER = { x: 92, y: 108 }
export const fanRenderer = createEquipmentRenderer({
  width: 200,
  height: 200,
  activeKey: 'running',
  motion: 'spin',
  ports: [
    { id: 'outlet', side: 'right', x: 185, y: 53 },
    { id: 'inlet', side: 'left', x: 12, y: 108 },
    { id: 'base', side: 'bottom', x: 92, y: 194 },
  ],
  create: () => [
    new Konva.Path({ data: 'M50 160 L34 190 H150 L134 160 Z', fill: METAL }),
    new Konva.Rect({ x: 22, y: 186, width: 140, height: 8, cornerRadius: 2, fill: OUTLINE }),
    ...createBodyPath(
      'M92 24 H178 V82 H160 C163 90 164 99 164 108 A72 76 0 0 1 92 184 A80 76 0 0 1 12 108 A80 84 0 0 1 92 24 Z',
      'housing',
      shadeVertical(24, 184),
    ),
    ...createBodyRect({ x: 174, y: 17, width: 11, height: 72, cornerRadius: 2 }),
    ...createWindow(FAN_CENTER, 57),
    createRotor(
      FAN_CENTER,
      { data: 'M-5 -14 C2 -26 4 -38 -4 -51 L9 -50 C17 -37 14 -24 6 -13 Z', count: 8 },
      17,
    ),
  ],
  setAngle: setRotorAngle,
})

const PUMP_CENTER = { x: 96, y: 112 }
export const pumpRenderer = createEquipmentRenderer({
  width: 200,
  height: 200,
  activeKey: 'running',
  motion: 'spin',
  ports: [
    { id: 'outlet', side: 'top', x: 146, y: 18 },
    { id: 'inlet', side: 'left', x: 24, y: 112 },
    { id: 'base', side: 'bottom', x: 96, y: 194 },
  ],
  create: () => [
    new Konva.Path({ data: 'M58 160 L42 190 H150 L134 160 Z', fill: METAL }),
    new Konva.Rect({ x: 28, y: 186, width: 136, height: 8, cornerRadius: 2, fill: OUTLINE }),
    ...createBodyPath(
      'M168 30 V112 A72 72 0 0 1 96 184 A72 72 0 0 1 24 112 A70 70 0 0 1 94 42 C106 42 116 45 124 50 V30 Z',
      'housing',
      shadeVertical(30, 184),
    ),
    ...createBodyRect({ x: 116, y: 18, width: 60, height: 13, cornerRadius: 2 }),
    ...getCirclePoints(8, 61).map(
      ({ x, y }) =>
        new Konva.Circle({ x: PUMP_CENTER.x + x, y: PUMP_CENTER.y + y, radius: 2.6, fill: OUTLINE }),
    ),
    ...createWindow(PUMP_CENTER, 50),
    createRotor(
      PUMP_CENTER,
      { data: 'M-4 -10 C10 -18 18 -30 14 -43 L22 -40 C28 -26 18 -11 5 -7 Z', count: 6 },
      14,
    ),
  ],
  setAngle: setRotorAngle,
})

/** 从侧面看，桨叶绕竖轴转动时宽度随角度变化，前后两半明暗不同。 */
const createPaddle = (y: number) => {
  const paddle = new Konva.Group({ name: 'paddle', x: 80, y })
  paddle.add(
    new Konva.Rect({ name: 'moving-part', x: -36, y: -7, width: 72, height: 14, cornerRadius: 3, ...PART_STROKE }),
    new Konva.Rect({ x: -36, y: -7, width: 36, height: 14, cornerRadius: 3, fill: 'rgba(15,23,42,0.4)' }),
  )
  return paddle
}

export const mixerRenderer = createEquipmentRenderer({
  width: 160,
  height: 220,
  activeKey: 'running',
  motion: 'spin',
  ports: [
    { id: 'motor', side: 'top', x: 80, y: 5 },
    { id: 'left', side: 'left', x: 20, y: 90 },
    { id: 'right', side: 'right', x: 140, y: 90 },
    { id: 'bottom', side: 'bottom', x: 80, y: 198 },
  ],
  create: () => [
    ...[30, 122].map((x) => new Konva.Rect({ x, y: 172, width: 8, height: 44, cornerRadius: 1, fill: METAL })),
    new Konva.Rect({ x: 68, y: 38, width: 24, height: 18, fill: METAL }),
    ...createBodyRect({ x: 58, y: 5, width: 44, height: 35, cornerRadius: 4 }, shadeHorizontal(58, 102)),
    ...[68, 76, 84, 92].map(
      (x) => new Konva.Line({ points: [x, 11, x, 34], stroke: 'rgba(15,23,42,0.35)', strokeWidth: 2 }),
    ),
    ...createBodyPath(
      'M20 66 C20 54 46 52 80 52 C114 52 140 54 140 66 V168 C140 188 112 198 80 198 C48 198 20 188 20 168 Z',
      'housing',
      shadeHorizontal(20, 140),
    ),
    new Konva.Rect({ x: 36, y: 76, width: 88, height: 100, cornerRadius: 10, fill: DARK, stroke: RING, strokeWidth: 4 }),
    new Konva.Rect({ name: 'moving-part', x: 77, y: 78, width: 6, height: 80, ...PART_STROKE }),
    createPaddle(112),
    createPaddle(148),
    ...[112, 148].map(
      (y) => new Konva.Rect({ name: 'moving-part', x: 74, y: y - 10, width: 12, height: 20, cornerRadius: 2, ...PART_STROKE }),
    ),
  ],
  setAngle: (content, angle) => {
    content.find<Konva.Group>('.paddle').forEach((paddle, index) => {
      // 上下两层错开 90 度，任何时候都至少有一层看得见。
      paddle.scaleX(Math.cos(((angle + index * 90) * Math.PI) / 180))
    })
  },
})

export const valveRenderer = createEquipmentRenderer({
  width: 200,
  height: 180,
  activeKey: 'opened',
  motion: 'swing',
  ports: [
    { id: 'left', side: 'left', x: 16, y: 122 },
    { id: 'right', side: 'right', x: 184, y: 122 },
    { id: 'motor', side: 'top', x: 100, y: 12 },
  ],
  create: () => [
    new Konva.Rect({ x: 93, y: 56, width: 14, height: 30, fill: METAL, stroke: OUTLINE, strokeWidth: 1.5 }),
    ...createBodyRect({ x: 62, y: 12, width: 76, height: 46, cornerRadius: 8 }),
    new Konva.Circle({ name: 'moving-part', x: 100, y: 35, radius: 9, stroke: RING, strokeWidth: 3 }),
    ...createBodyPath('M30 84 H170 V160 H30 Z', 'housing', shadeVertical(84, 160)),
    ...[16, 168].flatMap((x) => createBodyRect({ x, y: 74, width: 16, height: 96, cornerRadius: 2 })),
    new Konva.Rect({ x: 44, y: 95, width: 112, height: 54, cornerRadius: 6, fill: DARK, stroke: RING, strokeWidth: 4 }),
    (() => {
      // 角度为 0 时阀板竖直，挡住管道；90 度时与管道平行。
      const disc = new Konva.Group({ name: 'disc', x: 100, y: 122 })
      disc.add(
        new Konva.Rect({ name: 'moving-part', x: -5, y: -25, width: 10, height: 50, cornerRadius: 5, ...PART_STROKE }),
        new Konva.Circle({ radius: 4, fill: OUTLINE }),
      )
      return disc
    })(),
  ],
  setAngle: (content, angle) => {
    content.findOne<Konva.Group>('.disc')?.rotation(angle)
  },
})
