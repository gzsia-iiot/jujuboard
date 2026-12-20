import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_THEME_SETTINGS,
  createBoardDocument,
  normalizeBoardDocument,
  normalizeThemeSettings,
  parseBoardDocument,
} from './boardDocuments.ts'

test('normalizeThemeSettings preserves canvas background image defaults', () => {
  const settings = normalizeThemeSettings({})

  assert.equal(settings.canvasBackgroundImage, DEFAULT_THEME_SETTINGS.canvasBackgroundImage)
  assert.equal(settings.canvasBackgroundImageFit, DEFAULT_THEME_SETTINGS.canvasBackgroundImageFit)
})

test('normalizeThemeSettings keeps valid background image fit values', () => {
  assert.equal(normalizeThemeSettings({ canvasBackgroundImageFit: 'contain' }).canvasBackgroundImageFit, 'contain')
  assert.equal(normalizeThemeSettings({ canvasBackgroundImageFit: 'repeat' }).canvasBackgroundImageFit, 'repeat')
  assert.equal(
    normalizeThemeSettings({ canvasBackgroundImageFit: 'invalid' }).canvasBackgroundImageFit,
    DEFAULT_THEME_SETTINGS.canvasBackgroundImageFit,
  )
})

test('document versions are checked instead of being rewritten', () => {
  assert.equal(normalizeBoardDocument({ nodes: [] }).version, 1)
  assert.throws(() => normalizeBoardDocument({ version: 99, nodes: [] }), /版本/)
  assert.throws(() => normalizeBoardDocument({ version: 'abc', nodes: [] }), /版本无效/)
})

test('node normalization repairs safe fields and names the broken node', () => {
  const { nodes } = normalizeBoardDocument({
    nodes: [{ id: 'a', component: 'arc-text', x: '12', custom: 1, children: null }],
  })
  assert.deepEqual(nodes, [
    { id: 'a', component: 'arc-text', name: 'arc-text', x: 12, y: 0, custom: 1, properties: { visible: true } },
  ])
  assert.throws(
    () => normalizeBoardDocument({ nodes: [{ id: 'a', component: 'arc-text', children: [{ id: 'b' }] }] }),
    /nodes\[0\]\.children\[0\]（b）缺少 component/,
  )
})

test('external data that is not a board document is rejected', () => {
  for (const value of [null, [], 'text', {}, { nodes: {} }]) {
    assert.throws(() => parseBoardDocument(value), /不是有效的画面文档/)
  }
})
