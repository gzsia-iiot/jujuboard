import test from 'node:test'
import assert from 'node:assert/strict'

import {
  addParam,
  createNodeAction,
  createNodeEvent,
  moveItem,
  renameParam,
  supportsEvents,
} from './eventEditing.ts'

test('new events and actions never reuse an id', () => {
  const events = Array.from({ length: 50 }, createNodeEvent)
  const ids = events.flatMap(({ id, steps }) => [id, ...steps.map((step) => step.id)])
  assert.equal(new Set(ids).size, 100)
  assert.equal(events[0]!.trigger, 'click')
})

test('new actions only have the fields of their type', () => {
  const fields = (type: Parameters<typeof createNodeAction>[0]) =>
    Object.keys(createNodeAction(type)).filter((key) => !['id', 'type', 'enabled'].includes(key))
  assert.deepEqual(fields('open-modal'), ['targetNodeId'])
  assert.deepEqual(fields('navigate-screen'), ['targetScreenId'])
  assert.deepEqual(fields('send-command'), ['tagId'])
})

test('parameters keep their order and never get invalid or duplicate names', () => {
  const params = addParam(addParam({}))
  assert.deepEqual(params, { $dev: '', $dev2: '' })
  assert.deepEqual(Object.keys(renameParam(params, '$dev', ' name ')!), ['$name', '$dev2'])
  assert.deepEqual(renameParam(params, '$dev', '$dev'), params)
  for (const name of ['dev2', '', 'a b', 'a.b', '${a}']) {
    assert.equal(renameParam(params, '$dev', name), null, name)
  }
})

test('steps move by one position and stay inside the list', () => {
  const steps = ['a', 'b', 'c']
  assert.deepEqual(moveItem(steps, 0, 1), ['b', 'a', 'c'])
  assert.deepEqual(moveItem(steps, 2, -1), ['a', 'c', 'b'])
  assert.deepEqual(moveItem(steps, 0, -1), steps)
  assert.deepEqual(moveItem(steps, 2, 1), steps)
  assert.deepEqual(steps, ['a', 'b', 'c'])
})

test('components that use clicks themselves have no events', () => {
  assert.deepEqual(['konva-rect', 'arc-button'].map(supportsEvents), [true, true])
  for (const component of ['arc-numeric-input', 'arc-iframe', 'arc-modal-iframe']) {
    assert.equal(supportsEvents(component), false, component)
  }
})
