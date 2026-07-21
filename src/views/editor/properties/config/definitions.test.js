import test from 'node:test'
import assert from 'node:assert/strict'
import { getCanvasConfig, getMultiNodeConfig, getNodeConfig } from './definitions.js'

test('getCanvasConfig marks all canvas groups as basic section', () => {
  const groups = getCanvasConfig()

  assert.ok(groups.length > 0)
  assert.ok(groups.every((group) => group.section === 'basic'))
})

test('getCanvasConfig exposes canvas background image settings', () => {
  const groups = getCanvasConfig()
  const allItems = groups.flatMap((group) => group.items)

  assert.ok(allItems.some((item) => item.key === 'themeSettings.canvasBackgroundImage'))
  assert.ok(allItems.some((item) => item.key === 'themeSettings.canvasBackgroundImageFit'))
})

test('getNodeConfig returns basic groups only for non-bindable nodes', () => {
  const groups = getNodeConfig({ component: 'konva-text' })

  assert.ok(groups.length > 0)
  assert.ok(groups.every((group) => group.section === 'basic'))
  assert.ok(groups.some((group) => group.items.some((item) => item.key === 'locked')))
})

test('getNodeConfig keeps basic and data sections separate for bindable nodes', () => {
  const groups = getNodeConfig({ component: 'arc-tags' })

  assert.ok(groups.some((group) => group.section === 'basic'))
  assert.ok(groups.some((group) => group.section === 'data'))
})

test('getNodeConfig exposes editor groups for new HMI controls', () => {
  const statusLightGroups = getNodeConfig({ component: 'arc-status-light' })
  const buttonGroups = getNodeConfig({ component: 'arc-button' })
  const numericInputGroups = getNodeConfig({ component: 'arc-numeric-input' })

  assert.ok(statusLightGroups.some((group) => group.title === '状态灯'))
  assert.ok(buttonGroups.some((group) => group.title === '按钮'))
  assert.ok(numericInputGroups.some((group) => group.title === '写入命令'))
  assert.ok(numericInputGroups.some((group) => group.section === 'data'))
})

test('getNodeConfig exposes pipeline style and flow animation groups', () => {
  const pipelineGroups = getNodeConfig({ component: 'arc-pipeline' })

  assert.ok(pipelineGroups.some((group) => group.title === '管线样式'))
  assert.ok(pipelineGroups.some((group) => group.title === '流动动画'))
  assert.ok(pipelineGroups.some((group) => group.section === 'data'))
  assert.ok(
    pipelineGroups
      .flatMap((group) => group.items)
      .some((item) => item.key === 'flowEnabled'),
  )
})

test('getNodeConfig exposes custom image upload group', () => {
  const imageGroups = getNodeConfig({ component: 'arc-custom-image' })

  assert.ok(imageGroups.some((group) => group.title === '图片'))
  assert.ok(
    imageGroups
      .flatMap((group) => group.items)
      .some((item) => item.key === 'imageUrl'),
  )
})

test('getMultiNodeConfig keeps only shared basic fields for mixed selections', () => {
  const groups = getMultiNodeConfig([{ component: 'konva-rect' }, { component: 'konva-text' }])

  assert.deepEqual(
    groups.map((group) => ({
      title: group.title,
      keys: group.items.map((item) => item.key),
    })),
    [
      {
        title: '布局',
        keys: ['x', 'y', 'rotation'],
      },
      {
        title: '基础外观',
        keys: ['opacity', 'properties.visible', 'locked'],
      },
      {
        title: '填充与描边',
        keys: ['fill'],
      },
    ],
  )
})

test('getMultiNodeConfig keeps shared style fields when all selected nodes support them', () => {
  const groups = getMultiNodeConfig([{ component: 'konva-rect' }, { component: 'konva-circle' }])

  const styleGroup = groups.find((group) => group.title === '填充与描边')

  assert.ok(styleGroup)
  assert.deepEqual(
    styleGroup.items.map((item) => item.key),
    ['fill', 'stroke', 'strokeWidth'],
  )
})

test('getMultiNodeConfig keeps locked as a shared status field', () => {
  const groups = getMultiNodeConfig([{ component: 'konva-rect' }, { component: 'konva-text' }])

  const basicGroup = groups.find((group) => group.title === '基础外观')

  assert.ok(basicGroup)
  assert.ok(basicGroup.items.some((item) => item.key === 'locked'))
})
