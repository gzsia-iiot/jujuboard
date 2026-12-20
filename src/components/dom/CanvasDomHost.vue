<template>
  <div class="canvas-dom-host" role="group" aria-label="画布 DOM 组件">
    <div
      v-for="widget in orderedWidgets"
      :key="widget.schema.id"
      class="canvas-dom-widget"
      :data-node-id="widget.schema.id"
      :style="getWidgetStyle(widget)"
    >
      <component
        :is="getWidget(widget.schema)"
        v-if="getWidget(widget.schema)"
        v-bind="getWidgetProps(widget)"
      />
      <div v-else class="canvas-dom-placeholder">{{ widget.schema.name }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Component, CSSProperties } from 'vue'
import { getComponentDefinition, isModalComponent } from '@/core/components/registry'
import type { ScreenParams } from '@/core/actions/screenParams'
import type { DomWidgetKind } from '@/core/components/types'
import type { BoardNode, DomWidgetSnapshot } from '@/core/types'
import IframeWidget from './IframeWidget.vue'
import NumericInputWidget from './NumericInputWidget.vue'

const props = withDefaults(
  defineProps<{
    widgets?: DomWidgetSnapshot[]
    screenId?: string
    visitedScreenIds?: string[]
    /** 仿真预览，嵌套的画面也使用仿真数据。 */
    simulate?: boolean
    /** 已打开的弹窗图元和传给其中画面的参数。 */
    openModals?: Record<string, ScreenParams>
  }>(),
  {
    widgets: () => [],
    screenId: '',
    visitedScreenIds: () => [],
    simulate: false,
    openModals: () => ({}),
  },
)
const emit = defineEmits<{
  /** “默认打开”的弹窗请求打开。 */
  'open-modal': [id: string]
  'close-modal': [id: string]
  'numeric-commit': [id: string, value: unknown]
}>()

// 按 DomWidgetKind 穷举：新增类型而没有对应组件时类型检查会报错。
const DOM_WIDGETS: Record<
  DomWidgetKind,
  { component: Component; getProps: (widget: DomWidgetSnapshot) => Record<string, unknown> }
> = {
  iframe: {
    component: IframeWidget,
    getProps: ({ schema }) => ({
      screenId: props.screenId,
      visitedScreenIds: props.visitedScreenIds,
      simulate: props.simulate,
      modalParams: props.openModals[schema.id] ?? null,
      onOpen: (id: string) => emit('open-modal', id),
      onClose: (id: string) => emit('close-modal', id),
    }),
  },
  'numeric-input': {
    component: NumericInputWidget,
    getProps: () => ({
      onCommit: (id: string, value: unknown) => emit('numeric-commit', id, value),
    }),
  },
}
const getKind = (schema: BoardNode) => getComponentDefinition(schema.component)?.domWidget
const getWidget = (schema: BoardNode) => {
  const kind = getKind(schema)
  return kind && DOM_WIDGETS[kind].component
}
const getWidgetProps = (widget: DomWidgetSnapshot) => {
  const kind = getKind(widget.schema)
  return {
    schema: widget.schema,
    interactive: widget.interactive,
    ...(kind ? DOM_WIDGETS[kind].getProps(widget) : {}),
  }
}

const orderedWidgets = computed(() => [...props.widgets].sort((left, right) => left.zIndex - right.zIndex))
const getWidgetStyle = (widget: DomWidgetSnapshot): CSSProperties => ({
  width: `${widget.schema.width || 400}px`,
  height: `${widget.schema.height || 300}px`,
  transform: `translate(${widget.transform.x}px, ${widget.transform.y}px) rotate(${widget.transform.rotation}deg) scale(${widget.transform.scaleX}, ${widget.transform.scaleY})`,
  visibility: widget.visible ? 'visible' : 'hidden',
  opacity: widget.opacity,
  pointerEvents:
    widget.interactive && !isModalComponent(widget.schema.component) ? 'auto' : 'none',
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
