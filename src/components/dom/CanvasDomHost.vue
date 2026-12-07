<template>
  <div class="canvas-dom-host" role="group" aria-label="画布 DOM 组件">
    <div
      v-for="widget in orderedWidgets"
      :key="widget.schema.id"
      class="canvas-dom-widget"
      :data-node-id="widget.schema.id"
      :style="getWidgetStyle(widget)"
    >
      <IframeWidget
        v-if="widget.schema.component === 'arc-iframe' || widget.schema.component === 'arc-modal-iframe'"
        :schema="widget.schema"
        :interactive="widget.interactive"
        :screen-id="screenId"
        :visited-screen-ids="visitedScreenIds"
        :modal-open="openModalNodeIds.includes(widget.schema.id)"
        @open="(id) => emit('open-modal', id)"
        @close="(id) => emit('close-modal', id)"
      />
      <NumericInputWidget
        v-else-if="widget.schema.component === 'arc-numeric-input'"
        :schema="widget.schema"
        :interactive="widget.interactive"
        @commit="(id, value) => emit('numeric-commit', id, value)"
      />
      <div v-else class="canvas-dom-placeholder">{{ widget.schema.name }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import IframeWidget from './IframeWidget.vue'
import NumericInputWidget from './NumericInputWidget.vue'

const props = defineProps({
  widgets: { type: Array, default: () => [] },
  screenId: { type: String, default: '' },
  visitedScreenIds: { type: Array, default: () => [] },
  openModalNodeIds: { type: Array, default: () => [] },
})
const emit = defineEmits(['open-modal', 'close-modal', 'numeric-commit'])

const orderedWidgets = computed(() => [...props.widgets].sort((left, right) => left.zIndex - right.zIndex))
const getWidgetStyle = (widget) => ({
  width: `${widget.schema.width || 400}px`,
  height: `${widget.schema.height || 300}px`,
  transform: `translate(${widget.transform.x}px, ${widget.transform.y}px) rotate(${widget.transform.rotation}deg) scale(${widget.transform.scaleX}, ${widget.transform.scaleY})`,
  visibility: widget.visible ? 'visible' : 'hidden',
  opacity: widget.opacity,
  pointerEvents: widget.interactive ? 'auto' : 'none',
  zIndex: widget.zIndex,
})
</script>

<style scoped>
.canvas-dom-host {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.canvas-dom-widget {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: top left;
}
.canvas-dom-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #64748b;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  box-sizing: border-box;
}
</style>
