import test from 'node:test'
import assert from 'node:assert/strict'

import { parseBoardDocument } from './boardDocuments.ts'
import { getReferencedScreenIds } from './screenReferences.ts'

test('navigation, iframes and modals are found at any depth', () => {
  const steps = [
    { id: 's1', type: 'send-command', tagId: 't', value: 1 },
    { id: 's2', type: 'navigate-screen', targetScreenId: 'in-action' },
  ]
  const document = parseBoardDocument({
    nodes: [
      { id: 'frame', component: 'arc-iframe', sourceKind: 'screen', screenId: 'in-frame' },
      // 改成外部地址后，原来选择的画面已经不再使用。
      { id: 'url', component: 'arc-iframe', sourceKind: 'url', url: '/x', screenId: 'unused' },
      {
        id: 'group',
        component: 'konva-rect',
        children: [
          {
            id: 'button',
            component: 'arc-button',
            events: [{ id: 'e', trigger: 'click', steps }],
          },
          { id: 'modal', component: 'arc-modal-iframe', screenId: 'in-modal' },
        ],
      },
    ],
  })
  assert.deepEqual([...getReferencedScreenIds(document)].sort(), [
    'in-action',
    'in-frame',
    'in-modal',
  ])
})
