const DEFAULT_TAG_DATA_TYPE = 'text'
const DEFAULT_TAG_ACCESS = 'read'

const normalizeString = (value, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const normalizeCatalogPayload = (payload) => {
  if (Array.isArray(payload)) {
    return payload
  }

  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.tags)) return payload.tags
    if (Array.isArray(payload.items)) return payload.items
    if (Array.isArray(payload.data)) return payload.data
  }

  return []
}

export const normalizeTagDefinition = (tag = {}) => {
  const id = normalizeString(tag.id || tag.tagId)

  if (!id) {
    return null
  }

  return {
    id,
    name: normalizeString(tag.name, id),
    path: normalizeString(tag.path),
    dataType: normalizeString(tag.dataType, DEFAULT_TAG_DATA_TYPE),
    unit: normalizeString(tag.unit),
    access: normalizeString(tag.access, DEFAULT_TAG_ACCESS),
    description: normalizeString(tag.description),
    sourceId: normalizeString(tag.sourceId),
    address: normalizeString(tag.address),
  }
}

export const normalizeTagDefinitions = (payload) => {
  const seenIds = new Set()

  return normalizeCatalogPayload(payload)
    .map((tag) => normalizeTagDefinition(tag))
    .filter((tag) => {
      if (!tag || seenIds.has(tag.id)) {
        return false
      }

      seenIds.add(tag.id)
      return true
    })
}

export const createTagRegistry = (initialTags = []) => {
  let tags = normalizeTagDefinitions(initialTags)
  let tagMap = new Map(tags.map((tag) => [tag.id, tag]))

  const replaceAll = (nextTags = []) => {
    tags = normalizeTagDefinitions(nextTags)
    tagMap = new Map(tags.map((tag) => [tag.id, tag]))
    return tags
  }

  const getAll = () => [...tags]

  const getById = (tagId) => {
    const normalizedTagId = normalizeString(tagId)
    if (!normalizedTagId) {
      return null
    }

    return tagMap.get(normalizedTagId) ?? null
  }

  const has = (tagId) => Boolean(getById(tagId))

  const getTagIds = () => tags.map((tag) => tag.id)

  return {
    replaceAll,
    getAll,
    getById,
    has,
    getTagIds,
  }
}
