const normalizeString = (value) => {
  return typeof value === 'string' ? value.trim() : ''
}

export const DEFAULT_EVENT_TRIGGER = 'click'
export const DEFAULT_ACTION_TYPE = 'open-modal'

export const createDefaultNodeEvent = (id = '') => ({
  id: normalizeString(id),
  trigger: DEFAULT_EVENT_TRIGGER,
  enabled: true,
  actionIds: [],
})

export const createDefaultNodeAction = (id = '') => ({
  id: normalizeString(id),
  type: DEFAULT_ACTION_TYPE,
  enabled: true,
  targetNodeId: '',
})

const normalizeActionIds = (actionIds) => {
  if (!Array.isArray(actionIds)) {
    return []
  }

  return actionIds.map((item) => normalizeString(item)).filter(Boolean)
}

export const normalizeNodeEvents = (events) => {
  if (!Array.isArray(events)) {
    return []
  }

  return events
    .map((event) => {
      const id = normalizeString(event?.id)
      const trigger = normalizeString(event?.trigger)
      const actionIds = normalizeActionIds(event?.actionIds)

      if (!id || !trigger || !actionIds.length) {
        return null
      }

      return {
        id,
        trigger,
        enabled: event?.enabled !== false,
        actionIds,
      }
    })
    .filter(Boolean)
}

export const normalizeNodeActions = (actions) => {
  if (!Array.isArray(actions)) {
    return []
  }

  return actions
    .map((action) => {
      const id = normalizeString(action?.id)
      const type = normalizeString(action?.type)

      if (!id || !type) {
        return null
      }

      return {
        ...action,
        id,
        type,
        enabled: action?.enabled !== false,
      }
    })
    .filter(Boolean)
}

export const getNodeEventsForTrigger = (node, trigger) => {
  const normalizedTrigger = normalizeString(trigger)
  if (!normalizedTrigger) {
    return []
  }

  return normalizeNodeEvents(node?.events).filter(
    (event) => event.enabled && event.trigger === normalizedTrigger,
  )
}

export const getNodeActionsByIds = (actions, actionIds) => {
  const normalizedActions = normalizeNodeActions(actions)
  const actionMap = new Map(normalizedActions.map((action) => [action.id, action]))

  return normalizeActionIds(actionIds)
    .map((actionId) => actionMap.get(actionId) ?? null)
    .filter((action) => action?.enabled)
}
