import { normalizeTagDefinitions } from './tagRegistry.ts'

export interface TagCatalogClientOptions {
  url?: string
  fetchImpl?: typeof fetch
}

export const createTagCatalogClient = (options: TagCatalogClientOptions = {}) => {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const defaultUrl = typeof options.url === 'string' ? options.url.trim() : ''

  if (typeof fetchImpl !== 'function') {
    throw new Error('tag catalog fetch implementation is required')
  }

  const fetchTags = async (url = defaultUrl) => {
    if (!url) {
      throw new Error('tag catalog url is required')
    }

    const response = await fetchImpl(url)
    if (!response?.ok) {
      throw new Error(`tag catalog request failed: ${response?.status ?? 'unknown'}`)
    }

    const payload = await response.json()
    return normalizeTagDefinitions(payload)
  }

  return {
    fetchTags,
  }
}
