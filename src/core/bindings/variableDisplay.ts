import type { BoardNode, DataBindingRule } from '../types.ts'

/** 变量图元的数值：单位和小数位数是图元自己的设置，规则中只有数据来源。 */
export const isVariableValue = (
  node: Pick<BoardNode, 'component'>,
  rule: Pick<DataBindingRule, 'property'>,
) => node.component === 'arc-tags' && rule.property === 'value'

/** 计算绑定时使用的规则。小数要在数字转成文字之前处理，所以随规则一起计算。 */
export const withNodeDisplay = (
  node: BoardNode,
  rule: DataBindingRule,
): DataBindingRule => {
  if (!isVariableValue(node, rule)) return rule
  const { format: _format, decimals: _decimals, ...source } = rule
  return typeof node.decimals === 'number' ? { ...source, decimals: node.decimals } : source
}
