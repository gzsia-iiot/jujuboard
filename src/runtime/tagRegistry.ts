const DEFAULT_TAG_DATA_TYPE = 'text'
const DEFAULT_TAG_ACCESS = 'read'

const normalizeString = (value: unknown, fallbackValue = ''): string => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

export interface TagDefinition {
  id: string
  name: string
  path: string
  dataType: string
  unit: string
  /** 建议显示的小数位数。 */
  decimals?: number
  access: string
  description: string
  sourceId: string
  address: string
}

/** 接口返回的 Tag 信息，字段可能缺失或类型不符。 */
type RawTagDefinition = { [Key in keyof TagDefinition | 'tagId']?: unknown }

const normalizeCatalogPayload = (payload: unknown): RawTagDefinition[] => {
  if (Array.isArray(payload)) {
    return payload
  }

  if (payload && typeof payload === 'object') {
    const { tags, items, data } = payload as Record<string, unknown>
    if (Array.isArray(tags)) return tags
    if (Array.isArray(items)) return items
    if (Array.isArray(data)) return data
  }

  return []
}

const isDecimals = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 20

export const normalizeTagDefinition = (tag: RawTagDefinition = {}): TagDefinition | null => {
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
    ...(isDecimals(tag.decimals) ? { decimals: tag.decimals } : {}),
    access: normalizeString(tag.access, DEFAULT_TAG_ACCESS),
    description: normalizeString(tag.description),
    sourceId: normalizeString(tag.sourceId),
    address: normalizeString(tag.address),
  }
}

export const normalizeTagDefinitions = (payload: unknown): TagDefinition[] => {
  const seenIds = new Set<string>()

  return normalizeCatalogPayload(payload)
    .map((tag) => normalizeTagDefinition(tag))
    .filter((tag): tag is TagDefinition => {
      if (!tag || seenIds.has(tag.id)) {
        return false
      }

      seenIds.add(tag.id)
      return true
    })
}

export const createTagRegistry = (initialTags: unknown = []) => {
  let tags = normalizeTagDefinitions(initialTags)
  let tagMap = new Map(tags.map((tag) => [tag.id, tag]))

  const replaceAll = (nextTags: unknown = []) => {
    tags = normalizeTagDefinitions(nextTags)
    tagMap = new Map(tags.map((tag) => [tag.id, tag]))
    return tags
  }

  const getAll = () => [...tags]

  const getById = (tagId: unknown): TagDefinition | null => {
    const normalizedTagId = normalizeString(tagId)
    if (!normalizedTagId) {
      return null
    }

    return tagMap.get(normalizedTagId) ?? null
  }

  const has = (tagId: unknown) => Boolean(getById(tagId))

  const getTagIds = () => tags.map((tag) => tag.id)

  return {
    replaceAll,
    getAll,
    getById,
    has,
    getTagIds,
  }
}
