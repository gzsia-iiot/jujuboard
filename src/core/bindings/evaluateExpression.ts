import type { BindingValueReader } from './BindingCompiler.ts'

type Literal = string | number | boolean | null
type ExpressionNode =
  | { type: 'literal'; value: Literal }
  | { type: 'tag'; tagId: string }
  | { type: 'unary'; operator: '!' | '-' | '+'; argument: ExpressionNode }
  | { type: 'binary'; operator: string; left: ExpressionNode; right: ExpressionNode }

export interface ExpressionCompilation {
  deps: string[]
  evaluate: (getValue: BindingValueReader) => unknown
  error?: string
}

const MAX_EXPRESSION_LENGTH = 2048

class ExpressionParser {
  private index = 0

  private readonly input: string
  private readonly dependencies: Set<string>

  constructor(input: string, dependencies: Set<string>) {
    this.input = input
    this.dependencies = dependencies
  }

  parse() {
    const result = this.parseOr()
    this.skipSpace()
    if (this.index < this.input.length) {
      throw new Error(`Unexpected token at ${this.index}`)
    }
    return result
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
      const expression = this.parseOr()
      this.skipSpace()
      if (this.input[this.index] !== ')') throw new Error('Expected closing parenthesis')
      this.index += 1
      return expression
    }

    if (char === '"' || char === "'") return this.parseString()
    if (/\d|\./.test(char)) return this.parseNumber()
    if (char === '$' && this.input[this.index + 1] === '{') return this.parseTag()
    return this.parseKeyword()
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
    throw new Error('Unterminated string literal')
  }

  private parseNumber(): ExpressionNode {
    const match = this.input.slice(this.index).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/)
    if (!match) throw new Error(`Invalid number at ${this.index}`)
    this.index += match[0].length
    return { type: 'literal', value: Number(match[0]) }
  }

  private parseTag(): ExpressionNode {
    const end = this.input.indexOf('}', this.index + 2)
    if (end === -1) throw new Error('Unterminated tag reference')

    const tagId = this.input.slice(this.index + 2, end).trim()
    if (!tagId) throw new Error('Empty tag reference')
    this.index = end + 1
    this.dependencies.add(tagId)
    return { type: 'tag', tagId }
  }

  private parseKeyword(): ExpressionNode {
    const match = this.input.slice(this.index).match(/^(true|false|null)\b/)
    if (!match) throw new Error(`Unexpected token at ${this.index}`)
    this.index += match[0].length
    return { type: 'literal', value: match[0] === 'null' ? null : match[0] === 'true' }
  }
}

const evaluateNode = (node: ExpressionNode, getValue: BindingValueReader): any => {
  if (node.type === 'literal') return node.value
  if (node.type === 'tag') return getValue(node.tagId)
  if (node.type === 'unary') {
    const value = evaluateNode(node.argument, getValue)
    if (node.operator === '!') return !value
    if (node.operator === '-') return -value
    return +value
  }

  if (node.operator === '&&') {
    const left = evaluateNode(node.left, getValue)
    return left && evaluateNode(node.right, getValue)
  }
  if (node.operator === '||') {
    const left = evaluateNode(node.left, getValue)
    return left || evaluateNode(node.right, getValue)
  }

  const left = evaluateNode(node.left, getValue)
  const right = evaluateNode(node.right, getValue)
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
    return { deps: [], evaluate: () => undefined, error: 'Expression is too long' }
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
      error: error instanceof Error ? error.message : 'Invalid expression',
    }
  }
}
