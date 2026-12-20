import test from 'node:test'
import assert from 'node:assert/strict'
import { createOrthogonalRoute } from './orthogonalRoute.ts'
import type { RouteEnd, RoutePoint, RouteRect } from './orthogonalRoute.ts'

type Pair = [number, number]
const RIGHT = { x: 1, y: 0 }
const LEFT = { x: -1, y: 0 }
const UP = { x: 0, y: -1 }
const DOWN = { x: 0, y: 1 }

const end = (x: number, y: number, direction?: RoutePoint, body?: RouteRect): RouteEnd => ({
  point: { x, y },
  direction,
  body,
})
const route = (start: RouteEnd, finish: RouteEnd) =>
  createOrthogonalRoute(start, finish).map(({ x, y }): Pair => [x, y])

test('facing ports are joined straight or with one step in the middle', () => {
  assert.deepEqual(route(end(0, 0, RIGHT), end(200, 0, LEFT)), [[0, 0], [200, 0]])
  assert.deepEqual(route(end(0, 0, RIGHT), end(200, 80, LEFT)), [[0, 0], [100, 0], [100, 80], [200, 80]])
  // 离得很近时也不会来回折返。
  assert.deepEqual(route(end(0, 0, RIGHT), end(20, 80, LEFT)), [[0, 0], [10, 0], [10, 80], [20, 80]])
})

test('free ends use at most one bend', () => {
  assert.deepEqual(route(end(0, 0), end(100, 0)), [[0, 0], [100, 0]])
  assert.equal(route(end(0, 0), end(100, 50)).length, 3)
  assert.deepEqual(route(end(0, 0, RIGHT), end(100, 50)), [[0, 0], [100, 0], [100, 50]])
  assert.deepEqual(route(end(5, 5), end(5, 5)), [[5, 5], [5, 5]])
})

test('every route is orthogonal, leaves outwards and avoids both devices', () => {
  const sides = [RIGHT, LEFT, UP, DOWN]
  const createEnd = (x: number, y: number, side: RoutePoint) =>
    end(x + side.x * 50, y + side.y * 50, side, { x: x - 50, y: y - 50, width: 100, height: 100 })
  for (const [x, y] of [[300, 0], [300, 200], [0, 300], [-300, 180], [-250, -260], [160, 30]] as Pair[]) {
    for (const from of sides) {
      for (const to of sides) {
        const start = createEnd(0, 0, from)
        const finish = createEnd(x, y, to)
        const points = createOrthogonalRoute(start, finish)
        const name = JSON.stringify({ x, y, from, to, points })
        assert.deepEqual([points[0], points[points.length - 1]], [start.point, finish.point], name)
        assert.ok(points.length <= 6, name)
        points.slice(1).forEach((point, index) => {
          const before = points[index]!
          assert.ok(point.x === before.x || point.y === before.y, name)
          for (const body of [start.body!, finish.body!]) {
            const isInside =
              Math.max(point.x, before.x) > body.x + 1 &&
              Math.min(point.x, before.x) < body.x + 99 &&
              Math.max(point.y, before.y) > body.y + 1 &&
              Math.min(point.y, before.y) < body.y + 99
            assert.equal(isInside, false, name)
          }
        })
        const leaves = (near: RoutePoint, next: RoutePoint, side: RoutePoint) =>
          (next.x - near.x) * side.x + (next.y - near.y) * side.y > 0
        assert.ok(leaves(points[0]!, points[1]!, from), name)
        assert.ok(leaves(points[points.length - 1]!, points[points.length - 2]!, to), name)
      }
    }
  }
})
