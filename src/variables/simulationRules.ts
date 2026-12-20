export type SimulationValue = boolean | number | string
/**
 * 由时间（秒）算出仿真值。不使用随机数：同一时刻在任何页面都得到同一个值，
 * 主画面、弹窗和 Iframe 才能保持一致。
 */
export type SimulationRule = (seconds: number) => SimulationValue

const round = (value: number, decimals: number) => Number(value.toFixed(decimals))

/** 在范围内平滑起伏，period 为一个来回的秒数。 */
export const wave =
  (min: number, max: number, period = 60) =>
  (seconds: number) =>
    round(
      min + ((max - min) * (1 + Math.sin((seconds * 2 * Math.PI) / period))) / 2,
      max - min < 10 ? 2 : 1,
    )

/** 先接通 onSeconds 秒，再断开 offSeconds 秒。 */
export const toggle =
  (onSeconds: number, offSeconds = onSeconds) =>
  (seconds: number) =>
    seconds % (onSeconds + offSeconds) < onSeconds

export const fixed =
  <T extends SimulationValue>(value: T) =>
  () =>
    value

/** 每 2 秒增加 1，满 2 小时后从头开始。 */
const productionCount = (seconds: number) => 100 + Math.floor((seconds % 7200) / 2)
const productionDefective = (seconds: number) => Math.floor(productionCount(seconds) * 0.03)
const productionQualified = (seconds: number) =>
  productionCount(seconds) - productionDefective(seconds)

/** 互相关联的数量由产量算出，避免出现合格数量大于生产数量。 */
export const production = {
  count: productionCount,
  defective: productionDefective,
  qualified: productionQualified,
  rate: (seconds: number) =>
    round((productionQualified(seconds) / productionCount(seconds)) * 100, 1),
}

const voltage = wave(370, 390, 90)
const current = wave(20, 60, 70)

export const energy = {
  voltage,
  current,
  /** 三相功率，功率因数取 0.85。 */
  power: (seconds: number) =>
    round((Math.sqrt(3) * voltage(seconds) * current(seconds) * 0.85) / 1000, 1),
}

/**
 * 每 2 分钟一轮：运行 90 秒后停机，停机期间故障 10 秒。停机时转速和压力为 0。
 * offset 错开各台的时间，避免同时启停。
 */
export const createPumpSimulation = (offset: number) => {
  const at = (seconds: number) => (seconds + offset) % 120
  const running = (seconds: number) => at(seconds) < 90
  const whenRunning = (rule: (seconds: number) => number) => (seconds: number) =>
    running(seconds) ? rule(seconds + offset) : 0
  return {
    running,
    fault: (seconds: number) => at(seconds) >= 95 && at(seconds) < 105,
    speed: whenRunning(wave(1400, 1480, 50)),
    temperature: (seconds: number) => wave(40, 75, 80)(seconds + offset),
    pressure: whenRunning(wave(0.4, 0.6, 40)),
  }
}

const DEFAULT_RANGE: [number, number] = [0, 100]
const UNIT_RANGES: Record<string, [number, number]> = {
  '°c': [20, 80],
  '℃': [20, 80],
  v: [210, 230],
  a: [0, 50],
  hz: [49, 51],
  rpm: [0, 1500],
  mpa: [0, 1],
  kpa: [0, 500],
  bar: [0, 10],
  'mm/s': [0, 10],
}

const getOffset = (id: string) =>
  [...id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 997, 7)

/** 没有专门规则的变量按类型和单位选择，并错开起点，避免所有图元同步变化。 */
export const createDefaultSimulation = ({
  id,
  dataType,
  unit = '',
}: {
  id: string
  dataType: 'text' | 'number' | 'boolean'
  unit?: string
}): SimulationRule => {
  if (dataType === 'text') return fixed('仿真文字')
  const rule =
    dataType === 'boolean'
      ? toggle(15)
      : wave(...(UNIT_RANGES[unit.trim().toLowerCase()] ?? DEFAULT_RANGE))
  const offset = getOffset(id)
  return (seconds) => rule(seconds + offset)
}
