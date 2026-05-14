import { onMounted, onUnmounted } from 'vue'
import { useEditorNodesStore } from '@/store/modules/useEditorNodes'
import { useEditorHistoryStore } from '@/store/modules/useEditorHistory'
import { useEditorSelectionStore } from '@/store/modules/useEditorSelection'

/**
 * 编辑器快捷键处理组合式函数
 */
export function useEditorShortcuts(actions = {}) {
  const nodeManager = useEditorNodesStore()
  const historyStore = useEditorHistoryStore()
  const selectionStore = useEditorSelectionStore()

  const removeSelectedNodes = () => {
    if (selectionStore.isEmpty) return false

    nodeManager?.removeNodesWithHistory(selectionStore.selectedIds)
    selectionStore.clear()
    return true
  }

  const handleKeydown = (e) => {
    // 检查是否在输入框中
    if (
      e.target.tagName === 'INPUT' ||
      e.target.tagName === 'TEXTAREA' ||
      e.target.isContentEditable
    ) {
      return
    }

    const isCtrlOrCmd = e.ctrlKey || e.metaKey

    if (isCtrlOrCmd) {
      switch (e.key.toLowerCase()) {
        case 'z':
          e.preventDefault()
          if (e.shiftKey) {
            // Ctrl+Shift+Z: 重做
            historyStore?.redo()
          } else {
            // Ctrl+Z: 撤销
            historyStore?.undo()
          }
          break

        case 'y':
          e.preventDefault()
          // Ctrl+Y: 重做
          historyStore?.redo()
          break

        case 's':
          e.preventDefault()
          // Ctrl+S: 保存
          nodeManager?.setSavePoint()
          console.log('项目已保存')
          break

        case 'd':
          e.preventDefault()
          // Ctrl+D: 复制选中元素
          // 这里需要从父组件传入选中的节点ID
          console.log('复制功能需要选中的节点信息')
          break

        case 'a':
          e.preventDefault()
          // Ctrl+A: 全选
          console.log('全选功能')
          break

        case '2':
          if (e.shiftKey) {
            e.preventDefault()
            actions.zoomToSelection?.()
          }
          break

        case '1':
          if (e.shiftKey) {
            e.preventDefault()
            actions.zoomToFit?.()
          }
          break
      }
    } else {
      switch (e.key) {
        case 'Delete':
        case 'Backspace':
          // Delete/Backspace: 删除选中元素
          if (removeSelectedNodes()) {
            e.preventDefault()
          }
          break

        case 'Escape':
          // ESC: 取消选择
          selectionStore.clear()
          break

        case 'f':
        case 'F':
          e.preventDefault()
          actions.panToSelection?.()
          break
      }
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
