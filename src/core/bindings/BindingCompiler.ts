import { resolveBindingValue } from '../../utils/propertyBindings.js'
import { compileExpression } from './evaluateExpression.ts'
import type { DataBindingRule } from '../types.ts'

export type BindingValueReader = (tagId: string) => unknown

export interface CompiledBinding {
  nodeId: string
  ruleId: string
  targetProp: string
  deps: string[]
  evaluate: (getValue: BindingValueReader, literalValue?: unknown) => unknown
  error?: string
}

export const resolveBindingVariables = (
  value: string,
  contextVars: Record<string, string> = {},
) => {
  return value.replace(
    /\$\{(\$[^}]+)\}/g,
    (_, name: string) => contextVars[name] ?? `\${${name}}`,
  )
}

export const resolveExpressionVariables = (
  expression: string,
  contextVars: Record<string, string> = {},
) => {
  return expression.replace(/\$\{([^}]+)\}(\.[A-Za-z0-9_$.]+)?/g, (_, content: string, suffix = '') => {
    const [root, ...rest] = content.trim().split('.')
    const replacement = contextVars[root]
    if (!replacement) return `\${${content.trim()}}${suffix}`
    return `\${${replacement}${rest.length ? `.${rest.join('.')}` : ''}${suffix}}`
  })
}

const resolveDecimals = (decimals: number | undefined) => {
  return Number.isInteger(decimals) && decimals! >= 0 && decimals! <= 20 ? decimals : undefined
}

export const compileBinding = (
  nodeId: string,
  rule: DataBindingRule,
  contextVars: Record<string, string> = {},
): CompiledBinding => {
  const realTagId = resolveBindingVariables(rule.tagId ?? '', contextVars)
  const mode = rule.mode ?? 'direct'
  if (mode === 'expression') {
    const expression = compileExpression(
      resolveExpressionVariables(rule.expression ?? '', contextVars),
    )
    return {
      nodeId,
      ruleId: rule.id,
      targetProp: rule.property,
      deps: expression.deps,
      error: expression.error,
      evaluate: (getValue) => {
        const output = expression.evaluate(getValue)
        return output === undefined || Number.isNaN(output) ? rule.fallbackValue : output
      },
    }
  }

  const decimals = resolveDecimals(rule.decimals)
  const ranges = (rule.ranges ?? []).filter(
    (range) =>
      (range.min === undefined || Number.isFinite(range.min)) &&
      (range.max === undefined || Number.isFinite(range.max)) &&
      (range.min === undefined || range.max === undefined || range.min < range.max),
  )

  return {
    nodeId,
    ruleId: rule.id,
    targetProp: rule.property,
    deps: realTagId ? [realTagId] : [],
    evaluate: (getValue, literalValue) => {
      const raw = getValue(realTagId)
      if (raw == null && mode !== 'direct') return rule.fallbackValue

      if (mode === 'map') {
        const key = String(raw)
        return rule.valueMap && key in rule.valueMap ? rule.valueMap[key] : rule.fallbackValue
      }

      if (mode === 'range') {
        const numeric = Number(raw)
        if (!Number.isFinite(numeric)) return rule.fallbackValue
        const matched = ranges.find(
          (range) =>
            (range.min === undefined || numeric >= range.min) &&
            (range.max === undefined || numeric < range.max),
        )
        return matched ? matched.value : rule.fallbackValue
      }

      let output = resolveBindingValue(rule, raw, literalValue)
      if (decimals !== undefined && typeof output === 'number') {
        output = output.toFixed(decimals)
      }
      return rule.format ? rule.format.replaceAll('{val}', String(output)) : output
    },
  }
}
