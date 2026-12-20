import test from 'node:test'
import assert from 'node:assert/strict'

import { parseBoardDocument } from '../../utils/boardDocuments.ts'
import { parseScreenParams, readScreenParams, stringifyScreenParams } from './screenParams.ts'

test('parameters survive the preview url', () => {
  const params = { $dev: 'pump_01', $name: '1 号泵 & "A"=?#' }
  const query = new URLSearchParams({ params: stringifyScreenParams(params) })
  assert.deepEqual(readScreenParams(new URLSearchParams(query.toString()).get('params')), params)
  assert.equal(stringifyScreenParams({}), '')
  for (const empty of [undefined, null, '']) assert.deepEqual(readScreenParams(empty), {})
})

test('names get their prefix and invalid parameters are refused', () => {
  assert.deepEqual(parseScreenParams({ dev: ' a ', $no: 2 }), { $dev: 'a', $no: '2' })
  for (const raw of [[], 'a', { 'a.b': 'x' }, { 'a}': 'x' }, { '': 'x' }, { dev: {} }, { dev: null }]) {
    assert.throws(() => parseScreenParams(raw), /画面参数/)
  }
  for (const text of ['{', '[1]', '1']) assert.throws(() => readScreenParams(text), /画面参数/)
})

test('documents keep parameters and report invalid ones with their position', () => {
  const load = (params: unknown) =>
    parseBoardDocument({
      nodes: [{
        id: 'n',
        component: 'konva-rect',
        events: [{ id: 'event', trigger: 'click', enabled: true, steps: [{ type: 'navigate-screen', targetScreenId: 'b', params }] }],
      }],
    }).nodes[0]!.events![0]!.steps[0]
  assert.deepEqual(load({ $dev: 'a' }), {
    id: 'step-1',
    type: 'navigate-screen',
    enabled: true,
    targetScreenId: 'b',
    params: { $dev: 'a' },
  })
  assert.equal('params' in load({})!, false)
  assert.throws(() => load({ 'a b': 'x' }), /steps\[0\] 画面参数名/)
})
