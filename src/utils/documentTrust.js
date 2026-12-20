const parseOrigin = (value, base) => {
  try {
    const url = new URL(value, base)
    return ['http:', 'https:'].includes(url.protocol) ? url.origin : ''
  } catch {
    return ''
  }
}

// 远程画面文档可以携带任意命令，只有同源或显式信任的来源才允许下发。
export const isTrustedDocumentUrl = (url, { pageUrl, trustedOrigins = '' } = {}) => {
  const origin = parseOrigin(url, pageUrl)
  if (!origin) return false
  if (origin === parseOrigin(pageUrl)) return true

  return String(trustedOrigins ?? '')
    .split(',')
    .map((item) => parseOrigin(item.trim()))
    .some((trusted) => trusted === origin)
}
