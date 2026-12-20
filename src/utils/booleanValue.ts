const TRUE_TEXTS = new Set(['1', 'true', 'on'])
const FALSE_TEXTS = new Set(['0', 'false', 'off'])

/**
 * 识别设备常用的开关量写法，无法识别时返回 null。
 * 状态显示、切换命令和命令回读必须使用同一规则。
 */
export const parseBooleanValue = (value: unknown): boolean | null => {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (TRUE_TEXTS.has(text)) return true
  if (FALSE_TEXTS.has(text)) return false
  return null
}
