import test from 'node:test'
import assert from 'node:assert/strict'

import { createFullscreen } from './fullscreen.ts'

const createFakeDocument = () => {
  const listeners = new Set<() => void>()
  const calls: string[] = []
  const change = (element: unknown) => {
    fake.fullscreenElement = element
    listeners.forEach((listener) => listener())
  }
  const fake = {
    allowed: true,
    fullscreenElement: null as unknown,
    documentElement: {
      requestFullscreen: async () => {
        calls.push('enter')
        if (!fake.allowed) throw new TypeError('Permissions check failed')
        change(fake.documentElement)
      },
    },
    exitFullscreen: async () => {
      calls.push('exit')
      if (!fake.fullscreenElement) throw new TypeError('Document not active')
      change(null)
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }
  return { fake, calls, listeners, pressEscape: () => change(null) }
}

const create = (fake: unknown) => createFullscreen(fake as Document)

test('the button works again after fullscreen is left with Escape', async () => {
  const { fake, calls, pressEscape } = createFakeDocument()
  const { isFullscreen, toggle } = create(fake)
  await toggle()
  assert.equal(isFullscreen.value, true)
  pressEscape()
  assert.equal(isFullscreen.value, false)
  await toggle()
  assert.equal(isFullscreen.value, true)
  await toggle()
  assert.equal(isFullscreen.value, false)
  assert.deepEqual(calls, ['enter', 'enter', 'exit'])
})

test('a refused request is reported and leaves the state unchanged', async () => {
  const { fake, listeners } = createFakeDocument()
  fake.allowed = false
  const { isFullscreen, toggle, dispose } = create(fake)
  await assert.rejects(toggle())
  assert.equal(isFullscreen.value, false)
  dispose()
  assert.equal(listeners.size, 0)
})
