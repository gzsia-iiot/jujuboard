const DEFAULT_PREVIEW_ROUTE = 'preview'

let customScreenResolver = null

const normalizeString = (value) => {
  return typeof value === 'string' ? value.trim() : ''
}

export const normalizeVisitedScreenIds = (value) => {
  if (Array.isArray(value)) {
    return [...new Set(value.map((item) => normalizeString(item)).filter(Boolean))]
  }

  const rawValue = normalizeString(value)
  if (!rawValue) {
    return []
  }

  return [
    ...new Set(
      rawValue
        .split(',')
        .map((item) => normalizeString(item))
        .filter(Boolean),
    ),
  ]
}

const createResolverResult = ({
  sourceKind = 'screen',
  src = '',
  targetScreenId = '',
  error = '',
} = {}) => ({
  sourceKind,
  src,
  targetScreenId,
  error,
})

const buildPreviewUrl = (screenId, runtimeContext = {}, previewRoute = DEFAULT_PREVIEW_ROUTE) => {
  const currentUrl = typeof window !== 'undefined' ? window.location.href : 'http://localhost/'
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
  const previewUrl = new URL(`${import.meta.env.BASE_URL}${previewRoute}`, `${baseUrl}/`)
  const visitedScreenIds = normalizeVisitedScreenIds(runtimeContext.visitedScreenIds)

  previewUrl.searchParams.set('screenId', screenId)

  if (visitedScreenIds.length) {
    previewUrl.searchParams.set('visitedScreens', visitedScreenIds.join(','))
  }

  return new URL(previewUrl.toString(), currentUrl).toString()
}

const defaultScreenResolver = ({
  sourceKind,
  screenId,
  url,
  runtimeContext,
  previewRoute,
} = {}) => {
  const nextSourceKind = normalizeString(sourceKind) || 'screen'
  const nextUrl = normalizeString(url)
  const nextScreenId = normalizeString(screenId)
  const currentScreenId = normalizeString(runtimeContext?.screenId)
  const visitedScreenIds = normalizeVisitedScreenIds(runtimeContext?.visitedScreenIds)

  if (nextSourceKind === 'url') {
    if (!nextUrl) {
      return createResolverResult({
        sourceKind: nextSourceKind,
        error: '请填写目标地址',
      })
    }

    return createResolverResult({
      sourceKind: nextSourceKind,
      src: nextUrl,
    })
  }

  if (!nextScreenId) {
    return createResolverResult({
      sourceKind: nextSourceKind,
      error: '请填写画面标识',
    })
  }

  if (nextScreenId === currentScreenId || visitedScreenIds.includes(nextScreenId)) {
    return createResolverResult({
      sourceKind: nextSourceKind,
      targetScreenId: nextScreenId,
      error: '检测到循环嵌套，已阻止加载当前画面',
    })
  }

  return createResolverResult({
    sourceKind: nextSourceKind,
    targetScreenId: nextScreenId,
    src: buildPreviewUrl(
      nextScreenId,
      {
        ...runtimeContext,
        visitedScreenIds: [...visitedScreenIds, currentScreenId].filter(Boolean),
      },
      previewRoute,
    ),
  })
}

export const registerScreenResolver = (resolver) => {
  customScreenResolver = typeof resolver === 'function' ? resolver : null
}

export const resolveScreenTarget = (options = {}) => {
  const resolver = customScreenResolver || defaultScreenResolver
  const resolvedTarget = resolver(options)

  if (!resolvedTarget || typeof resolvedTarget !== 'object') {
    return createResolverResult({
      error: '画面解析器返回了无效结果',
    })
  }

  return createResolverResult(resolvedTarget)
}
