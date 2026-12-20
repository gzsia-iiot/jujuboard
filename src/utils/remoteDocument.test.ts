import test from 'node:test'
import assert from 'node:assert/strict'

import { BoardDocumentError, ScreenError } from './boardDocuments.ts'
import { fetchBoardDocument } from './remoteDocument.ts'

const respond = (body: string, init?: ResponseInit) => async () => new Response(body, init)

test('a remote document is parsed and reports its address', async () => {
  const { document, url } = await fetchBoardDocument(
    '/a.json',
    respond(JSON.stringify({ meta: { screenId: 'a' }, nodes: [] })),
  )
  assert.equal(document.meta.screenId, 'a')
  assert.equal(url, '/a.json')
})

test('remote failures are explained in Chinese', async () => {
  const cases: Array<[typeof fetch, RegExp]> = [
    [() => Promise.reject(new TypeError('Failed to fetch')), /^无法访问画面地址/],
    [respond('<!doctype html>'), /^该地址返回的不是画面文档$/],
    [respond('', { status: 404 }), /HTTP 404/],
    [respond('{"a":1}'), /不是有效的画面文档/],
    [respond('{"version":99,"nodes":[]}'), /版本/],
  ]
  for (const [fetchImpl, message] of cases) {
    await assert.rejects(fetchBoardDocument('/a.json', fetchImpl), (error: Error) => {
      assert.ok(error instanceof BoardDocumentError)
      assert.match(error.message, message)
      return true
    })
  }
})

test('only failures that may recover are marked as temporary', async () => {
  const isTemporary = async (fetchImpl: typeof fetch) => {
    const error = await fetchBoardDocument('/a.json', fetchImpl).catch((reason) => reason)
    return error instanceof ScreenError && error.reason === 'unavailable'
  }
  assert.equal(await isTemporary(() => Promise.reject(new TypeError('Failed to fetch'))), true)
  for (const status of [408, 429, 500, 503]) {
    assert.equal(await isTemporary(respond('', { status })), true)
  }
  for (const status of [400, 403, 404]) {
    assert.equal(await isTemporary(respond('', { status })), false)
  }
  assert.equal(await isTemporary(respond('{"version":99,"nodes":[]}')), false)
})
