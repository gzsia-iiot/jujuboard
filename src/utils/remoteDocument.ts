import { BoardDocumentError, ScreenError, parseBoardDocument } from './boardDocuments.ts'

/** 请求超时和请求过多，稍后重试可能成功。 */
const TEMPORARY_STATUSES = new Set([408, 429])

/** 读取远程画面文档。失败时抛出 BoardDocumentError，message 可直接展示给用户。 */
export const fetchBoardDocument = async (
  url: string,
  fetchImpl: typeof fetch = globalThis.fetch,
) => {
  try {
    const response = await fetchImpl(url)
    if (!response.ok) {
      const message = `请求画面文档失败（HTTP ${response.status}）`
      if (TEMPORARY_STATUSES.has(response.status) || response.status >= 500) {
        throw new ScreenError('unavailable', message)
      }
      throw new BoardDocumentError(message)
    }
    return {
      document: parseBoardDocument(await response.json()),
      /** 重定向之后的实际地址。 */
      url: response.url || url,
    }
  } catch (error) {
    if (error instanceof BoardDocumentError) throw error
    if (error instanceof SyntaxError) {
      throw new BoardDocumentError('该地址返回的不是画面文档', { cause: error })
    }
    // 浏览器不区分断网、地址错误和跨域拦截。
    throw new ScreenError('unavailable', '无法访问画面地址，请检查网络或地址', { cause: error })
  }
}
