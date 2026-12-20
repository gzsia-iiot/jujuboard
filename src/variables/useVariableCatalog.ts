import { computed } from 'vue'
import { useTagCatalog } from '@/composables/useTagCatalog'
import { findUnlistedTagIds, getCatalogStatus, resolveVariableCatalog } from './variableCatalog'

export const useVariableCatalog = () => {
  const remote = useTagCatalog()
  const variables = computed(() => resolveVariableCatalog(remote.tags.value))
  const hasRemoteTags = computed(() => remote.tags.value.length > 0)
  const status = computed(() =>
    getCatalogStatus({
      isConfigured: remote.isConfigured,
      hasRemoteTags: hasRemoteTags.value,
      isLoading: remote.isLoading.value,
      loadError: remote.loadError.value,
    }),
  )
  // 仿真预览始终可以使用示例变量，编辑时是否可选由列表状态决定。
  const selectableVariables = computed(() =>
    hasRemoteTags.value || status.value.showExamples ? variables.value : [],
  )

  return {
    variables,
    selectableVariables,
    status,
    hasRemoteTags,
    getUnlistedTagIds: (tagIds: string[]) => findUnlistedTagIds(tagIds, remote.tags.value),
    retry: () => remote.ensureLoaded({ force: true }),
    tagOptions: remote.tagOptions,
    isLoading: remote.isLoading,
    loadError: remote.loadError,
    ensureLoaded: remote.ensureLoaded,
    getTagById: remote.getTagById,
  }
}
