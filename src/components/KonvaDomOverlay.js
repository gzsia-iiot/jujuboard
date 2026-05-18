import {
  h,
  ref,
  defineComponent,
  resolveComponent,
  onMounted,
  onUpdated,
  onBeforeUnmount,
  onUnmounted,
  watch,
  nextTick,
} from 'vue'

const applyDomProps = (element, divProps = {}) => {
  const { style, class: className, className: rawClassName, ...restProps } = divProps

  if (rawClassName || className) {
    element.className = rawClassName || className
  } else {
    element.removeAttribute('class')
  }

  Object.assign(element.style, style || {})

  Object.entries(restProps).forEach(([key, value]) => {
    if (value == null) {
      element.removeAttribute(key)
      return
    }

    element[key] = value
  })
}

export const KonvaDomOverlay = defineComponent({
  name: 'KonvaDomOverlay',
  props: {
    componentPrefix: {
      type: String,
      default: 'Konva',
    },
    groupProps: {
      type: Object,
      default: () => ({}),
    },
    divProps: {
      type: Object,
      default: () => ({}),
    },
    transform: {
      type: Boolean,
      default: true,
    },
    transformFunc: {
      type: Function,
      default: null,
    },
    zIndex: {
      type: Number,
      default: 2,
    },
  },
  setup(props, { slots }) {
    const GroupComp = resolveComponent(`${props.componentPrefix}Group`)
    const groupRef = ref(null)
    const contentRef = ref(null)
    let mountedOverlayElement = null

    const getGroupNode = () => {
      return groupRef.value?.getNode?.() ?? null
    }

    const cleanupOverlay = () => {
      const overlayElement = mountedOverlayElement ?? contentRef.value
      if (!overlayElement) {
        return
      }

      overlayElement.parentNode?.removeChild(overlayElement)

      if (mountedOverlayElement === overlayElement) {
        mountedOverlayElement = null
      }
    }

    const syncOverlay = () => {
      const groupNode = getGroupNode()
      const overlayElement = contentRef.value

      if (!groupNode || !overlayElement) {
        return
      }

      const stageContainer = groupNode.getStage?.()?.container?.()
      if (!stageContainer) {
        return
      }

      const attrs = props.transform
        ? groupNode.getAbsoluteTransform().decompose()
        : { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }
      const nextAttrs = props.transformFunc ? props.transformFunc(attrs) : attrs

      overlayElement.style.position = 'absolute'
      overlayElement.style.top = '0px'
      overlayElement.style.left = '0px'
      overlayElement.style.zIndex = String(props.zIndex)
      overlayElement.style.transformOrigin = 'top left'

      if (Number.isFinite(props.groupProps?.width)) {
        overlayElement.style.width = `${props.groupProps.width}px`
      }

      if (Number.isFinite(props.groupProps?.height)) {
        overlayElement.style.height = `${props.groupProps.height}px`
      }

      overlayElement.style.transform = props.transform
        ? `translate(${nextAttrs.x}px, ${nextAttrs.y}px) rotate(${nextAttrs.rotation}deg) scaleX(${nextAttrs.scaleX}) scaleY(${nextAttrs.scaleY})`
        : ''

      applyDomProps(overlayElement, props.divProps)
    }

    const mountOverlay = async () => {
      await nextTick()

      const groupNode = getGroupNode()
      const overlayElement = contentRef.value
      const stageContainer = groupNode?.getStage?.()?.container?.()

      if (!groupNode || !overlayElement || !stageContainer) {
        return
      }

      stageContainer.style.position = 'relative'

      if (overlayElement.parentNode && overlayElement.parentNode !== stageContainer) {
        overlayElement.parentNode.removeChild(overlayElement)
      }

      if (overlayElement.parentNode !== stageContainer) {
        stageContainer.appendChild(overlayElement)
      }

      mountedOverlayElement = overlayElement

      groupNode.off('absoluteTransformChange', syncOverlay)
      groupNode.on('absoluteTransformChange', syncOverlay)
      syncOverlay()
    }

    onMounted(() => {
      mountOverlay()
    })

    onUpdated(() => {
      mountOverlay()
    })

    onBeforeUnmount(() => {
      const groupNode = getGroupNode()
      groupNode?.off('absoluteTransformChange', syncOverlay)
      cleanupOverlay()
    })

    onUnmounted(() => {
      cleanupOverlay()
    })

    watch(
      () => [props.groupProps, props.divProps, props.transform, props.transformFunc, props.zIndex],
      () => {
        nextTick(() => {
          syncOverlay()
        })
      },
      { deep: true },
    )

    return () =>
      h(GroupComp, { ref: groupRef, config: props.groupProps }, () =>
        h('div', { ref: contentRef }, slots.default?.()),
      )
  },
})
