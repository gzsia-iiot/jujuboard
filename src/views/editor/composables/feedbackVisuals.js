export const FEEDBACK_MODES = {
  IDLE: 'idle',
  MARQUEE: 'marquee',
  DRAG: 'drag',
  SNAP: 'snap',
}

export const EDITOR_VISUAL_DEFAULTS = {
  gridBaseColor: '#cbd5e1',
  rulerSurface: 'rgba(71, 85, 105, 0.96)',
  rulerBorder: 'rgba(203, 213, 225, 0.24)',
  rulerTick: 'rgba(241, 245, 249, 0.76)',
  rulerLabel: '#f8fafc',
}

const FEEDBACK_THEME = {
  [FEEDBACK_MODES.IDLE]: {
    lineRgb: '59, 130, 246',
    lineStrongRgb: '37, 99, 235',
    chipRgb: '37, 99, 235',
    chipText: '#ffffff',
    selectionRgb: '59, 130, 246',
  },
  [FEEDBACK_MODES.MARQUEE]: {
    lineRgb: '59, 130, 246',
    lineStrongRgb: '37, 99, 235',
    chipRgb: '37, 99, 235',
    chipText: '#ffffff',
    selectionRgb: '59, 130, 246',
  },
  [FEEDBACK_MODES.DRAG]: {
    lineRgb: '14, 165, 233',
    lineStrongRgb: '8, 145, 178',
    chipRgb: '8, 145, 178',
    chipText: '#ecfeff',
    selectionRgb: '14, 165, 233',
  },
  [FEEDBACK_MODES.SNAP]: {
    lineRgb: '14, 165, 233',
    lineStrongRgb: '8, 145, 178',
    chipRgb: '8, 145, 178',
    chipText: '#ecfeff',
    selectionRgb: '14, 165, 233',
  },
}

export const resolveFeedbackMode = ({
  selectionBoxActive = false,
  nodeDragging = false,
  snapGuideCount = 0,
} = {}) => {
  if (nodeDragging) {
    return snapGuideCount > 0 ? FEEDBACK_MODES.SNAP : FEEDBACK_MODES.DRAG
  }

  if (selectionBoxActive) {
    return FEEDBACK_MODES.MARQUEE
  }

  return FEEDBACK_MODES.IDLE
}

export const createFeedbackStyleVars = (mode = FEEDBACK_MODES.IDLE) => {
  const theme = FEEDBACK_THEME[mode] || FEEDBACK_THEME[FEEDBACK_MODES.IDLE]

  return {
    '--editor-feedback-line-rgb': theme.lineRgb,
    '--editor-feedback-line-strong-rgb': theme.lineStrongRgb,
    '--editor-feedback-chip-rgb': theme.chipRgb,
    '--editor-feedback-chip-text': theme.chipText,
    '--editor-feedback-selection-rgb': theme.selectionRgb,
    '--editor-feedback-ruler-surface': EDITOR_VISUAL_DEFAULTS.rulerSurface,
    '--editor-feedback-ruler-border': EDITOR_VISUAL_DEFAULTS.rulerBorder,
    '--editor-feedback-ruler-tick': EDITOR_VISUAL_DEFAULTS.rulerTick,
    '--editor-feedback-ruler-label': EDITOR_VISUAL_DEFAULTS.rulerLabel,
    '--editor-feedback-ruler-z': 30,
    '--editor-feedback-selection-z': 20,
    '--editor-feedback-pointer-z': 21,
    '--editor-feedback-guide-z': 22,
  }
}

export const resolveFeedbackVisibility = ({
  mode = FEEDBACK_MODES.IDLE,
  pointerGuide = null,
  snapGuides = [],
} = {}) => {
  const activeSnapAxes = new Set(snapGuides.map((guide) => guide.axis))
  const snapMode = mode === FEEDBACK_MODES.SNAP
  const pointerVisible = Boolean(pointerGuide?.visible)

  return {
    showSelectionBox: mode === FEEDBACK_MODES.MARQUEE,
    showSnapGuides: snapMode,
    showPointerVertical:
      pointerVisible &&
      Boolean(pointerGuide?.showVertical) &&
      (!snapMode || !activeSnapAxes.has('x')),
    showPointerHorizontal:
      pointerVisible &&
      Boolean(pointerGuide?.showHorizontal) &&
      (!snapMode || !activeSnapAxes.has('y')),
  }
}
