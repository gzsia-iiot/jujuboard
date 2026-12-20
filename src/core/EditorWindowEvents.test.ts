import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class TestEditor extends EditorEngine {
  getStage() {
    return this.stage
  }

  isMarqueeVisible() {
    return this.stage.findOne('.editor-marquee')!.visible()
  }
}

const setup = (t: test.TestContext) => {
  const listeners = new Map<string, (event: unknown) => void>()
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      addEventListener: (type: string, listener: (event: unknown) => void) =>
        listeners.set(type, listener),
      removeEventListener: (type: string, listener: (event: unknown) => void) => {
        if (listeners.get(type) === listener) listeners.delete(type)
      },
    },
  })
  const environment = installKonvaTestEnvironment()
  const container = environment.createContainer()
  const inside = {}
  Object.assign(container, { contains: (target: unknown) => target === inside })
  const editor = new TestEditor(container, {}, { bindKeyboard: false })
  editor.loadDocument(
    createBoardDocument({
      nodes: ['a', 'b'].map((id, index) => ({
        id,
        name: id,
        component: 'konva-rect',
        x: index * 200,
        y: 0,
        width: 100,
        height: 60,
        properties: { visible: true },
      })),
    }),
  )
  const stage = editor.getStage()
  stage.setPointersPositions = (event: { x: number; y: number }) => {
    stage._pointerPositions = [{ x: event.x, y: event.y }]
  }
  t.after(() => {
    editor.destroy()
    environment.restore()
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  return {
    editor,
    listeners,
    press: (x: number, y: number, button = 0) => {
      stage._pointerPositions = [{ x, y }]
      stage.fire('mousedown', { evt: { type: 'mousedown', button, preventDefault: () => {} } })
    },
    onWindow: (type: string, x = 0, y = 0, target: unknown = null) =>
      listeners.get(type)?.({ type, x, y, target }),
    inside,
  }
}

test('releasing the mouse outside the canvas finishes the marquee', (t) => {
  const { editor, press, onWindow } = setup(t)
  press(-10, -10)
  onWindow('mousemove', 150, 100)
  assert.equal(editor.isMarqueeVisible(), true)
  onWindow('mouseup', 150, 100)
  assert.equal(editor.isMarqueeVisible(), false)
  assert.deepEqual(editor.getSelectedNodeIds(), ['a'])

  onWindow('mousemove', 400, 100)
  assert.equal(editor.isMarqueeVisible(), false)
  assert.deepEqual(editor.getSelectedNodeIds(), ['a'])
})

test('releasing the mouse outside the canvas stops panning', (t) => {
  const { editor, press, onWindow, inside } = setup(t)
  press(0, 0, 1)
  onWindow('mousemove', 50, 20)
  assert.deepEqual(editor.getViewport(), { x: 50, y: 20, scale: 1 })
  // 画布内的事件由画布自己处理。
  onWindow('mousemove', 90, 90, inside)
  assert.deepEqual(editor.getViewport(), { x: 50, y: 20, scale: 1 })
  onWindow('mouseup', 50, 20)
  onWindow('mousemove', 200, 200)
  assert.deepEqual(editor.getViewport(), { x: 50, y: 20, scale: 1 })
})

test('switching to another window cancels gestures and releases the space key', (t) => {
  const { editor, press, onWindow } = setup(t)
  const pressSpace = () =>
    editor.handleKeydown({ key: ' ', code: 'Space', preventDefault: () => {} } as KeyboardEvent)
  editor.selectNodes(['b'])
  press(-10, -10)
  onWindow('mousemove', 150, 100)
  onWindow('blur')
  assert.equal(editor.isMarqueeVisible(), false)
  assert.deepEqual(editor.getSelectedNodeIds(), ['b'])

  pressSpace()
  onWindow('blur')
  assert.equal(editor.getStage().container().style.cursor, '')
  press(0, 0)
  onWindow('mousemove', 50, 50)
  assert.deepEqual(editor.getViewport(), { x: 0, y: 0, scale: 1 })
})

test('window listeners are removed with the editor', (t) => {
  const { editor, listeners } = setup(t)
  assert.equal(listeners.size, 3)
  editor.destroy()
  assert.equal(listeners.size, 0)
})
