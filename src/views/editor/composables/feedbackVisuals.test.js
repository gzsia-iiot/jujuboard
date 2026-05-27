import test from 'node:test'
import assert from 'node:assert/strict'

import {
  FEEDBACK_MODES,
  createFeedbackStyleVars,
  resolveFeedbackMode,
  resolveFeedbackVisibility,
} from './feedbackVisuals.js'

test('resolveFeedbackMode prioritizes drag snapping over marquee state', () => {
  assert.equal(
    resolveFeedbackMode({ selectionBoxActive: true, nodeDragging: true, snapGuideCount: 2 }),
    FEEDBACK_MODES.SNAP,
  )
  assert.equal(
    resolveFeedbackMode({ selectionBoxActive: true, nodeDragging: true, snapGuideCount: 0 }),
    FEEDBACK_MODES.DRAG,
  )
  assert.equal(
    resolveFeedbackMode({ selectionBoxActive: true, nodeDragging: false, snapGuideCount: 0 }),
    FEEDBACK_MODES.MARQUEE,
  )
})

test('resolveFeedbackVisibility suppresses same-axis pointer guides when snap guides are active', () => {
  assert.deepEqual(
    resolveFeedbackVisibility({
      mode: FEEDBACK_MODES.SNAP,
      pointerGuide: {
        visible: true,
        showVertical: true,
        showHorizontal: true,
      },
      snapGuides: [{ axis: 'x' }],
    }),
    {
      showSelectionBox: false,
      showSnapGuides: true,
      showPointerVertical: false,
      showPointerHorizontal: true,
    },
  )
})

test('createFeedbackStyleVars returns shared z-index and color tokens', () => {
  const styleVars = createFeedbackStyleVars(FEEDBACK_MODES.DRAG)

  assert.equal(styleVars['--editor-feedback-line-rgb'], '14, 165, 233')
  assert.equal(styleVars['--editor-feedback-chip-text'], '#ecfeff')
  assert.equal(styleVars['--editor-feedback-guide-z'], 22)
})
