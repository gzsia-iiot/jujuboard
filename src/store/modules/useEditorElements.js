import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import defaultImageElements from '@/assets/elements-manifest.json'

/**
 * 生成元素分类映射
 * @param {Array} elementList - 元素列表
 * @returns {Object} 分类映射对象
 */
const generateCategoryElements = (elementList) => {
  return elementList.reduce((categoryMap, element) => {
    const category = element.category || '未分类'
    if (!categoryMap[category]) {
      categoryMap[category] = []
    }
    categoryMap[category].push(element)
    return categoryMap
  }, {})
}

/**
 * 匹配元素搜索条件
 * @param {Object} element - 元素对象
 * @param {string} query - 搜索关键词
 * @returns {boolean} 是否匹配
 */
const matchElement = (element, query) => {
  const queryLower = query.toLowerCase()
  const name = String(element.name || '').toLowerCase()
  const category = String(element.category || '').toLowerCase()
  return name.includes(queryLower) || category.includes(queryLower)
}

/**
 * 编辑器元素管理 Store
 */
export const useEditorElementsStore = defineStore('editor-elements', () => {
  // 元素列表
  const elements = ref(Array.isArray(defaultImageElements) ? [...defaultImageElements] : [])

  // 按分类组织的元素映射
  const elementsCategoryMap = computed(() => generateCategoryElements(elements.value))

  // 过滤后的分类元素映射
  const elementsCategoryFilterMap = ref(elementsCategoryMap.value)

  /**
   * 搜索元素
   * @param {string} query - 搜索关键词
   */
  const searchElements = (query) => {
    if (!query?.trim()) {
      elementsCategoryFilterMap.value = elementsCategoryMap.value
      return
    }

    const filteredList = elements.value.filter((el) => matchElement(el, query))
    elementsCategoryFilterMap.value = generateCategoryElements(filteredList)
  }

  /**
   * 重置搜索过滤
   */
  const resetFilter = () => {
    elementsCategoryFilterMap.value = elementsCategoryMap.value
  }

  return {
    elements,
    elementsCategoryMap,
    elementsCategoryFilterMap,
    searchElements,
    resetFilter,
  }
})
