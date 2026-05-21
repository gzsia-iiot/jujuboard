import test from 'node:test'
import assert from 'node:assert/strict'
import { getCanvasConfig, getNodeConfig } from './definitions.js'

test('getCanvasConfig marks all canvas groups as basic section', () => {
  const groups = getCanvasConfig()

  assert.ok(groups.length > 0)
  assert.ok(groups.every((group) => group.section === 'basic'))
})

test('getNodeConfig returns basic groups only for non-bindable nodes', () => {
  const groups = getNodeConfig({ component: 'konva-text' })

  assert.ok(groups.length > 0)
  assert.ok(groups.every((group) => group.section === 'basic'))
})

test('getNodeConfig keeps basic and data sections separate for bindable nodes', () => {
  const groups = getNodeConfig({ component: 'arc-tags' })

  assert.ok(groups.some((group) => group.section === 'basic'))
  assert.ok(groups.some((group) => group.section === 'data'))
})
