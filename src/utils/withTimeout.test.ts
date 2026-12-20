import test from 'node:test'
import assert from 'node:assert/strict'

import { withTimeout } from './withTimeout.ts'

test('a slow task is reported as failed, others keep their own result', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 5, '等待超时'), /等待超时/)
  assert.equal(await withTimeout(Promise.resolve(1), 1000, '等待超时'), 1)
  await assert.rejects(withTimeout(Promise.reject(new Error('断网')), 1000, '等待超时'), /断网/)
})
