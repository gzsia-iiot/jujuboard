import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export const useEditorSelectionStore = defineStore('editor-selection', () => {
  const selectedIds = ref([])

  // 计算属性
  const firstId = computed(() => selectedIds.value[0])
  const count = computed(() => selectedIds.value.length)
  const isEmpty = computed(() => count.value === 0)

  // 动作
  const select = (id) => {
    // 确保 id 存在且有效
    if (id) {
      selectedIds.value = [id]
    }
  }

  const toggle = (id) => {
    if (!id) return
    const index = selectedIds.value.indexOf(id)
    if (index === -1) {
      selectedIds.value.push(id)
    } else {
      selectedIds.value.splice(index, 1)
    }
  }

  const clear = () => {
    selectedIds.value = []
  }

  const setSelectedIds = (ids) => {
    selectedIds.value = Array.isArray(ids) ? [...new Set(ids.filter(Boolean))] : []
  }

  // 检查是否选中
  const isSelected = (id) => selectedIds.value.includes(id)

  return {
    selectedIds,
    firstId,
    count,
    isEmpty,
    select,
    toggle,
    clear,
    setSelectedIds,
    isSelected,
  }
})
