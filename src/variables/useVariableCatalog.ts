import { computed } from 'vue'
import { useTagCatalog } from '@/composables/useTagCatalog'
import { resolveVariableCatalog } from './variableCatalog'

export const useVariableCatalog = () => {
  const remote = useTagCatalog()
  const variables = computed(() => resolveVariableCatalog(remote.tags.value))
  const source = computed(() => remote.tags.value.length ? 'remote' : 'mock')

  return {
    variables,
    source,
    tagOptions: remote.tagOptions,
    isLoading: remote.isLoading,
    loadError: remote.loadError,
    ensureLoaded: remote.ensureLoaded,
    getTagById: remote.getTagById,
  }
}
