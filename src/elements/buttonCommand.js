const normalizeString = (value, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const isTruthyValue = (value) => {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on'
}

export const resolveButtonCommandValue = ({ currentValue, commandValueMode } = {}) => {
  const mode = normalizeString(commandValueMode, 'toggle')

  if (mode === 'set-true') {
    return true
  }

  if (mode === 'set-false') {
    return false
  }

  return !isTruthyValue(currentValue)
}

export const createButtonCommandPayload = ({
  currentValue,
  commandValueMode,
  commandValueKey,
  tagId,
} = {}) => {
  const payload = {
    [normalizeString(commandValueKey, 'value')]: resolveButtonCommandValue({
      currentValue,
      commandValueMode,
    }),
  }

  const normalizedTagId = normalizeString(tagId)
  if (normalizedTagId) {
    payload.tagId = normalizedTagId
  }

  return payload
}

export const shouldSwallowButtonNodeClick = ({
  directCommandEnabled,
  swallowNodeClickAction = true,
} = {}) => {
  return directCommandEnabled === true && swallowNodeClickAction !== false
}
