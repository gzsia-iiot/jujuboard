import test from 'node:test'
import assert from 'node:assert/strict'

import { createEditingPresence } from './editingPresence.ts'

test('tabs editing the same screen are told about each other', async (t) => {
  const log: string[] = []
  const tabs = [['1', 'a'], ['2', 'a'], ['3', 'b'], ['4', '']].map(([name, screenId]) =>
    createEditingPresence(() => screenId!, () => log.push(name!)),
  )
  t.after(() => tabs.forEach((tab) => tab.dispose()))
  tabs[1]!.announce()
  tabs[2]!.announce()
  tabs[3]!.announce()
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.deepEqual(log.sort(), ['1', '2'])
})
