export interface FitTextOptions {
  text: string
  fontSize: number
  lineHeight: number
  width: number
  height: number
  measure: (text: string, fontSize: number) => number
}

/** 数字放不下时的显示。只显示一部分会被误读，例如 1450 显示成 145。 */
export const OVERFLOW_TEXT = '###'
const MIN_FONT_SIZE = 10

/** 可以换行的位置：空白，以及汉字等全角字符之间。数字、单位和英文单词不能拆开。 */
const splitTokens = (text: string) => text.match(/\s+|[^\s\u2e80-\uffff]+|[\u2e80-\uffff]/g) ?? []

const breakLines = (text: string, maxWidth: number, measure: (text: string) => number) => {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const token of splitTokens(paragraph)) {
      if (measure((line + token).trimEnd()) <= maxWidth) {
        line += token
        continue
      }
      if (!token.trim()) continue
      if (measure(token) > maxWidth) return null
      if (line.trim()) lines.push(line.trimEnd())
      line = token
    }
    lines.push(line.trimEnd())
  }
  return lines
}

/**
 * 让文字完整显示：先按原字号放置，放不下时换行，再缩小字号。
 * 仍放不下时，含数字的内容返回 ###，其他文字返回 null，由调用方截断。
 */
export const fitText = ({ text, fontSize, lineHeight, width, height, measure }: FitTextOptions) => {
  const maxWidth = Math.max(0, width)
  const smallest = Math.min(fontSize, MIN_FONT_SIZE)
  for (let size = fontSize; ; size = Math.max(smallest, size - 1)) {
    const lines = breakLines(text, maxWidth, (part) => measure(part, size))
    // 单行高出范围时只是占用内边距，不会缺少内容。
    if (lines && (lines.length === 1 || lines.length * size * lineHeight <= height)) {
      return { text: lines.join('\n'), fontSize: size }
    }
    if (size <= smallest) break
  }
  return /\d/.test(text) ? { text: OVERFLOW_TEXT, fontSize } : null
}
