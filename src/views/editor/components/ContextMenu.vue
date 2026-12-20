<template>
  <transition
    enter-active-class="transition duration-150 ease-out"
    enter-from-class="translate-y-1 opacity-0"
    enter-to-class="translate-y-0 opacity-100"
    leave-active-class="transition duration-100 ease-in"
    leave-from-class="translate-y-0 opacity-100"
    leave-to-class="translate-y-1 opacity-0"
  >
    <div
      v-if="visible"
      ref="menuRef"
      class="context-menu"
      :style="menuStyle"
      @mousedown.stop
      @click.stop
      @contextmenu.prevent
    >
      <div v-for="item in items" :key="item.key" class="context-menu-entry">
        <button
          type="button"
          class="context-menu-item"
          :class="{ danger: item.danger }"
          :disabled="item.disabled"
          @click="handleItemClick(item)"
        >
          <span class="context-menu-label">{{ item.label }}</span>
          <span v-if="item.shortcut" class="context-menu-shortcut">{{ item.shortcut }}</span>
        </button>

        <div v-if="item.separator" class="context-menu-separator" aria-hidden="true"></div>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps({
  x: {
    type: Number,
    default: 0,
  },
  y: {
    type: Number,
    default: 0,
  },
  selectionCount: {
    type: Number,
    default: 0,
  },
  editorState: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['action'])
const visible = defineModel('visible', { default: false })

const menuRef = ref(null)
const position = ref({ x: 0, y: 0 })

const hasSelection = computed(() => props.selectionCount > 0)

const items = computed(() => {
  const paste = {
    key: 'paste',
    label: '粘贴',
    shortcut: 'Cmd/Ctrl+V',
    disabled: !props.editorState?.hasClipboard,
  }
  if (hasSelection.value) {
    return [
      { key: 'pan-selection', label: '定位到选中' },
      { key: 'zoom-selection', label: '适配到选中', separator: true },
      { key: 'copy', label: '复制', shortcut: 'Cmd/Ctrl+C' },
      { key: 'cut', label: '剪切', shortcut: 'Cmd/Ctrl+X' },
      paste,
      {
        key: 'duplicate',
        label: props.editorState?.duplicateLabel || '重复',
        shortcut: 'Cmd/Ctrl+D',
      },
      { key: 'copy-to-devices', label: '复制到其他设备…' },
      props.editorState?.hasDevices
        ? { key: 'detach-template', label: '解除模板关联' }
        : { key: 'save-template', label: '存为设备模板…' },
      { key: 'select-all', label: '全选', shortcut: 'Cmd/Ctrl+A' },
      {
        key: 'toggle-lock',
        label: props.editorState?.lockLabel || '锁定 / 解锁',
        shortcut: 'Cmd/Ctrl+L',
      },
      {
        key: 'group',
        label: props.editorState?.groupLabel || '编组',
        shortcut: 'Cmd/Ctrl+G',
        disabled: !props.editorState?.canGroup,
      },
      {
        key: 'ungroup',
        label: props.editorState?.ungroupLabel || '取消编组',
        shortcut: 'Cmd/Ctrl+Shift+G',
        disabled: !props.editorState?.canUngroup,
      },
      {
        key: 'layer-up',
        label: props.editorState?.layerUpLabel || '上移一层',
        shortcut: 'Cmd/Ctrl+]',
      },
      {
        key: 'layer-down',
        label: props.editorState?.layerDownLabel || '下移一层',
        shortcut: 'Cmd/Ctrl+[',
      },
      {
        key: 'layer-top',
        label: props.editorState?.layerTopLabel || '置于顶层',
        shortcut: 'Cmd/Ctrl+Shift+]',
      },
      {
        key: 'layer-bottom',
        label: props.editorState?.layerBottomLabel || '置于底层',
        shortcut: 'Cmd/Ctrl+Shift+[',
        separator: true,
      },
      { key: 'clear-selection', label: '取消选择' },
      {
        key: 'delete',
        label: props.editorState?.deleteLabel || '删除元素',
        shortcut: 'Delete',
        danger: true,
      },
    ]
  }

  return [
    { key: 'zoom-fit', label: '适合窗口' },
    { key: 'zoom-selection', label: '适配到选中' },
    { key: 'select-all', label: '全选' },
    paste,
    { key: 'zoom-actual', label: '实际大小' },
    { key: 'canvas-top-left', label: '移动到左上角' },
    { key: 'center-canvas', label: '居中画布' },
  ]
})

const updatePosition = async () => {
  await nextTick()

  if (!visible.value || !menuRef.value) return

  const rect = menuRef.value.getBoundingClientRect()
  const padding = 12

  position.value = {
    x: Math.max(padding, Math.min(props.x, window.innerWidth - rect.width - padding)),
    y: Math.max(padding, Math.min(props.y, window.innerHeight - rect.height - padding)),
  }
}

const menuStyle = computed(() => ({
  left: `${position.value.x}px`,
  top: `${position.value.y}px`,
}))

const closeMenu = () => {
  visible.value = false
}

const handleItemClick = (item) => {
  if (!item || item.disabled) return

  closeMenu()
  emit('action', item.key)
}

const handleDocumentMouseDown = (event) => {
  if (!visible.value) return
  if (typeof event.button === 'number' && event.button !== 0) return
  if (menuRef.value?.contains(event.target)) return

  closeMenu()
}

const handleDocumentKeyDown = (event) => {
  if (visible.value && event.key === 'Escape') {
    closeMenu()
  }
}

watch(
  () => [visible.value, props.x, props.y, props.selectionCount],
  ([isVisible]) => {
    if (!isVisible) return

    position.value = { x: props.x, y: props.y }
    updatePosition()
  },
)

onMounted(() => {
  document.addEventListener('mousedown', handleDocumentMouseDown)
  document.addEventListener('keydown', handleDocumentKeyDown)
})

onUnmounted(() => {
  document.removeEventListener('mousedown', handleDocumentMouseDown)
  document.removeEventListener('keydown', handleDocumentKeyDown)
})
</script>

<style scoped>
.context-menu {
  position: fixed;
  z-index: 60;
  min-width: 200px;
  padding: 6px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 18px 42px rgba(15, 23, 42, 0.16);
  backdrop-filter: blur(12px);
}

.context-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  margin: 0;
  padding: 9px 10px;
  border: 0;
  background: transparent;
  color: #0f172a;
  font-size: 13px;
  text-align: left;
  border-radius: 8px;
}

.context-menu-entry {
  display: flex;
  flex-direction: column;
}

.context-menu-separator {
  height: 1px;
  margin: 4px 10px;
  background: rgba(226, 232, 240, 0.95);
}

.context-menu-item:not(:disabled):hover {
  background: #eff6ff;
}

.context-menu-item:disabled {
  color: #94a3b8;
  cursor: not-allowed;
}

.context-menu-item.danger {
  color: #b91c1c;
}

.context-menu-item.danger:not(:disabled):hover {
  background: #fef2f2;
}

.context-menu-label {
  font-weight: 500;
}

.context-menu-shortcut {
  color: #64748b;
  font-size: 12px;
}
</style>
