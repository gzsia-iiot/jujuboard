import { ref, computed, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import defaultImageElements from '@/assets/elements-manifest.json'
import { builtInEditorElements } from '@/elements/builtInElements'

const FALLBACK_CATEGORY = '未分类'

/**
 * 规范化搜索关键词
 * @param {string} query - 搜索关键词
 * @returns {string} 规范化后的关键词
 */
const normalizeQuery = (query) => (typeof query === 'string' ? query.trim().toLowerCase() : '')

/**
 * 创建元素搜索文本
 * @param {Object} element - 元素对象
 * @returns {string} 搜索文本
 */
const createElementSearchText = (element) => {
  return [element.name, element.category].filter(Boolean).join(' ').toLowerCase()
}

/**
 * 解析默认元素列表
 * @param {Array} elementList - 元素列表
 * @returns {Array} 可用元素列表
 */
const resolveElements = (elementList) => (Array.isArray(elementList) ? elementList : [])

const getDefaultElements = () => [
  ...builtInEditorElements,
  ...resolveElements(defaultImageElements),
]

/**
 * 生成元素分类映射
 * @param {Array} elementList - 元素列表
 * @returns {Object} 分类映射对象
 */
const generateCategoryElements = (elementList) => {
  return elementList.reduce((categoryMap, element) => {
    const category = element.category || FALLBACK_CATEGORY
    if (!categoryMap[category]) {
      categoryMap[category] = []
    }
    categoryMap[category].push(element)
    return categoryMap
  }, {})
}

/**
 * 编辑器元素管理 Store
 */
export const useEditorElementsStore = defineStore('editor-elements', () => {
  // 元素列表
  const elements = shallowRef(getDefaultElements())

  // 搜索关键词
  const searchQuery = ref('')

  // 元素搜索索引
  const indexedElements = computed(() => {
    return elements.value.map((element) => ({
      element,
      searchText: createElementSearchText(element),
    }))
  })

  // 当前搜索关键词
  const normalizedSearchQuery = computed(() => normalizeQuery(searchQuery.value))

  // 过滤后的元素列表
  const filteredElements = computed(() => {
    if (!normalizedSearchQuery.value) {
      return elements.value
    }

    return indexedElements.value
      .filter(({ searchText }) => searchText.includes(normalizedSearchQuery.value))
      .map(({ element }) => element)
  })

  // 按分类组织的元素映射
  const elementsCategoryMap = computed(() => generateCategoryElements(elements.value))

  // 过滤后的分类元素映射
  const elementsCategoryFilterMap = computed(() => generateCategoryElements(filteredElements.value))

  /**
   * 设置搜索关键词
   * @param {string} query - 搜索关键词
   */
  const searchElements = (query) => {
    searchQuery.value = typeof query === 'string' ? query : ''
  }

  /**
   * 重置搜索过滤
   */
  const resetFilter = () => {
    searchQuery.value = ''
  }

  return {
    elements,
    searchQuery,
    filteredElements,
    elementsCategoryMap,
    elementsCategoryFilterMap,
    searchElements,
    resetFilter,
  }
})
