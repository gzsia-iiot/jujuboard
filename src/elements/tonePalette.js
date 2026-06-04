const normalizeTone = (value) => {
  return typeof value === 'string' ? value.trim() : ''
}

const isPaletteEntry = (value) => {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export const BUTTON_TONE_PALETTE_DEFAULTS = Object.freeze({
  offline: Object.freeze({
    backgroundFill: '#cbd5e1',
    stroke: '#94a3b8',
    textFill: '#475569',
    statusFill: '#475569',
  }),
  error: Object.freeze({
    backgroundFill: '#fecaca',
    stroke: '#ef4444',
    textFill: '#991b1b',
    statusFill: '#b91c1c',
  }),
  warning: Object.freeze({
    backgroundFill: '#fed7aa',
    stroke: '#f59e0b',
    textFill: '#9a3412',
    statusFill: '#c2410c',
  }),
  success: Object.freeze({
    backgroundFill: '#2563eb',
    stroke: '#1d4ed8',
    textFill: '#ffffff',
    statusFill: 'rgba(255, 255, 255, 0.85)',
  }),
  normal: Object.freeze({
    backgroundFill: '#f8fafc',
    stroke: '#cbd5e1',
    textFill: '#0f172a',
    statusFill: '#64748b',
  }),
})

export const NUMERIC_INPUT_TONE_PALETTE_DEFAULTS = Object.freeze({
  offline: Object.freeze({
    background: '#f8fafc',
    border: '#94a3b8',
    text: '#475569',
    accent: '#94a3b8',
    status: '#475569',
  }),
  error: Object.freeze({
    background: '#fef2f2',
    border: '#ef4444',
    text: '#991b1b',
    accent: '#dc2626',
    status: '#b91c1c',
  }),
  warning: Object.freeze({
    background: '#fff7ed',
    border: '#f59e0b',
    text: '#9a3412',
    accent: '#ea580c',
    status: '#c2410c',
  }),
  normal: Object.freeze({
    background: '#ffffff',
    border: '#cbd5e1',
    text: '#0f172a',
    accent: '#2563eb',
    status: '#64748b',
  }),
})

export const STATUS_LIGHT_TONE_PALETTE_DEFAULTS = Object.freeze({
  offline: Object.freeze({
    lampFill: '#94a3b8',
    statusFill: '#475569',
  }),
  error: Object.freeze({
    lampFill: '#ef4444',
    statusFill: '#b91c1c',
  }),
  warning: Object.freeze({
    lampFill: '#f59e0b',
    statusFill: '#c2410c',
  }),
  normal: Object.freeze({
    lampFill: '#cbd5e1',
    statusFill: '#64748b',
  }),
})

export const TAGS_TONE_PALETTE_DEFAULTS = Object.freeze({
  offline: Object.freeze({
    backgroundFill: '#f8fafc',
    stroke: '#94a3b8',
    textFill: '#64748b',
    statusFill: '#475569',
  }),
  error: Object.freeze({
    backgroundFill: '#fef2f2',
    stroke: '#ef4444',
    textFill: '#991b1b',
    statusFill: '#b91c1c',
  }),
  warning: Object.freeze({
    backgroundFill: '#fff7ed',
    stroke: '#f59e0b',
    textFill: '#9a3412',
    statusFill: '#c2410c',
  }),
  normal: Object.freeze({
    backgroundFill: '#ffffff',
    stroke: '#d1d5db',
    textFill: '#111827',
    statusFill: '#6b7280',
  }),
})

export const resolveTonePalette = (tone, paletteByTone = {}) => {
  const normalizedTone = normalizeTone(tone)

  if (normalizedTone && isPaletteEntry(paletteByTone[normalizedTone])) {
    return paletteByTone[normalizedTone]
  }

  if (isPaletteEntry(paletteByTone.normal)) {
    return paletteByTone.normal
  }

  return {}
}
