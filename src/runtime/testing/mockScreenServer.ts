import { normalizeBoardDocument } from '../../utils/boardDocuments.ts'
import { getReferencedScreenIds } from '../../utils/screenReferences.ts'

interface StoredScreen {
  document: { meta: { screenId: string; title: string }; nodes: unknown[] }
  revision: number
  updatedAt: string
  deleted: boolean
}

/** 按 docs/后端接口.md 实现的画面接口，只用于测试。 */
export const createMockScreenServer = () => {
  const screens = new Map<string, StoredScreen>()
  const reply = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status })
  const write = (document: StoredScreen['document'], revision: number) => {
    const version = { revision, updatedAt: new Date().toISOString() }
    screens.set(document.meta.screenId, { document, ...version, deleted: false })
    return version
  }

  const handle: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input))
    const body = init.body ? JSON.parse(String(init.body)) : {}
    const screenId = decodeURIComponent(url.pathname.split('/').slice(3).join('/'))
    const method = init.method ?? 'GET'
    const listed = [...screens.values()].filter(({ deleted }) => !deleted)

    if (!screenId) {
      if (method === 'POST') {
        const saved = screens.get(body.document.meta.screenId)
        if (saved && !saved.deleted) return reply(409, { code: 'exists', message: '标识已存在' })
        return reply(201, write(body.document, (saved?.revision ?? 0) + 1))
      }
      return reply(
        200,
        listed.map(({ document, revision, updatedAt }) => ({
          ...document.meta,
          nodeCount: document.nodes.length,
          revision,
          updatedAt,
        })),
      )
    }

    const saved = screens.get(screenId)
    if (!saved || saved.deleted) return reply(404, { code: 'not-found', message: '画面不存在' })
    const { document, revision, updatedAt } = saved
    if (method === 'GET') return reply(200, { document, revision, updatedAt })

    const expected = method === 'PUT' ? body.revision : Number(url.searchParams.get('revision'))
    if (expected !== revision) {
      return reply(409, { code: 'revision-conflict', message: '画面已被修改', revision, updatedAt })
    }
    if (method === 'PUT') return reply(200, write(body.document, revision + 1))

    const usedBy = listed
      .filter(
        (item) =>
          item !== saved &&
          getReferencedScreenIds(normalizeBoardDocument(item.document)).has(screenId),
      )
      .map((item) => item.document.meta)
    if (usedBy.length && url.searchParams.get('force') !== 'true') {
      return reply(409, { code: 'in-use', message: '其他画面还在使用', usedBy })
    }
    saved.deleted = true
    return reply(204)
  }
  return { handle }
}
