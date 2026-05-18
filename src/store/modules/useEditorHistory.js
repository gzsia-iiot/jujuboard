import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

/**
 * 历史记录 store。
 * 负责命令入栈、撤销重做、保存点和历史元信息。
 * 不负责具体节点变更逻辑；业务命令由各领域 store 组装后交给这里执行。
 */
export const useEditorHistoryStore = defineStore('editor-history', () => {
  // 历史记录栈
  const historyStack = ref([])
  const currentIndex = ref(-1)
  const savedIndex = ref(-1)
  const maxHistorySize = ref(50)

  // 计算属性
  const canUndo = computed(() => currentIndex.value >= 0)
  const canRedo = computed(() => currentIndex.value < historyStack.value.length - 1)
  const hasUnsavedChanges = computed(() => savedIndex.value !== currentIndex.value)
  const historyInfo = computed(() => ({
    currentIndex: currentIndex.value,
    historyLength: historyStack.value.length,
    historySize: historyStack.value.length,
    canUndo: canUndo.value,
    canRedo: canRedo.value,
    hasUnsavedChanges: hasUnsavedChanges.value,
  }))

  // ===== 核心方法 =====

  /**
   * 执行命令并添加到历史记录
   * @param {Object} command - 命令对象，需要实现 execute() 和 undo() 方法
   */
  const executeCommand = (command) => {
    // 清除当前索引之后的历史记录
    if (currentIndex.value < historyStack.value.length - 1) {
      historyStack.value.splice(currentIndex.value + 1)
    }

    const previousCommand = historyStack.value[currentIndex.value]
    const canMerge =
      previousCommand &&
      typeof previousCommand.canMergeWith === 'function' &&
      typeof previousCommand.mergeWith === 'function' &&
      previousCommand.canMergeWith(command)

    if (canMerge) {
      command.execute()
      previousCommand.mergeWith(command)
      return previousCommand
    }

    // 执行命令
    command.execute()

    // 添加到历史记录
    historyStack.value.push(command)
    currentIndex.value++

    // 限制历史记录大小
    if (historyStack.value.length > maxHistorySize.value) {
      historyStack.value.shift()
      currentIndex.value--
      if (savedIndex.value >= 0) {
        savedIndex.value--
      }
    }

    return command
  }

  // 基础历史记录操作
  const pushCommand = (command) => {
    // 如果当前索引不是最后一个，移除之后的命令
    if (currentIndex.value < historyStack.value.length - 1) {
      historyStack.value.splice(currentIndex.value + 1)
    }
    historyStack.value.push(command)
    currentIndex.value++
  }

  const undo = () => {
    if (canUndo.value) {
      const command = historyStack.value[currentIndex.value]
      command.undo()
      currentIndex.value--
      return true
    }

    return false
  }

  const redo = () => {
    if (canRedo.value) {
      const command = historyStack.value[currentIndex.value + 1]
      command.execute()
      currentIndex.value++
      return true
    }

    return false
  }

  /**
   * 清空历史记录
   */
  const clearHistory = () => {
    historyStack.value = []
    currentIndex.value = -1
    savedIndex.value = -1
  }

  const setSavePoint = () => {
    savedIndex.value = currentIndex.value
  }

  const getHistoryInfo = () => historyInfo.value

  const getHistory = () => {
    return historyStack.value.map((command, index) => ({
      index,
      description: command.getDescription?.() || `Command ${index + 1}`,
      isCurrent: index <= currentIndex.value,
      isActive: index === currentIndex.value,
    }))
  }

  /**
   * 设置最大历史记录大小
   * @param {number} size - 最大历史记录条数
   */
  const setMaxHistorySize = (size) => {
    if (size > 0) {
      maxHistorySize.value = size
    }
  }

  return {
    // 状态
    historyStack,
    currentIndex,

    // 计算属性
    canUndo,
    canRedo,
    hasUnsavedChanges,
    historyInfo,
    // 方法
    executeCommand,
    undo,
    redo,
    clearHistory,
    setSavePoint,
    getHistoryInfo,
    getHistory,
    setMaxHistorySize,
  }
})
