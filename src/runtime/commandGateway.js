const normalizeString = (value, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const createTimestamp = () => new Date().toISOString()

const normalizeGatewayResult = (result = {}, fallback = {}) => ({
  ok: result.ok === true,
  code: normalizeString(result.code, fallback.code || (result.ok === true ? 'ok' : 'error')),
  message: normalizeString(result.message, fallback.message || ''),
  ackId: normalizeString(result.ackId),
  timestamp: normalizeString(result.timestamp, createTimestamp()),
})

export const createCommandGateway = (options = {}) => {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const defaultUrl = normalizeString(options.url)

  const execute = async (command = {}) => {
    if (!defaultUrl) {
      return normalizeGatewayResult(
        { ok: false, code: 'unconfigured', message: 'command gateway url is required' },
        { code: 'unconfigured' },
      )
    }

    if (typeof fetchImpl !== 'function') {
      return normalizeGatewayResult(
        { ok: false, code: 'unavailable', message: 'command gateway fetch is unavailable' },
        { code: 'unavailable' },
      )
    }

    const response = await fetchImpl(defaultUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
    })

    let payload = {}
    try {
      payload = await response.json()
    } catch {
      payload = {}
    }

    if (!response.ok) {
      return normalizeGatewayResult(
        {
          ok: false,
          code: normalizeString(payload.code, `http-${response.status}`),
          message: normalizeString(payload.message, `command request failed: ${response.status}`),
          ackId: payload.ackId,
          timestamp: payload.timestamp,
        },
        { code: `http-${response.status}` },
      )
    }

    return normalizeGatewayResult(
      {
        ok: payload.ok !== false,
        code: payload.code,
        message: payload.message,
        ackId: payload.ackId,
        timestamp: payload.timestamp,
      },
      { code: 'accepted', message: 'command accepted' },
    )
  }

  return {
    execute,
  }
}
