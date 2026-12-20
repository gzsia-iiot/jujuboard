/** 传给目标画面的参数，键与模板变量同名，例如 $dev，画面中写作 ${$dev}。 */
export type ScreenParams = Record<string, string>

/** 统一为带 $ 的变量名，不能用作变量名时返回空字符串。 */
export const toParamName = (name: string) => {
  const text = name.trim()
  const paramName = text.startsWith('$') ? text : `$${text}`
  return /^\$[^\s${}.]+$/.test(paramName) ? paramName : ''
}

/** 校验并整理外部数据中的参数，无法识别时抛出原因。 */
export const parseScreenParams = (raw: unknown): ScreenParams => {
  if (raw === undefined || raw === null) return {}
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('画面参数必须是 JSON 对象')
  return Object.fromEntries(
    Object.entries(raw).map(([name, value]) => {
      const paramName = toParamName(name)
      if (!paramName) throw new Error(`画面参数名 ${name} 无效`)
      if (typeof value !== 'string' && typeof value !== 'number') {
        throw new Error(`画面参数 ${name} 必须是文字或数字`)
      }
      return [paramName, String(value).trim()]
    }),
  )
}

/** 写入预览地址的 params，没有参数时为空字符串。 */
export const stringifyScreenParams = (params: ScreenParams) =>
  Object.keys(params).length ? JSON.stringify(params) : ''

/** 读取预览地址的 params。 */
export const readScreenParams = (text: unknown): ScreenParams => {
  if (text === undefined || text === null || text === '') return {}
  let raw: unknown
  try {
    raw = JSON.parse(String(text))
  } catch {
    throw new Error('画面参数不是有效的 JSON')
  }
  return parseScreenParams(raw)
}
