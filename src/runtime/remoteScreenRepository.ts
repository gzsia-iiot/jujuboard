import { parseBoardDocument, ScreenError } from '../utils/boardDocuments.ts'
import type { ScreenErrorReason } from '../utils/boardDocuments.ts'
import { ScreenInUseError } from './screenRepository.ts'
import type { ScreenReference, ScreenRepository, ScreenVersion } from './screenRepository.ts'

export interface RemoteScreenRepositoryOptions {
  /** 画面接口的地址，例如 https://example.com/api/screens。 */
  url: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  /** 保存的内容可能较大，需要更长时间。 */
  saveTimeoutMs?: number
}

interface RequestOptions {
  method?: string
  body?: unknown
  timeoutMs: number
  /** 404 和 409 的含义由具体操作决定。 */
  onStatus?: Record<number, (payload: Record<string, unknown>) => ScreenError>
}

const UNRECOGNIZED = '画面接口返回的内容无法识别，请检查接口地址'

const toRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
const toText = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const toReason = (status: number): ScreenErrorReason => {
  // 请求超时、请求过多和服务器出错，稍后可能恢复。
  if (status === 408 || status === 429 || status >= 500) return 'unavailable'
  return 'rejected'
}

const describeStatus = (status: number) => {
  if (status === 413) return '画面过大，请减少或缩小图片后再保存'
  if (toReason(status) === 'unavailable') return `服务器出错（HTTP ${status}）`
  return `服务器拒绝了请求（HTTP ${status}）`
}

const toVersion = (value: unknown): ScreenVersion => {
  const { revision, updatedAt } = toRecord(value)
  // 没有版本号时无法检查冲突，继续保存可能覆盖他人的修改。
  if (!Number.isInteger(revision)) throw new ScreenError('rejected', UNRECOGNIZED)
  return { revision: revision as number, updatedAt: toText(updatedAt) }
}

const toReferences = (value: unknown): ScreenReference[] =>
  (Array.isArray(value) ? value : []).map(toRecord).flatMap(({ screenId, title }) => {
    const id = toText(screenId)
    return id ? [{ screenId: id, title: toText(title) || id }] : []
  })

/** 画面保存在后端，接口说明见 docs/后端接口.md。 */
export const createRemoteScreenRepository = ({
  url,
  fetchImpl = (...args) => globalThis.fetch(...args),
  timeoutMs = 10_000,
  saveTimeoutMs = 30_000,
}: RemoteScreenRepositoryOptions): ScreenRepository => {
  const baseUrl = url.trim().replace(/\/+$/, '')

  const getScreenUrl = (screenId: string) => {
    // 浏览器会把 . 和 .. 当作上级路径，请求会发到其他接口。
    if (/^\.{1,2}$/.test(screenId)) throw new ScreenError('rejected', `画面标识 ${screenId} 无效`)
    return `${baseUrl}/${encodeURIComponent(screenId)}`
  }

  const request = async (
    address: string,
    { method = 'GET', body, timeoutMs: timeout, onStatus = {} }: RequestOptions,
  ): Promise<unknown> => {
    const signal = AbortSignal.timeout(timeout)
    let response: Response
    let text: string
    try {
      response = await fetchImpl(address, {
        method,
        signal,
        // 避免浏览器显示缓存中的旧画面。
        cache: 'no-cache',
        ...(body === undefined
          ? {}
          : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      })
      text = await response.text()
    } catch (error) {
      const message = signal.aborted ? '服务器没有响应' : '无法访问服务器，请检查网络'
      throw new ScreenError('unavailable', message, { cause: error })
    }

    let payload: unknown
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = undefined
    }
    if (response.ok) {
      if (payload === undefined) throw new ScreenError('rejected', UNRECOGNIZED)
      return payload
    }

    const { status } = response
    const details = toRecord(payload)
    const toError = onStatus[status]
    if (toError) throw toError(details)
    throw new ScreenError(toReason(status), toText(details.message) || describeStatus(status))
  }

  return {
    list: async () => {
      const payload = await request(baseUrl, {
        timeoutMs,
        onStatus: { 404: () => new ScreenError('rejected', '没有找到画面接口，请检查接口地址') },
      })
      if (!Array.isArray(payload)) throw new ScreenError('rejected', UNRECOGNIZED)
      return payload.map(toRecord).flatMap((item) => {
        const screenId = toText(item.screenId)
        if (!screenId) return []
        return [
          {
            screenId,
            title: toText(item.title) || screenId,
            nodeCount: Number.isInteger(item.nodeCount) ? (item.nodeCount as number) : 0,
            error: '',
            ...toVersion(item),
          },
        ]
      })
    },

    read: async (screenId) => {
      const payload = await request(getScreenUrl(screenId), {
        timeoutMs,
        onStatus: { 404: () => new ScreenError('missing', `未找到画面 ${screenId}`) },
      })
      const version = toVersion(payload)
      try {
        const document = parseBoardDocument(toRecord(payload).document)
        // 以请求的标识为准，内容中的标识不同时，保存会覆盖另一个画面。
        document.meta.screenId = screenId
        return { document, ...version }
      } catch (error) {
        const message = error instanceof Error ? error.message : '未知错误'
        throw new ScreenError('unreadable', message, { cause: error })
      }
    },

    create: async (document) => {
      const { screenId } = document.meta
      // 只检查标识：不能创建之后无法访问的画面。
      getScreenUrl(screenId)
      return toVersion(
        await request(baseUrl, {
          method: 'POST',
          body: { document },
          timeoutMs: saveTimeoutMs,
          onStatus: {
            409: () => new ScreenError('exists', `标识 ${screenId} 已被其他画面使用`),
          },
        }),
      )
    },

    save: async (document, revision) => {
      const { screenId } = document.meta
      return toVersion(
        await request(getScreenUrl(screenId), {
          method: 'PUT',
          body: { document, revision },
          timeoutMs: saveTimeoutMs,
          onStatus: {
            404: () => new ScreenError('missing', `画面 ${screenId} 已被删除`),
            409: () => new ScreenError('conflict', '画面已被修改'),
          },
        }),
      )
    },

    remove: async (screenId, revision, { force = false } = {}) => {
      const query = new URLSearchParams({ revision: String(revision) })
      if (force) query.set('force', 'true')
      try {
        await request(`${getScreenUrl(screenId)}?${query}`, {
          method: 'DELETE',
          timeoutMs,
          onStatus: {
            404: () => new ScreenError('missing', `画面 ${screenId} 已被删除`),
            409: ({ code, usedBy }) =>
              code === 'in-use'
                ? new ScreenInUseError(toReferences(usedBy))
                : new ScreenError('conflict', '画面已被修改'),
          },
        })
      } catch (error) {
        // 别人已经删除，或者上一次删除成功但没有收到响应。
        if (error instanceof ScreenError && error.reason === 'missing') return
        throw error
      }
    },
  }
}
