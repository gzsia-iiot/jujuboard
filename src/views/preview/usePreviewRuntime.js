import { reactive } from 'vue'
import { createActionExecutor } from '../../utils/actionExecutor.js'
import { getNodeActionsByIds, getNodeEventsForTrigger } from '../../utils/runtimeEvents.js'

const MAX_COMMAND_RESULT_HISTORY = 20

const normalizeString = (value, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

export const createPreviewRuntime = (options = {}) => {
  const session = reactive({
    openModalNodeIds: [],
    actionResults: [],
    commandResults: [],
  })

  const openModal = (nodeId) => {
    if (!nodeId || session.openModalNodeIds.includes(nodeId)) {
      return
    }

    session.openModalNodeIds.push(nodeId)
  }

  const closeModal = (nodeId) => {
    if (!nodeId) return

    const nextIndex = session.openModalNodeIds.indexOf(nodeId)
    if (nextIndex === -1) return

    session.openModalNodeIds.splice(nextIndex, 1)
  }

  const executor = createActionExecutor({
    openModal,
    navigateToScreen: options.navigateToScreen,
    updateNodeProperty: options.updateNodeProperty,
    commandGateway: options.commandGateway,
  })

  const dispatchNodeTrigger = async (node, trigger) => {
    const events = getNodeEventsForTrigger(node, trigger)
    const results = []

    for (const event of events) {
      const actions = getNodeActionsByIds(node?.actions, event.actionIds)
      const actionResults = await executor.executeMany(actions)
      results.push(...actionResults)
    }

    session.actionResults.splice(0, session.actionResults.length, ...results)
    return results
  }

  const reportCommandResult = (entry = {}) => {
    const nextEntry = {
      source: normalizeString(entry.source),
      topic: normalizeString(entry.topic),
      tagId: normalizeString(entry.tagId),
      value: entry.value,
      result: entry.result ?? null,
      timestamp: normalizeString(entry.timestamp, new Date().toISOString()),
    }

    session.commandResults.unshift(nextEntry)
    if (session.commandResults.length > MAX_COMMAND_RESULT_HISTORY) {
      session.commandResults.splice(MAX_COMMAND_RESULT_HISTORY)
    }

    return nextEntry
  }

  return {
    session,
    openModal,
    closeModal,
    dispatchNodeTrigger,
    reportCommandResult,
  }
}
