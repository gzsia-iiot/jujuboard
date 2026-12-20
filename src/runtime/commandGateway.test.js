import test from 'node:test'
import assert from 'node:assert/strict'

import { createCommandGateway } from './commandGateway.ts'

test('createCommandGateway posts commands and normalizes successful results', async () => {
  const gateway = createCommandGateway({
    url: 'https://example.com/commands',
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://example.com/commands')
      assert.equal(options.method, 'POST')
      assert.deepEqual(JSON.parse(options.body), { topic: 'pump.start', payload: { id: 'P-01' } })

      return {
        ok: true,
        json: async () => ({ ok: true, code: 'accepted', message: 'sent', ackId: 'ack-1' }),
      }
    },
  })

  const result = await gateway.execute({ topic: 'pump.start', payload: { id: 'P-01' } })

  assert.equal(result.ok, true)
  assert.equal(result.code, 'accepted')
  assert.equal(result.message, 'sent')
  assert.equal(result.ackId, 'ack-1')
  assert.ok(result.timestamp)
})

test('createCommandGateway reports unconfigured state without url', async () => {
  const gateway = createCommandGateway()
  const result = await gateway.execute({ topic: 'pump.start', payload: {} })

  assert.equal(result.ok, false)
  assert.equal(result.code, 'unconfigured')
})

test('createCommandGateway reports an unknown outcome when the request times out', async () => {
  const gateway = createCommandGateway({
    url: 'https://example.com/commands',
    timeoutMs: 5,
    fetchImpl: () => new Promise(() => {}),
  })
  const result = await gateway.execute({ topic: 'pump.start', payload: {} })

  assert.equal(result.ok, false)
  assert.equal(result.code, 'timeout')
  assert.match(result.message, /结果未知/)
})

test('createCommandGateway explains results that come without a message', async () => {
  const cases = [
    [{ ok: true, body: {} }, true, 'accepted', '命令已发送'],
    [{ ok: true, body: { ok: false } }, false, 'rejected', /被拒绝/],
    [{ ok: true, body: { ok: false, code: 'interlock', message: '联锁未满足' } }, false, 'interlock', '联锁未满足'],
    [{ ok: false, status: 500, body: {} }, false, 'http-500', /发送失败.*500/],
  ]
  for (const [{ body, ...response }, ok, code, message] of cases) {
    const gateway = createCommandGateway({
      url: 'https://example.com/commands',
      fetchImpl: async () => ({ ...response, json: async () => body }),
    })
    const result = await gateway.execute({ topic: 'tag.write', payload: {} })
    assert.deepEqual([result.ok, result.code], [ok, code])
    if (message instanceof RegExp) assert.match(result.message, message)
    else assert.equal(result.message, message)
  }
})
