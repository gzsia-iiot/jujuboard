import { parseBooleanValue } from '../../utils/booleanValue.ts'
import type { BindingValueReader } from './BindingCompiler.ts'

type Literal = string | number | boolean | null
type ExpressionNode =
  | { type: 'literal'; value: Literal }
  | { type: 'tag'; tagId: string }
  | { type: 'unary'; operator: '!' | '-' | '+'; argument: ExpressionNode }
  | { type: 'binary'; operator: string; left: ExpressionNode; right: ExpressionNode }
  | { type: 'condition'; test: ExpressionNode; yes: ExpressionNode; no: ExpressionNode }
  | { type: 'call'; name: FunctionName; args: ExpressionNode[] }

export interface ExpressionCompilation {
  deps: string[]
  evaluate: (getValue: BindingValueReader) => unknown
  error?: string
}

const MAX_EXPRESSION_LENGTH = 2048

/** 四舍五入，负数按绝对值处理：-2.5 得到 -3。 */
const round = (value: number, decimals = 0) => {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 10) return Number.NaN
  const factor = 10 ** decimals
  // 1.005 * 100 会得到 100.49999999999999，需要补回浮点误差。
  return (Math.sign(value) * Math.round(Math.abs(value) * factor * (1 + Number.EPSILON))) / factor
}

const FUNCTIONS = {
  round: { run: round, minArgs: 1, maxArgs: 2 },
  abs: { run: Math.abs, minArgs: 1, maxArgs: 1 },
  min: { run: Math.min, minArgs: 1, maxArgs: Infinity },
  max: { run: Math.max, minArgs: 1, maxArgs: Infinity },
}
type FunctionName = keyof typeof FUNCTIONS
const FUNCTION_NAMES = Object.keys(FUNCTIONS).join('、')
const isFunctionName = (name: string): name is FunctionName => Object.hasOwn(FUNCTIONS, name)

class ExpressionParser {
  private index = 0

  private readonly input: string
  private readonly dependencies: Set<string>

  constructor(input: string, dependencies: Set<string>) {
    this.input = input
    this.dependencies = dependencies
  }

  parse() {
    if (!this.input.trim()) throw new Error('没有填写公式')
    const result = this.parseCondition()
    this.skipSpace()
    if (this.index < this.input.length) this.failHere()
    return result
  }

  /** 报告当前位置无法识别。 */
  private failHere(): never {
    const char = this.input[this.index]
    if (char === undefined) throw new Error('公式不完整')
    const place = `第 ${this.index + 1} 个字符“${char}”`
    if (/[（），。；：？！＋－＊／％＝＜＞“”‘’｛｝]/.test(char)) {
      throw new Error(`${place}是中文符号，请改用英文符号`)
    }
    if (char === '=') throw new Error(`${place}有错误，判断相等请使用 ==`)
    throw new Error(`${place}附近有错误`)
  }

  private take(char: string) {
    this.skipSpace()
    if (this.input[this.index] !== char) return false
    this.index += 1
    return true
  }

  private parseCondition(): ExpressionNode {
    const test = this.parseOr()
    if (!this.take('?')) return test
    const yes = this.parseCondition()
    if (!this.take(':')) {
      if (this.index < this.input.length) this.failHere()
      throw new Error('条件缺少“:”，完整写法是：条件 ? 值1 : 值2')
    }
    return { type: 'condition', test, yes, no: this.parseCondition() }
  }

  private skipSpace() {
    const match = this.input.slice(this.index).match(/^\s*/)
    this.index += match?.[0].length ?? 0
  }

  private parseOr(): ExpressionNode {
    return this.parseBinary(this.parseAnd.bind(this), ['||'])
  }

  private parseAnd(): ExpressionNode {
    return this.parseBinary(this.parseEquality.bind(this), ['&&'])
  }

  private parseEquality(): ExpressionNode {
    return this.parseBinary(this.parseRelational.bind(this), ['===', '!==', '==', '!='])
  }

  private parseRelational(): ExpressionNode {
    return this.parseBinary(this.parseAdditive.bind(this), ['<=', '>=', '<', '>'])
  }

  private parseAdditive(): ExpressionNode {
    return this.parseBinary(this.parseMultiplicative.bind(this), ['+', '-'])
  }

  private parseMultiplicative(): ExpressionNode {
    return this.parseBinary(this.parseUnary.bind(this), ['*', '/', '%'])
  }

  private parseBinary(next: () => ExpressionNode, operators: string[]): ExpressionNode {
    let left = next()
    while (true) {
      this.skipSpace()
      const operator = operators.find((candidate) => this.input.startsWith(candidate, this.index))
      if (!operator) return left

      this.index += operator.length
      left = { type: 'binary', operator, left, right: next() }
    }
  }

  private parseUnary(): ExpressionNode {
    this.skipSpace()
    const operator = this.input[this.index]
    if (operator === '!' || operator === '-' || operator === '+') {
      this.index += 1
      return { type: 'unary', operator, argument: this.parseUnary() }
    }
    return this.parsePrimary()
  }

  private parsePrimary(): ExpressionNode {
    this.skipSpace()
    const char = this.input[this.index]

    if (char === '(') {
      this.index += 1
      const expression = this.parseCondition()
      this.closeParenthesis()
      return expression
    }

    if (char === '"' || char === "'") return this.parseString()
    if (char !== undefined && /\d|\./.test(char)) return this.parseNumber()
    if (char === '$' && this.input[this.index + 1] === '{') return this.parseTag()
    return this.parseWord()
  }

  private closeParenthesis() {
    if (this.take(')')) return
    if (this.index < this.input.length) this.failHere()
    throw new Error('缺少右括号')
  }

  private parseString(): ExpressionNode {
    const quote = this.input[this.index++]
    let value = ''
    while (this.index < this.input.length) {
      const char = this.input[this.index++]
      if (char === quote) return { type: 'literal', value }
      if (char === '\\') {
        const escaped = this.input[this.index++]
        const escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t' }
        value += escapes[escaped] ?? escaped
      } else {
        value += char
      }
    }
    throw new Error('文字缺少结束的引号')
  }

  private parseNumber(): ExpressionNode {
    const match = this.input.slice(this.index).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/)
    if (!match) return this.failHere()
    this.index += match[0].length
    return { type: 'literal', value: Number(match[0]) }
  }

  private parseTag(): ExpressionNode {
    const end = this.input.indexOf('}', this.index + 2)
    if (end === -1) throw new Error('变量缺少右侧的 }')

    const tagId = this.input.slice(this.index + 2, end).trim()
    if (!tagId) throw new Error('${} 中没有填写变量')
    this.index = end + 1
    this.dependencies.add(tagId)
    return { type: 'tag', tagId }
  }

  private parseWord(): ExpressionNode {
    const word = this.input.slice(this.index).match(/^[\p{L}_][\p{L}\p{N}_.]*/u)?.[0]
    if (!word) return this.failHere()
    if (word === 'true' || word === 'false' || word === 'null') {
      this.index += word.length
      return { type: 'literal', value: word === 'null' ? null : word === 'true' }
    }
    if (!isFunctionName(word)) {
      throw new Error(
        `无法识别“${word}”。变量写成 \${变量名}，文字要加引号，可用的函数有 ${FUNCTION_NAMES}`,
      )
    }
    this.index += word.length
    return this.parseCall(word)
  }

  private parseCall(name: FunctionName): ExpressionNode {
    if (!this.take('(')) throw new Error(`“${name}”后面缺少括号`)
    const args: ExpressionNode[] = []
    if (!this.take(')')) {
      do args.push(this.parseCondition())
      while (this.take(','))
      this.closeParenthesis()
    }
    const { minArgs, maxArgs } = FUNCTIONS[name]
    if (args.length < minArgs) throw new Error(`“${name}”的括号中没有填写数值`)
    if (args.length > maxArgs) throw new Error(`“${name}”最多填写 ${maxArgs} 个值`)
    return { type: 'call', name, args }
  }
}

/** 条件是否成立，“off”和“0”等开关量写法按关处理。 */
const isTrue = (value: unknown) => parseBooleanValue(value) ?? Boolean(value)

const toFunctionNumber = (value: unknown) =>
  typeof value === 'string' && !value.trim() ? Number.NaN : Number(value)

const isMissing = (value: unknown) => value === undefined || value === null
const isNullLiteral = (node: ExpressionNode) => node.type === 'literal' && node.value === null

// 缺失值按“未知”传播（三值逻辑）：只有结果不受未知值影响时才给出确定结果，
// 否则返回 undefined，由绑定规则使用 fallbackValue。
const evaluateNode = (node: ExpressionNode, getValue: BindingValueReader): any => {
  if (node.type === 'literal') return node.value
  if (node.type === 'tag') return getValue(node.tagId)
  if (node.type === 'unary') {
    const value = evaluateNode(node.argument, getValue)
    if (isMissing(value)) return undefined
    if (node.operator === '!') return !value
    if (node.operator === '-') return -value
    return +value
  }

  if (node.type === 'condition') {
    const test = evaluateNode(node.test, getValue)
    if (isMissing(test) || Number.isNaN(test)) return undefined
    return evaluateNode(isTrue(test) ? node.yes : node.no, getValue)
  }
  if (node.type === 'call') {
    const values = node.args.map((arg) => evaluateNode(arg, getValue))
    if (values.some(isMissing)) return undefined
    const run: (...args: number[]) => number = FUNCTIONS[node.name].run
    return run(...values.map(toFunctionNumber))
  }

  if (node.operator === '&&') {
    const left = evaluateNode(node.left, getValue)
    if (!isMissing(left) && !left) return left
    const right = evaluateNode(node.right, getValue)
    if (isMissing(right)) return undefined
    return isMissing(left) && right ? undefined : right
  }
  if (node.operator === '||') {
    const left = evaluateNode(node.left, getValue)
    if (left) return left
    const right = evaluateNode(node.right, getValue)
    if (isMissing(right)) return undefined
    return isMissing(left) && !right ? undefined : right
  }

  const left = evaluateNode(node.left, getValue)
  const right = evaluateNode(node.right, getValue)
  if (isNullLiteral(node.left) || isNullLiteral(node.right)) {
    // 允许用 ${tag} == null 显式判断缺失
    const same = isMissing(left) && isMissing(right)
    if (node.operator === '==' || node.operator === '===') return same
    if (node.operator === '!=' || node.operator === '!==') return !same
  }
  if (isMissing(left) || isMissing(right)) return undefined
  switch (node.operator) {
    case '+': return left + right
    case '-': return left - right
    case '*': return left * right
    case '/': return left / right
    case '%': return left % right
    case '<': return left < right
    case '<=': return left <= right
    case '>': return left > right
    case '>=': return left >= right
    case '==': return left == right
    case '!=': return left != right
    case '===': return left === right
    case '!==': return left !== right
    default: throw new Error(`Unsupported operator: ${node.operator}`)
  }
}

export const compileExpression = (expression: string): ExpressionCompilation => {
  const dependencies = new Set<string>()
  if (expression.length > MAX_EXPRESSION_LENGTH) {
    return { deps: [], evaluate: () => undefined, error: `公式太长，最多 ${MAX_EXPRESSION_LENGTH} 个字符` }
  }

  try {
    const ast = new ExpressionParser(expression, dependencies).parse()
    return {
      deps: [...dependencies],
      evaluate: (getValue) => {
        try {
          return evaluateNode(ast, getValue)
        } catch {
          return undefined
        }
      },
    }
  } catch (error) {
    return {
      deps: [...dependencies],
      evaluate: () => undefined,
      error: error instanceof Error ? error.message : '公式有错误',
    }
  }
}
