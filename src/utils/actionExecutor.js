const createNoopGateway = () => ({
  execute: async () => ({ ok: true, message: 'noop' }),
})

const normalizeString = (value) => {
  return typeof value === 'string' ? value.trim() : ''
}

export const createActionExecutor = (options = {}) => {
  const openModal = typeof options.openModal === 'function' ? options.openModal : () => {}
  const navigateToScreen =
    typeof options.navigateToScreen === 'function' ? options.navigateToScreen : () => {}
  const updateNodeProperty =
    typeof options.updateNodeProperty === 'function' ? options.updateNodeProperty : () => {}
  const commandGateway =
    options.commandGateway && typeof options.commandGateway.execute === 'function'
      ? options.commandGateway
      : createNoopGateway()

  const execute = async (action = {}) => {
    const type = normalizeString(action.type)

    if (type === 'open-modal') {
      const targetNodeId = normalizeString(action.targetNodeId)
      if (!targetNodeId) {
        return { ok: false, message: 'missing target node id' }
      }

      openModal(targetNodeId)
      return { ok: true }
    }

    if (type === 'navigate-screen') {
      const targetScreenId = normalizeString(action.targetScreenId)
      if (!targetScreenId) {
        return { ok: false, message: 'missing target screen id' }
      }

      navigateToScreen(targetScreenId)
      return { ok: true }
    }

    if (type === 'send-command') {
      const topic = normalizeString(action.commandTopic)
      if (!topic) {
        return { ok: false, message: 'missing command topic' }
      }

      return commandGateway.execute({
        topic,
        payload: action.commandPayload ?? {},
      })
    }

    if (type === 'control-pipeline') {
      const targetNodeId = normalizeString(action.targetNodeId)
      if (!targetNodeId) {
        return { ok: false, message: 'missing target pipeline node id' }
      }

      updateNodeProperty(targetNodeId, 'flowEnabled', action.flowEnabled !== false)
      return { ok: true }
    }

    return { ok: false, message: `unsupported action type: ${type || 'unknown'}` }
  }

  const executeMany = async (actions = []) => {
    const results = []

    for (const action of Array.isArray(actions) ? actions : []) {
      results.push(await execute(action))
    }

    return results
  }

  return {
    execute,
    executeMany,
  }
}
