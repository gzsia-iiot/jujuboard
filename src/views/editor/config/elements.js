import { ref, onMounted } from 'vue'

const elements = ref([])
const elementsCategoryMap = ref({})

// 加载元素清单数据
async function loadElements() {
  try {
    const response = await fetch('/elements-manifest.json')
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }
    elements.value = await response.json()
  } catch (error) {
    console.error('元素列表加载失败 elements manifest:', error)
  }
}

const generateCategoryElements = (elementList) => {
  const categoryMap = {}
  elementList.forEach((element) => {
    if (!categoryMap[element.category]) {
      categoryMap[element.category] = []
    }
    categoryMap[element.category].push(element)
  })
  return categoryMap
}

loadElements()

export function useElements() {
  const elementsCategoryFilterMap = ref({})
  const searchElements = (query) => {
    if (!query) {
      return (elementsCategoryFilterMap.value = elementsCategoryMap.value)
    }
    const queryLower = query.toLowerCase()
    const list = elements.value.filter(
      (element) =>
        element.name.toLowerCase().includes(queryLower) ||
        element.category.toLowerCase().includes(queryLower),
    )
    elementsCategoryFilterMap.value = generateCategoryElements(list)
  }
  onMounted(async () => {
    if (elements.value.length === 0) {
      await loadElements()
      elementsCategoryMap.value = generateCategoryElements(elements.value)
      elementsCategoryFilterMap.value = elementsCategoryMap.value
    }
  })

  return {
    elements,
    elementsCategoryMap,
    elementsCategoryFilterMap,
    searchElements,
  }
}
