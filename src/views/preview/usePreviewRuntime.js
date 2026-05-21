import { reactive } from 'vue'
import { createActionExecutor } from '../../utils/actionExecutor.js'
import { getNodeActionsByIds, getNodeEventsForTrigger } from '../../utils/runtimeEvents.js'

export const createPreviewRuntime = (options = {}) => {
  const session = reactive({
    openModalNodeIds: [],
    actionResults: [],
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

  return {
    session,
    openModal,
    closeModal,
    dispatchNodeTrigger,
  }
}
