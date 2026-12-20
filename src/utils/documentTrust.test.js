import test from 'node:test'
import assert from 'node:assert/strict'

import { isTrustedDocumentUrl } from './documentTrust.js'

const pageUrl = 'https://hmi.example.com/preview'

test('only same-origin and explicitly trusted documents may send commands', () => {
  const trustedOrigins = 'https://docs.example.com/, invalid'

  assert.equal(isTrustedDocumentUrl('/boards/a.json', { pageUrl }), true)
  assert.equal(isTrustedDocumentUrl('https://evil.example/a.json', { pageUrl }), false)
  assert.equal(isTrustedDocumentUrl('data:application/json,{}', { pageUrl, trustedOrigins }), false)
  assert.equal(isTrustedDocumentUrl('https://docs.example.com/a.json', { pageUrl, trustedOrigins }), true)
  assert.equal(
    isTrustedDocumentUrl('https://docs.example.com.evil.example/a.json', { pageUrl, trustedOrigins }),
    false,
  )
})
