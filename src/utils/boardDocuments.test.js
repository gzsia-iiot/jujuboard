import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_THEME_SETTINGS, normalizeThemeSettings } from './boardDocuments.ts'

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
