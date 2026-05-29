import { resolveNodeBindings } from './propertyBindings'

const normalizeScreenId = (screenId) => {
  return typeof screenId === 'string' ? screenId.trim() : ''
}

export const createRuntimeContext = ({ mode, screenId, visitedScreenIds = [], ...rest } = {}) => {
  const normalizedScreenId = normalizeScreenId(screenId)
  const normalizedVisitedScreenIds = Array.from(
    new Set(visitedScreenIds.map((item) => normalizeScreenId(item)).filter(Boolean)),
  )

  return {
    ...rest,
    mode: mode === 'preview' ? 'preview' : 'editor',
    screenId: normalizedScreenId,
    visitedScreenIds: normalizedVisitedScreenIds,
  }
}

export const createNodeRenderConfig = (
  node,
  runtimeContext,
  draggable = false,
  runtimeData = {},
) => {
  const resolvedNode = resolveNodeBindings(node, runtimeData)

  return {
    ...resolvedNode,
    draggable,
    runtimeContext,
  }
}
