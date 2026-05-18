/**
 * 编辑器历史记录功能测试示例
 */

// 导入必要的模块
import { useEditorNodesStore } from '@/store/modules/useEditorNodes.js'

// 创建测试函数
export function testHistoryFeatures() {
  const nodeManager = useEditorNodesStore()
  const logHistoryInfo = (label) => {
    const info = nodeManager.getHistoryInfo()
    console.log(label, info)
    return info
  }

  console.log('=== 编辑器历史记录功能测试 ===')

  // 测试1: 添加节点
  console.log('\n1. 测试添加节点')
  const testElement = {
    component: 'konva-rect',
    name: 'Test Rectangle',
    width: 100,
    height: 100,
    fill: '#ff0000',
  }

  nodeManager.addNodeWithHistory(testElement, { x: 100, y: 100 })
  console.log('✅ 添加节点完成')
  logHistoryInfo('历史信息:')

  // 测试2: 更新节点
  console.log('\n2. 测试更新节点')
  const nodes = nodeManager.nodeList
  if (nodes.length > 0) {
    const nodeId = nodes[nodes.length - 1].id
    nodeManager.updateNodeWithHistory(nodeId, { x: 150, y: 150 })
    console.log('✅ 更新节点位置完成')

    nodeManager.updateNodeWithHistory(nodeId, { x: 180, y: 180 })
    console.log('✅ 连续更新同一节点，检查是否命令合并')
    logHistoryInfo('历史信息:')
  }

  // 测试3: 撤销操作
  console.log('\n3. 测试撤销操作')
  const undoResult = nodeManager.undo()
  console.log('撤销结果:', undoResult)
  logHistoryInfo('历史信息:')

  // 测试4: 重做操作
  console.log('\n4. 测试重做操作')
  const redoResult = nodeManager.redo()
  console.log('重做结果:', redoResult)
  logHistoryInfo('历史信息:')

  // 测试5: 获取历史记录列表
  console.log('\n5. 历史记录列表')
  const history = nodeManager.getHistory()
  history.forEach((item, index) => {
    console.log(
      `${index + 1}. ${item.description} ${item.isCurrent ? '✓' : ''} ${item.isActive ? '👉' : ''}`,
    )
  })

  // 测试6: 保存点设置
  console.log('\n6. 测试保存点')
  console.log('有未保存更改:', nodeManager.hasUnsavedChanges)
  nodeManager.setSavePoint()
  console.log('设置保存点后，有未保存更改:', nodeManager.hasUnsavedChanges)
  console.log('再次执行修改后，应恢复为未保存状态')

  const latestNode = nodeManager.nodeList[nodeManager.nodeList.length - 1]
  if (latestNode) {
    nodeManager.updateNodeWithHistory(latestNode.id, { x: latestNode.x + 10 })
    console.log('保存点后的修改结果，有未保存更改:', nodeManager.hasUnsavedChanges)
  }

  console.log('\n=== 测试完成 ===')
}

// 性能测试
export function performanceTest() {
  const nodeManager = useEditorNodesStore()

  console.log('\n=== 性能测试 ===')

  const testElement = {
    component: 'konva-circle',
    name: 'Perf Test Circle',
    radius: 50,
    fill: '#00ff00',
  }

  // 测试大量操作的性能
  console.time('添加100个节点')
  for (let i = 0; i < 100; i++) {
    nodeManager.addNodeWithHistory(testElement, { x: i * 10, y: i * 10 })
  }
  console.timeEnd('添加100个节点')

  console.log('历史记录大小:', nodeManager.getHistoryInfo().historySize)

  // 测试撤销性能
  console.time('撤销50次')
  for (let i = 0; i < 50; i++) {
    nodeManager.undo()
  }
  console.timeEnd('撤销50次')

  // 测试重做性能
  console.time('重做50次')
  for (let i = 0; i < 50; i++) {
    nodeManager.redo()
  }
  console.timeEnd('重做50次')

  console.log('=== 性能测试完成 ===')
}

// 在浏览器控制台中运行测试
if (typeof window !== 'undefined') {
  window.testEditorHistory = testHistoryFeatures
  window.testEditorPerformance = performanceTest
  console.log('测试函数已添加到 window 对象:')
  console.log('- window.testEditorHistory() - 基本功能测试')
  console.log('- window.testEditorPerformance() - 性能测试')
}
