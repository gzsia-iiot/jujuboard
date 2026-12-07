<template>
  <div v-if="visible" class="ruler-layer pointer-events-none">
    <div class="ruler-corner"></div>

    <div class="ruler-track ruler-track-horizontal">
      <div
        v-for="tick in horizontalRulerTicks"
        :key="tick.key"
        class="ruler-tick-wrapper ruler-tick-wrapper-horizontal"
        :style="{ left: `${tick.position}px` }"
      >
        <div class="ruler-tick ruler-tick-horizontal" :class="`is-${tick.level}`"></div>
        <span v-if="tick.label !== ''" class="ruler-label ruler-label-horizontal">
          {{ tick.label }}
        </span>
      </div>

      <div
        v-for="guide in horizontalSnapGuides"
        :key="guide.key"
        class="ruler-snap-marker ruler-snap-marker-horizontal"
        :style="{ left: `${guide.viewportPosition}px` }"
      >
        <span class="ruler-snap-label">{{ guide.targetLabel || guide.label }}</span>
      </div>

      <div
        v-if="feedbackVisibility.showPointerVertical"
        class="ruler-indicator ruler-indicator-horizontal"
        :class="{ active: isGuideHighlighted }"
        :style="{ left: `${pointerGuide.viewportX}px` }"
      >
        <span class="ruler-indicator-label">{{ pointerGuideLabel.x }}</span>
      </div>
    </div>

    <div class="ruler-track ruler-track-vertical">
      <div
        v-for="tick in verticalRulerTicks"
        :key="tick.key"
        class="ruler-tick-wrapper ruler-tick-wrapper-vertical"
        :style="{ top: `${tick.position}px` }"
      >
        <div class="ruler-tick ruler-tick-vertical" :class="`is-${tick.level}`"></div>
        <span v-if="tick.label !== ''" class="ruler-label ruler-label-vertical">
          {{ tick.label }}
        </span>
      </div>

      <div
        v-for="guide in verticalSnapGuides"
        :key="guide.key"
        class="ruler-snap-marker ruler-snap-marker-vertical"
        :style="{ top: `${guide.viewportPosition}px` }"
      >
        <span class="ruler-snap-label">{{ guide.targetLabel || guide.label }}</span>
      </div>

      <div
        v-if="feedbackVisibility.showPointerHorizontal"
        class="ruler-indicator ruler-indicator-vertical"
        :class="{ active: isGuideHighlighted }"
        :style="{ top: `${pointerGuide.viewportY}px` }"
      >
        <span class="ruler-indicator-label">{{ pointerGuideLabel.y }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
  rulerSize: {
    type: Number,
    default: 24,
  },
  containerWidth: {
    type: Number,
    default: 0,
  },
  containerHeight: {
    type: Number,
    default: 0,
  },
  viewportState: {
    type: Object,
    required: true,
  },
  pointerGuide: {
    type: Object,
    required: true,
  },
  snapGuides: {
    type: Array,
    default: () => [],
  },
  feedbackVisibility: {
    type: Object,
    default: () => ({
      showPointerVertical: false,
      showPointerHorizontal: false,
      showSnapGuides: false,
      showSelectionBox: false,
    }),
  },
  isGuideHighlighted: {
    type: Boolean,
    default: false,
  },
})

const formatIndicatorLabel = (label, value) => {
  const roundedValue = Math.round(value || 0)
  return label ? `${label} ${roundedValue}` : roundedValue
}

const pointerGuideLabel = computed(() => ({
  x: formatIndicatorLabel(props.pointerGuide.xLabel, props.pointerGuide.canvasX),
  y: formatIndicatorLabel(props.pointerGuide.yLabel, props.pointerGuide.canvasY),
}))

const horizontalSnapGuides = computed(() => {
  if (!props.feedbackVisibility.showSnapGuides) {
    return []
  }

  return props.snapGuides.filter(
    (guide) => guide.axis === 'x' && Number.isFinite(guide.viewportPosition),
  )
})

const verticalSnapGuides = computed(() => {
  if (!props.feedbackVisibility.showSnapGuides) {
    return []
  }

  return props.snapGuides.filter(
    (guide) => guide.axis === 'y' && Number.isFinite(guide.viewportPosition),
  )
})

const getNiceRulerStep = (rawStep) => {
  if (!Number.isFinite(rawStep) || rawStep <= 0) {
    return 100
  }

  const exponent = Math.floor(Math.log10(rawStep))
  const base = 10 ** exponent
  const fraction = rawStep / base

  if (fraction <= 1) return base
  if (fraction <= 2) return 2 * base
  if (fraction <= 5) return 5 * base
  return 10 * base
}

const isMultipleOfStep = (value, step) => {
  if (!Number.isFinite(step) || step === 0) return false
  return Math.abs(value / step - Math.round(value / step)) < 1e-6
}

const formatRulerLabel = (value, step) => {
  const decimals = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)))
  return Number(value.toFixed(decimals))
}

const buildRulerTicks = (axis) => {
  const stagePosition = props.viewportState || { x: 0, y: 0, scale: 1 }
  const stageScale = stagePosition.scale || 1
  const viewportLength = Math.max(0, axis === 'x' ? props.containerWidth : props.containerHeight)

  if (!viewportLength) {
    return []
  }

  const offset = axis === 'x' ? stagePosition.x : stagePosition.y
  const majorStep = getNiceRulerStep(80 / stageScale)
  const minorStep = majorStep / 5
  const middleStep = majorStep / 2
  const minCanvasValue = -offset / stageScale
  const maxCanvasValue = (viewportLength - offset) / stageScale
  const startValue = Math.floor(minCanvasValue / minorStep) * minorStep
  const endValue = Math.ceil(maxCanvasValue / minorStep) * minorStep
  const ticks = []

  for (let value = startValue; value <= endValue + minorStep / 2; value += minorStep) {
    const position = offset + value * stageScale

    if (position < -1 || position > viewportLength + 1) {
      continue
    }

    const isMajor = isMultipleOfStep(value, majorStep)
    const isMiddle = !isMajor && isMultipleOfStep(value, middleStep)

    ticks.push({
      key: `${axis}-${value.toFixed(4)}`,
      position,
      level: isMajor ? 'major' : isMiddle ? 'middle' : 'minor',
      label: isMajor ? formatRulerLabel(value, majorStep) : '',
    })
  }

  return ticks
}

const horizontalRulerTicks = computed(() => buildRulerTicks('x'))
const verticalRulerTicks = computed(() => buildRulerTicks('y'))
</script>

<style scoped>
.ruler-layer {
  position: absolute;
  inset: 0;
  z-index: var(--editor-feedback-ruler-z, 30);
}

.ruler-corner {
  position: absolute;
  top: 0;
  left: 0;
  width: 24px;
  height: 24px;
  background: var(--editor-feedback-ruler-surface, #f8fafc);
  border-right: 1px solid var(--editor-feedback-ruler-border, rgba(148, 163, 184, 0.45));
  border-bottom: 1px solid var(--editor-feedback-ruler-border, rgba(148, 163, 184, 0.45));
}

.ruler-track {
  position: absolute;
  background: var(--editor-feedback-ruler-surface, #f8fafc);
  color: #475569;
  color: contrast-color(var(--editor-feedback-ruler-surface, #f8fafc));
  overflow: hidden;
}

.ruler-track-horizontal {
  top: 0;
  left: v-bind('`${rulerSize}px`');
  right: 0;
  height: v-bind('`${rulerSize}px`');
  border-bottom: 1px solid var(--editor-feedback-ruler-border, rgba(148, 163, 184, 0.45));
}

.ruler-track-vertical {
  top: v-bind('`${rulerSize}px`');
  left: 0;
  bottom: 0;
  width: v-bind('`${rulerSize}px`');
  border-right: 1px solid var(--editor-feedback-ruler-border, rgba(148, 163, 184, 0.45));
}

.ruler-tick-wrapper {
  position: absolute;
  pointer-events: none;
}

.ruler-tick-wrapper-horizontal {
  top: 0;
  bottom: 0;
  width: 1px;
}

.ruler-tick-wrapper-vertical {
  left: 0;
  right: 0;
  height: 1px;
}

.ruler-snap-marker {
  position: absolute;
  pointer-events: none;
  opacity: 0.92;
}

.ruler-snap-marker-horizontal {
  top: 0;
  bottom: 0;
  width: 1px;
  background-image: repeating-linear-gradient(
    to bottom,
    rgba(var(--editor-feedback-line-rgb, 14, 165, 233), 0.52) 0 6px,
    transparent 6px 10px
  );
}

.ruler-snap-marker-vertical {
  left: 0;
  right: 0;
  height: 1px;
  background-image: repeating-linear-gradient(
    to right,
    rgba(var(--editor-feedback-line-rgb, 14, 165, 233), 0.52) 0 6px,
    transparent 6px 10px
  );
}

.ruler-snap-label {
  position: absolute;
  padding: 2px 4px;
  border-radius: 999px;
  background: rgba(var(--editor-feedback-chip-rgb, 8, 145, 178), 0.95);
  color: var(--editor-feedback-chip-text, #ecfeff);
  font-size: 10px;
  line-height: 1;
  white-space: nowrap;
}

.ruler-snap-marker-horizontal .ruler-snap-label {
  top: 13px;
  left: 4px;
}

.ruler-snap-marker-vertical .ruler-snap-label {
  top: 4px;
  left: 2px;
}

.ruler-indicator {
  position: absolute;
  opacity: 0.7;
}

.ruler-indicator.active {
  opacity: 0.9;
}

.ruler-indicator-horizontal {
  top: 0;
  bottom: 0;
  width: 1px;
  background-image: repeating-linear-gradient(
    to bottom,
    rgba(var(--editor-feedback-line-rgb, 59, 130, 246), 0.28) 0 6px,
    transparent 6px 11px
  );
}

.ruler-indicator-vertical {
  left: 0;
  right: 0;
  height: 1px;
  background-image: repeating-linear-gradient(
    to right,
    rgba(var(--editor-feedback-line-rgb, 59, 130, 246), 0.28) 0 6px,
    transparent 6px 11px
  );
}

.ruler-indicator-horizontal.active {
  background-image: repeating-linear-gradient(
    to bottom,
    rgba(var(--editor-feedback-line-strong-rgb, 37, 99, 235), 0.42) 0 6px,
    transparent 6px 11px
  );
}

.ruler-indicator-vertical.active {
  background-image: repeating-linear-gradient(
    to right,
    rgba(var(--editor-feedback-line-strong-rgb, 37, 99, 235), 0.42) 0 6px,
    transparent 6px 11px
  );
}

.ruler-indicator-label {
  position: absolute;
  padding: 2px 4px;
  border-radius: 4px;
  background: rgba(var(--editor-feedback-chip-rgb, 37, 99, 235), 0.9);
  color: var(--editor-feedback-chip-text, #ffffff);
  font-size: 10px;
  line-height: 1;
}

.ruler-indicator-horizontal .ruler-indicator-label {
  top: 2px;
  left: 4px;
}

.ruler-indicator-vertical .ruler-indicator-label {
  top: 4px;
  left: 2px;
}

.ruler-tick {
  position: absolute;
  background: var(--editor-feedback-ruler-tick, rgba(100, 116, 139, 0.55));
  opacity: 0.74;
}

.ruler-tick-horizontal {
  bottom: 0;
  width: 1px;
}

.ruler-tick-vertical {
  right: 0;
  height: 1px;
}

.ruler-tick.is-major.ruler-tick-horizontal {
  height: 12px;
}

.ruler-tick.is-middle.ruler-tick-horizontal {
  height: 8px;
}

.ruler-tick.is-minor.ruler-tick-horizontal {
  height: 5px;
}

.ruler-tick.is-major.ruler-tick-vertical {
  width: 12px;
}

.ruler-tick.is-middle.ruler-tick-vertical {
  width: 8px;
}

.ruler-tick.is-minor.ruler-tick-vertical {
  width: 5px;
}

.ruler-label {
  position: absolute;
  font-size: 10px;
  line-height: 1;
  color: var(--editor-feedback-ruler-label, #475569);
  color: contrast-color(var(--editor-feedback-ruler-surface, #f8fafc));
  white-space: nowrap;
  font-weight: 500;
}

.ruler-label-horizontal {
  top: 2px;
  left: 3px;
}

.ruler-label-vertical {
  top: 2px;
  left: 2px;
  right: auto;
  transform: rotate(180deg);
  transform-origin: center;
  writing-mode: vertical-lr;
  text-orientation: mixed;
  line-height: 0.9;
}
</style>
