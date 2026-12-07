import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { normalizeBoardDocument } from '../utils/boardDocuments.js'

test('real board document fixture keeps its protocol through normalization', () => {
  const fixtureUrl = new URL('./fixtures/board-document-v1.json', import.meta.url)
  const fixture = JSON.parse(readFileSync(fixtureUrl, 'utf8'))
  const normalized = normalizeBoardDocument(fixture)

  assert.deepEqual(normalized, fixture)
  assert.equal(normalized.nodes[0].dataBinding[0].tagId, 'demo.pipeline.flowing')
  assert.equal(normalized.nodes[1].component, 'arc-iframe')
})
