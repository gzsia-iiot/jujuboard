import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveScreenTarget } from './screenResolver.js'

test('iframe url targets only accept http and https', () => {
  const resolve = (url) => resolveScreenTarget({ sourceKind: 'url', url })

  assert.equal(resolve('https://example.com/a').src, 'https://example.com/a')
  assert.equal(resolve('/local/page').src, '/local/page')
  for (const url of ['javascript:alert(1)', 'data:text/html,hi']) {
    assert.equal(resolve(url).src, '')
    assert.ok(resolve(url).error)
  }
})
