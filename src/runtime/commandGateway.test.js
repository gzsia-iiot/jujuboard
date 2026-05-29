import test from 'node:test'
import assert from 'node:assert/strict'

import { createCommandGateway } from './commandGateway.js'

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
