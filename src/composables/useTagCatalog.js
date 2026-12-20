import { computed, ref } from 'vue'
import { createTagCatalogClient } from '@/runtime/tagCatalogClient'
import { createTagRegistry } from '@/runtime/tagRegistry'

const tagRegistry = createTagRegistry()
const tags = ref([])
const isLoading = ref(false)
const loadError = ref('')
const hasLoaded = ref(false)
let pendingRequest = null

const normalizeString = (value) => {
  return typeof value === 'string' ? value.trim() : ''
}

const getDefaultTagCatalogUrl = () => {
  return normalizeString(import.meta.env.VITE_TAG_CATALOG_URL)
}

const applyTags = (nextTags = []) => {
  tags.value = tagRegistry.replaceAll(nextTags)
  return tags.value
}

export const useTagCatalog = () => {
  const ensureLoaded = async (options = {}) => {
    const force = options.force === true
    const url = normalizeString(options.url) || getDefaultTagCatalogUrl()

    if (!force && hasLoaded.value) {
      return tags.value
    }

    if (pendingRequest) {
      return pendingRequest
    }

    if (!url) {
      loadError.value = '未配置 Tag 列表接口'
      return tags.value
    }

    isLoading.value = true
    loadError.value = ''

    const client = createTagCatalogClient({ url })
    pendingRequest = client
      .fetchTags()
      .then((nextTags) => {
        hasLoaded.value = true
        return applyTags(nextTags)
      })
      .catch((error) => {
        const detail = error instanceof Error && error.message ? `（${error.message}）` : ''
        loadError.value = `Tag 列表加载失败${detail}`
        return tags.value
      })
      .finally(() => {
        pendingRequest = null
        isLoading.value = false
      })

    return pendingRequest
  }

  const tagOptions = computed(() => {
    return tags.value.map((tag) => ({
      label: tag.name === tag.id ? tag.id : `${tag.name} · ${tag.id}`,
      value: tag.id,
    }))
  })

  const getTagById = (tagId) => tagRegistry.getById(tagId)

  return {
    isConfigured: Boolean(getDefaultTagCatalogUrl()),
    tags,
    tagOptions,
    isLoading,
    loadError,
    hasLoaded,
    ensureLoaded,
    getTagById,
  }
}
