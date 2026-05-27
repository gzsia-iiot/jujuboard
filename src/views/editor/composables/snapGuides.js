const SNAP_VIEWPORT_DISTANCE = 8

const AXIS_STOP_DEFINITIONS = {
  x: [
    { key: 'start', ratio: 0, label: '左边缘' },
    { key: 'center', ratio: 0.5, label: '水平中心' },
    { key: 'end', ratio: 1, label: '右边缘' },
  ],
  y: [
    { key: 'start', ratio: 0, label: '上边缘' },
    { key: 'center', ratio: 0.5, label: '垂直中心' },
    { key: 'end', ratio: 1, label: '下边缘' },
  ],
}

const getAxisStart = (bounds, axis) => (axis === 'x' ? bounds.x : bounds.y)
const getAxisSize = (bounds, axis) => (axis === 'x' ? bounds.width : bounds.height)

export const getSnapThresholdForScale = (scaleValue, viewportDistance = SNAP_VIEWPORT_DISTANCE) => {
  const safeScale = Number.isFinite(scaleValue) && scaleValue > 0 ? scaleValue : 1
  return viewportDistance / safeScale
}

export const createBoundsSnapStops = (bounds, axis, options = {}) => {
  if (
    !bounds ||
    !Number.isFinite(getAxisStart(bounds, axis)) ||
    !Number.isFinite(getAxisSize(bounds, axis))
  ) {
    return []
  }

  const start = getAxisStart(bounds, axis)
  const size = getAxisSize(bounds, axis)
  const definitions = AXIS_STOP_DEFINITIONS[axis] || []

  return definitions.map((definition) => ({
    axis,
    key: definition.key,
    kind: options.kind || 'element',
    label: options.labels?.[definition.key] || definition.label,
    sourceId: options.sourceId || '',
    value: start + size * definition.ratio,
  }))
}

export const findNearestSnapGuide = ({ bounds, axis, candidates = [], threshold = 0 } = {}) => {
  if (!Number.isFinite(threshold) || threshold < 0) {
    return null
  }

  const sourceStops = createBoundsSnapStops(bounds, axis, { kind: 'selection' })
  if (!sourceStops.length || !candidates.length) {
    return null
  }

  const axisStart = getAxisStart(bounds, axis)
  let bestMatch = null

  sourceStops.forEach((sourceStop) => {
    candidates.forEach((candidate) => {
      if (!candidate || !Number.isFinite(candidate.value)) {
        return
      }

      const delta = candidate.value - sourceStop.value
      const distance = Math.abs(delta)
      if (distance > threshold) {
        return
      }

      if (
        !bestMatch ||
        distance < bestMatch.distance ||
        (distance === bestMatch.distance && candidate.kind === 'canvas')
      ) {
        bestMatch = {
          axis,
          delta,
          distance,
          guideValue: candidate.value,
          snappedStart: axisStart + delta,
          source: sourceStop,
          target: candidate,
        }
      }
    })
  })

  return bestMatch
}
