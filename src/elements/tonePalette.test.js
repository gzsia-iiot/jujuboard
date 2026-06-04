import test from 'node:test'
import assert from 'node:assert/strict'

import {
  BUTTON_TONE_PALETTE_DEFAULTS,
  NUMERIC_INPUT_TONE_PALETTE_DEFAULTS,
  STATUS_LIGHT_TONE_PALETTE_DEFAULTS,
  TAGS_TONE_PALETTE_DEFAULTS,
  resolveTonePalette,
} from './tonePalette.js'

test('resolveTonePalette returns exact tone palette when available', () => {
  const palette = resolveTonePalette('error', {
    error: { color: '#ff0000' },
    normal: { color: '#000000' },
  })

  assert.deepEqual(palette, { color: '#ff0000' })
})

test('resolveTonePalette falls back to normal palette for missing tone', () => {
  const palette = resolveTonePalette('warning', {
    normal: { color: '#000000' },
  })

  assert.deepEqual(palette, { color: '#000000' })
})

test('resolveTonePalette returns empty object when no valid palette is provided', () => {
  const palette = resolveTonePalette('', {
    normal: 'invalid',
  })

  assert.deepEqual(palette, {})
})

test('tone palette defaults expose expected baseline tokens', () => {
  assert.equal(BUTTON_TONE_PALETTE_DEFAULTS.success.textFill, '#ffffff')
  assert.equal(NUMERIC_INPUT_TONE_PALETTE_DEFAULTS.normal.accent, '#2563eb')
  assert.equal(STATUS_LIGHT_TONE_PALETTE_DEFAULTS.warning.lampFill, '#f59e0b')
  assert.equal(TAGS_TONE_PALETTE_DEFAULTS.error.stroke, '#ef4444')
})
