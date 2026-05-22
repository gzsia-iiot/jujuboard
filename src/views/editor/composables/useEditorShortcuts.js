import { onMounted, onUnmounted } from 'vue'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorSelectionStore } from '@/store/modules/useEditorSelection'

const isPrimaryModifier = (event) => event.ctrlKey || event.metaKey

const isEditableTarget = (target) => {
  if (!target) return false

  const tagName = target.tagName?.toUpperCase?.() ?? ''
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || target.isContentEditable
}

const normalizeKey = (event) => {
  if (event.code === 'BracketLeft') return '['
  if (event.code === 'BracketRight') return ']'
  return event.key?.toLowerCase?.() ?? ''
}

/**
 * 编辑器快捷键处理组合式函数
 */
export function useEditorShortcuts(actions = {}) {
  const nodeManager = useEditorNodesStore()
  const selectionStore = useEditorSelectionStore()

  const removeSelectedNodes = () => {
    if (selectionStore.isEmpty) return false

    nodeManager?.removeNodesWithHistory(selectionStore.selectedIds)
    selectionStore.clear()
    return true
  }

  const handleKeydown = (e) => {
    if (isEditableTarget(e.target)) {
      return
    }

    const key = normalizeKey(e)
    const isCtrlOrCmd = isPrimaryModifier(e)

    if (isCtrlOrCmd) {
      switch (key) {
        case 'z':
          e.preventDefault()
          if (e.shiftKey) {
            actions.redo?.() ?? nodeManager?.redo()
          } else {
            actions.undo?.() ?? nodeManager?.undo()
          }
          break

        case 'y':
          e.preventDefault()
          actions.redo?.() ?? nodeManager?.redo()
          break

        case 's':
          e.preventDefault()
          actions.save?.() ?? nodeManager?.setSavePoint()
          break

        case 'd':
          e.preventDefault()
          actions.duplicateSelection?.()
          break

        case 'c':
          e.preventDefault()
          actions.copySelection?.()
          break

        case 'v':
          e.preventDefault()
          actions.pasteSelection?.()
          break

        case 'a':
          e.preventDefault()
          actions.selectAll?.()
          break

        case 'g':
          e.preventDefault()
          if (e.shiftKey) {
            actions.ungroupSelection?.()
          } else {
            actions.groupSelection?.()
          }
          break

        case 'l':
          e.preventDefault()
          actions.toggleLockSelection?.()
          break

        case '[':
          e.preventDefault()
          if (e.shiftKey) {
            actions.sendSelectionToBack?.()
          } else {
            actions.moveSelectionBackward?.()
          }
          break

        case ']':
          e.preventDefault()
          if (e.shiftKey) {
            actions.bringSelectionToFront?.()
          } else {
            actions.moveSelectionForward?.()
          }
          break
      }
    }

    if (e.shiftKey && !isCtrlOrCmd && !e.altKey) {
      switch (key) {
        case '1':
          e.preventDefault()
          actions.zoomToFit?.()
          break

        case '2':
          e.preventDefault()
          actions.zoomToSelection?.()
          break
      }
      return
    }

    switch (e.key) {
      case 'Delete':
      case 'Backspace':
        if (actions.deleteSelection?.() ?? removeSelectedNodes()) {
          e.preventDefault()
        }
        break

      case 'Escape':
        selectionStore.clear()
        break

      case 'f':
      case 'F':
        e.preventDefault()
        actions.panToSelection?.()
        break
    }
  }

  onMounted(() => {
    document.addEventListener('keydown', handleKeydown)
  })

  onUnmounted(() => {
    document.removeEventListener('keydown', handleKeydown)
  })

  return {
    handleKeydown,
  }
}
