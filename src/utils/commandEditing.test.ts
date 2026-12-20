import test from 'node:test'
import assert from 'node:assert/strict'

import type { SendCommandAction } from '../core/types.ts'
import { resolveVariableCatalog } from '../variables/variableCatalog.ts'
import {
  changeCommandMode,
  changeCommandTag,
  formatExtraPayload,
  getChangedSettings,
  getCommandProblem,
  getKnownType,
  getModeOptions,
  parseExtraPayloadText,
} from './commandEditing.ts'

const step = (patch: Partial<SendCommandAction> = {}): SendCommandAction => ({
  id: 's',
  type: 'send-command',
  enabled: true,
  tagId: 't',
  ...patch,
})
const [bool, num, unknown] = resolveVariableCatalog([
  { id: 'run', dataType: 'boolean' },
  { id: 'speed', dataType: 'number' },
  { id: 'untyped' },
])

test('the variable type limits how it can be written', () => {
  const modes = (variable?: typeof bool) =>
    getModeOptions(getKnownType(variable)).map(({ value }) => value)
  assert.deepEqual(modes(bool), ['set', 'toggle'])
  assert.deepEqual(modes(num), ['set', 'adjust'])
  // 没有写明类型，或者手动输入的 Tag，不作限制。
  for (const variable of [unknown, undefined]) {
    assert.deepEqual(modes(variable), ['set', 'toggle', 'adjust'])
  }
})

test('choosing a variable of another type drops what does not fit', () => {
  const change = (patch: Partial<SendCommandAction>, variable?: typeof bool) => {
    const { tagId, value, toggle, adjust } = changeCommandTag(step(patch), 'next', variable)
    assert.equal(tagId, 'next')
    return { value, toggle, adjust }
  }
  const empty = { value: undefined, toggle: undefined, adjust: undefined }
  assert.deepEqual(change({ value: true }, num), empty)
  assert.deepEqual(change({ toggle: true }, num), empty)
  assert.deepEqual(change({ adjust: { step: 1 } }, bool), empty)
  assert.deepEqual(change({ value: false }, bool), { ...empty, value: false })
  assert.deepEqual(change({ value: 0 }, num), { ...empty, value: 0 })
  assert.deepEqual(change({ toggle: true }, bool), { ...empty, toggle: true })
  assert.deepEqual(change({ value: true }, undefined), { ...empty, value: true })
})

test('changing the mode clears the settings of the previous one', () => {
  const toggled = changeCommandMode(step({ value: true }), 'toggle')
  assert.deepEqual([toggled.value, toggled.toggle, toggled.adjust], [undefined, true, undefined])
  const adjusted = changeCommandMode(toggled, 'adjust')
  assert.deepEqual([adjusted.toggle, adjusted.adjust], [undefined, { step: 1 }])
  assert.equal(changeCommandMode(adjusted, 'set').adjust, undefined)
})

test('incomplete commands are explained', () => {
  const cases: Array<[Partial<SendCommandAction>, typeof bool | undefined, RegExp]> = [
    [{ tagId: '', value: 1 }, undefined, /选择/],
    [{}, undefined, /值/],
    [{ value: 1 }, bool, /不符/],
    [{ toggle: true }, num, /不支持/],
    [{ adjust: { step: 0 } }, num, /增减量/],
    [{ adjust: { step: 1 } }, num, /上限/],
    [{ adjust: { step: -1 } }, num, /下限/],
    [{ adjust: { step: 1, min: 9, max: 1 } }, num, /不能大于/],
  ]
  for (const [patch, variable, message] of cases) {
    assert.match(getCommandProblem(step(patch), variable), message, JSON.stringify(patch))
  }
  const valid: Array<[Partial<SendCommandAction>, typeof bool | undefined]> = [
    [{ value: false }, bool],
    [{ value: 0 }, num],
    [{ value: 5 }, unknown],
    [{ toggle: true }, bool],
    [{ adjust: { step: 1, max: 10 } }, undefined],
  ]
  for (const [patch, variable] of valid) assert.equal(getCommandProblem(step(patch), variable), '')
})

test('changed advanced settings are named', () => {
  assert.deepEqual(getChangedSettings(step()), [])
  assert.deepEqual(
    getChangedSettings(step({ waitReadback: false, extraPayload: { a: 1 } })),
    ['不等待回读', '附加参数'],
  )
})

test('extra parameters are a json object that cannot replace the tag or the value', () => {
  assert.deepEqual(parseExtraPayloadText(' {"by":1} '), { payload: { by: 1 } })
  assert.deepEqual(parseExtraPayloadText('  '), { payload: {} })
  for (const text of ['close', '[1,2]', '1', 'null', '"x"', '{"by":1']) {
    assert.match(parseExtraPayloadText(text).error ?? '', /JSON 对象/, text)
  }
  for (const text of ['{"tagId":"x"}', '{"value":1}']) {
    assert.match(parseExtraPayloadText(text).error ?? '', /不能包含/, text)
  }
  assert.equal(formatExtraPayload({ by: 1 }), '{"by":1}')
  assert.equal(formatExtraPayload({}), '')
  assert.equal(formatExtraPayload(), '')
})
