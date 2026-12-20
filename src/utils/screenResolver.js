import { stringifyScreenParams } from '../core/actions/screenParams.ts'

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

const isHttpUrl = (url) => {
  try {
    const base = typeof window !== 'undefined' ? window.location.href : 'http://localhost/'
    return ['http:', 'https:'].includes(new URL(url, base).protocol)
  } catch {
    return false
  }
}

const buildPreviewUrl = (
  screenId,
  params = {},
  runtimeContext = {},
  previewRoute = DEFAULT_PREVIEW_ROUTE,
) => {
  const currentUrl = typeof window !== 'undefined' ? window.location.href : 'http://localhost/'
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
  const previewUrl = new URL(`${import.meta.env.BASE_URL}${previewRoute}`, `${baseUrl}/`)
  const visitedScreenIds = normalizeVisitedScreenIds(runtimeContext.visitedScreenIds)

  previewUrl.searchParams.set('screenId', screenId)

  const paramsText = stringifyScreenParams(params)
  if (paramsText) previewUrl.searchParams.set('params', paramsText)

  // 仿真预览中打开的画面也必须是仿真，不能连到真实设备。
  if (runtimeContext.simulate) previewUrl.searchParams.set('simulate', '1')

  if (visitedScreenIds.length) {
    previewUrl.searchParams.set('visitedScreens', visitedScreenIds.join(','))
  }

  return new URL(previewUrl.toString(), currentUrl).toString()
}

const defaultScreenResolver = ({
  sourceKind,
  screenId,
  url,
  params,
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

    if (!isHttpUrl(nextUrl)) {
      return createResolverResult({
        sourceKind: nextSourceKind,
        error: '仅支持 http 或 https 地址',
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
      error: '请选择画面',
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
      params,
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
