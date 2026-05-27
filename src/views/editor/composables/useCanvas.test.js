import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createBoundsSnapStops,
  findNearestSnapGuide,
  getSnapThresholdForScale,
} from './snapGuides.js'

test('getSnapThresholdForScale converts viewport distance to canvas distance', () => {
  assert.equal(getSnapThresholdForScale(1), 8)
  assert.equal(getSnapThresholdForScale(2), 4)
  assert.equal(getSnapThresholdForScale(0.5), 16)
})

test('createBoundsSnapStops exposes edge and center anchors for x axis', () => {
  assert.deepEqual(
    createBoundsSnapStops({ x: 100, y: 40, width: 60, height: 20 }, 'x').map((stop) => ({
      key: stop.key,
      value: stop.value,
      label: stop.label,
    })),
    [
      { key: 'start', value: 100, label: '左边缘' },
      { key: 'center', value: 130, label: '水平中心' },
      { key: 'end', value: 160, label: '右边缘' },
    ],
  )
})

test('findNearestSnapGuide snaps to the closest candidate within threshold', () => {
  const match = findNearestSnapGuide({
    bounds: { x: 97, y: 40, width: 50, height: 30 },
    axis: 'x',
    threshold: 4,
    candidates: [
      { value: 120, label: '目标中心', kind: 'element' },
      { value: 150, label: '目标右边缘', kind: 'element' },
    ],
  })

  assert.ok(match)
  assert.equal(match.delta, -2)
  assert.equal(match.guideValue, 120)
  assert.equal(match.source.key, 'center')
  assert.equal(match.target.label, '目标中心')
  assert.equal(match.snappedStart, 95)
})
