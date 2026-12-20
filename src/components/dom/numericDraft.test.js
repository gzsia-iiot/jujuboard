import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'

import { createNumericDraft } from './numericDraft.js'

const setup = () => {
  const currentValue = ref(5)
  const feedbackState = ref('idle')
  const commits = []
  const draft = createNumericDraft({
    currentValue,
    feedbackState,
    isDisabled: () => false,
    onCommit: (value) => commits.push(value),
  })
  return { currentValue, feedbackState, commits, ...draft }
}

test('leaving the input discards the draft without writing', () => {
  const { draftValue, begin, cancel, commits } = setup()
  begin()
  draftValue.value = '80'
  cancel()

  assert.deepEqual(commits, [])
  assert.equal(draftValue.value, '5')
})

test('telemetry does not overwrite a draft that is being edited', () => {
  const { currentValue, draftValue, begin } = setup()
  begin()
  draftValue.value = '80'
  currentValue.value = 6
  assert.equal(draftValue.value, '80')
})

test('after a command finishes the input shows the measured value', () => {
  const { currentValue, feedbackState, draftValue, begin, commit, commits } = setup()
  begin()
  draftValue.value = '80'
  commit()
  assert.deepEqual(commits, ['80'])

  feedbackState.value = 'sending'
  feedbackState.value = 'success'
  assert.equal(draftValue.value, '5')
  currentValue.value = 80
  assert.equal(draftValue.value, '80')
})
