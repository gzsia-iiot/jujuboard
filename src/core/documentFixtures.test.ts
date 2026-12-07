import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { normalizeBoardDocument } from '../utils/boardDocuments.ts'

test('real board document fixture keeps its protocol through normalization', () => {
  const fixtureUrl = new URL('./fixtures/board-document-v1.json', import.meta.url)
  const fixture = JSON.parse(readFileSync(fixtureUrl, 'utf8'))
  const normalized = normalizeBoardDocument(fixture)

  assert.deepEqual(normalized, fixture)
})
