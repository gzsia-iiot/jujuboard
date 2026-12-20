export interface RoutePoint {
  x: number
  y: number
}

export interface RouteRect extends RoutePoint {
  width: number
  height: number
}

export interface RouteEnd {
  point: RoutePoint
  /** 从设备出来的方向，没有连接设备时为空。 */
  direction?: RoutePoint
  /** 所连设备占据的范围，线条尽量不从上面穿过。 */
  body?: RouteRect
}

/** 离开设备后先直走的距离，也是绕过设备时留出的空隙。 */
const CLEARANCE = 30
const BEND_COST = 50
const CROSSING_COST = 10_000
/** 两点相差不到半个像素时视为对齐。 */
const ALIGNED = 0.5
const DIRECTIONS: RoutePoint[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
]

const isSame = (left: RoutePoint, right: RoutePoint) =>
  Math.abs(left.x - right.x) < 0.01 && Math.abs(left.y - right.y) < 0.01

const move = ({ x, y }: RoutePoint, direction: RoutePoint, distance: number) => ({
  x: x + direction.x * distance,
  y: y + direction.y * distance,
})

/** 直走到设备范围之外需要的距离。 */
const getExitLength = ({ point, direction, body }: RouteEnd) => {
  if (!direction) return 0
  if (!body) return CLEARANCE
  const edge = direction.x
    ? (direction.x > 0 ? body.x + body.width - point.x : point.x - body.x)
    : (direction.y > 0 ? body.y + body.height - point.y : point.y - body.y)
  return Math.max(0, edge) + CLEARANCE
}

/** 线段是否从范围内部穿过，沿着边缘走不算。 */
const isCrossing = (from: RoutePoint, to: RoutePoint, rect: RouteRect) =>
  Math.max(from.x, to.x) > rect.x + 1 &&
  Math.min(from.x, to.x) < rect.x + rect.width - 1 &&
  Math.max(from.y, to.y) > rect.y + 1 &&
  Math.min(from.y, to.y) < rect.y + rect.height - 1

/** 去掉重复的点和同一直线中间的点。 */
const simplify = (points: RoutePoint[]) => {
  const result: RoutePoint[] = []
  for (const point of points) {
    if (result.length && isSame(result[result.length - 1]!, point)) continue
    const [before, middle] = result.slice(-2)
    const isStraight =
      before &&
      middle &&
      ((Math.abs(before.x - middle.x) < 0.01 && Math.abs(middle.x - point.x) < 0.01) ||
        (Math.abs(before.y - middle.y) < 0.01 && Math.abs(middle.y - point.y) < 0.01))
    if (isStraight) result.pop()
    result.push(point)
  }
  return result
}

const uniqueSorted = (values: number[]) =>
  [...values].sort((a, b) => a - b).filter((value, index, all) => !index || value - all[index - 1]! >= 0.01)

interface SearchState {
  column: number
  row: number
  direction: number
  cost: number
  previous: SearchState | null
  done: boolean
}

/** 在可能拐弯的横线和竖线组成的网格上，查找又短又少拐弯的路线。 */
const search = (
  from: RoutePoint,
  to: RoutePoint,
  leave: RoutePoint | undefined,
  arrive: RoutePoint | undefined,
  bodies: RouteRect[],
): RoutePoint[] | null => {
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
  const xs = uniqueSorted([
    from.x, to.x, middle.x,
    ...bodies.flatMap(({ x, width }) => [x - CLEARANCE, x + width + CLEARANCE]),
  ])
  const ys = uniqueSorted([
    from.y, to.y, middle.y,
    ...bodies.flatMap(({ y, height }) => [y - CLEARANCE, y + height + CLEARANCE]),
  ])
  const findIndex = (values: number[], value: number) =>
    values.findIndex((item) => Math.abs(item - value) < 0.01)
  const indexOfDirection = (direction: RoutePoint | undefined) =>
    DIRECTIONS.findIndex(({ x, y }) => x === direction?.x && y === direction?.y)
  const goal = { column: findIndex(xs, to.x), row: findIndex(ys, to.y) }
  const arriveIndex = indexOfDirection(arrive)

  const states = new Map<string, SearchState>()
  const visit = (state: Omit<SearchState, 'done'>) => {
    const key = `${state.column},${state.row},${state.direction}`
    const known = states.get(key)
    if (known && known.cost <= state.cost) return
    states.set(key, { ...state, done: false })
  }
  visit({
    column: findIndex(xs, from.x),
    row: findIndex(ys, from.y),
    direction: indexOfDirection(leave),
    cost: 0,
    previous: null,
  })

  let best: SearchState | null = null
  for (;;) {
    let current: SearchState | null = null
    for (const state of states.values()) {
      if (!state.done && (!current || state.cost < current.cost)) current = state
    }
    if (!current || (best && current.cost >= best.cost)) break
    current.done = true
    const origin = { x: xs[current.column]!, y: ys[current.row]! }

    if (current.column === goal.column && current.row === goal.row) {
      const { direction } = current
      // 到达时的方向与接口朝向相同，表示要原路折回。
      const isReversed = direction >= 0 && direction === arriveIndex
      if (!isReversed) {
        const isBend = arriveIndex >= 0 && direction !== (arriveIndex ^ 1)
        const cost = current.cost + (isBend ? BEND_COST : 0)
        if (!best || cost < best.cost) best = { ...current, cost }
      }
    }

    DIRECTIONS.forEach((step, direction) => {
      // 相邻的两个方向相反，不能原路折回。
      if (current.direction >= 0 && direction === (current.direction ^ 1)) return
      const column = current.column + step.x
      const row = current.row + step.y
      if (column < 0 || row < 0 || column >= xs.length || row >= ys.length) return
      const target = { x: xs[column]!, y: ys[row]! }
      const length = Math.abs(target.x - origin.x) + Math.abs(target.y - origin.y)
      const isBend = current.direction >= 0 && direction !== current.direction
      // 其他条件相同时在中间拐弯，比紧贴着一侧的设备好看。
      const isCentered = step.x ? target.y === middle.y : target.x === middle.x
      const crossings = bodies.filter((body) => isCrossing(origin, target, body)).length
      visit({
        column,
        row,
        direction,
        cost:
          current.cost +
          length * (isCentered ? 1 : 1.001) +
          (isBend ? BEND_COST : 0) +
          crossings * CROSSING_COST,
        previous: current,
      })
    })
  }
  if (!best) return null
  const path: RoutePoint[] = []
  for (let state: SearchState | null = best; state; state = state.previous) {
    path.unshift({ x: xs[state.column]!, y: ys[state.row]! })
  }
  return path
}

/** 计算只有水平和垂直线段的路线，结果包含两端。 */
export const createOrthogonalRoute = (start: RouteEnd, end: RouteEnd): RoutePoint[] => {
  const dx = end.point.x - start.point.x
  const dy = end.point.y - start.point.y
  const isFacing = (from: RouteEnd, x: number, y: number) =>
    !from.direction || from.direction.x * x + from.direction.y * y > 0
  const isLevel = Math.abs(dy) < ALIGNED || Math.abs(dx) < ALIGNED
  if (isLevel && isFacing(start, dx, dy) && isFacing(end, -dx, -dy)) {
    return [start.point, end.point]
  }

  let startLength = getExitLength(start)
  let endLength = getExitLength(end)
  const { direction } = start
  if (direction && end.direction && direction.x === -end.direction.x && direction.y === -end.direction.y) {
    // 两个接口相对但离得很近时，缩短直走的距离，避免来回折返。
    const gap = dx * direction.x + dy * direction.y
    const total = startLength + endLength
    if (gap > 0 && gap < total) {
      startLength *= gap / total
      endLength *= gap / total
    }
  }
  const from = direction ? move(start.point, direction, startLength) : start.point
  const to = end.direction ? move(end.point, end.direction, endLength) : end.point
  const bodies = [start.body, end.body].filter((body) => body !== undefined)
  const path = search(from, to, direction, end.direction, bodies) ?? [from, { x: to.x, y: from.y }, to]
  return simplify([start.point, ...path, end.point])
}
