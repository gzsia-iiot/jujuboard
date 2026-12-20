import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../../utils/boardDocuments.ts'
import { getNodeConfig } from '../../views/editor/properties/config/definitions.js'
import { EditorEngine } from '../EditorEngine.ts'
import { createKonvaNode, updateKonvaNode } from '../Node.ts'
import { RuntimeEngine } from '../RuntimeEngine.ts'
import { installKonvaTestEnvironment } from '../testing/konvaTestEnvironment.ts'
import type { BoardNode } from '../types.ts'
import {
  builtInComponents,
  getComponentDefinition,
  getUnknownComponents,
  isCacheableComponent,
  isDomComponent,
  registerComponent,
} from './registry.ts'
import { createNodeFromElement, getBuiltInElements, toImageElement } from './palette.ts'
import type { ComponentDefinition } from './types.ts'

const node = (component: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id: component,
  name: component,
  component,
  x: 0,
  y: 0,
  width: 100,
  height: 60,
  properties: { visible: true },
  ...patch,
})

test('built-in definitions are unique and every palette item can be rendered', () => {
  const names = builtInComponents.map(({ component }) => component)
  assert.equal(new Set(names).size, names.length)

  const elements = getBuiltInElements()
  assert.equal(new Set(elements.map(({ id }) => id)).size, elements.length)
  assert.equal(elements.length, 25)
  for (const { component, name } of elements) {
    const definition = getComponentDefinition(component)!
    assert.notEqual(Boolean(definition.renderer), Boolean(definition.domWidget), name)
  }
})

test('new nodes keep only their own properties and are not bound to a tag', () => {
  for (const element of getBuiltInElements()) {
    const created = createNodeFromElement(element, 'new')
    assert.equal(created.component, element.component)
    assert.equal(created.name, element.name)
    for (const key of ['category', 'icon', 'previewType', 'props', 'bindableProps', 'dataBinding']) {
      assert.equal(key in created, false, `${element.id}: ${key}`)
    }
  }
  const image = { id: 'i', name: '泵', category: 'device', component: 'arc-image', type: 'png' }
  const created = createNodeFromElement(
    toImageElement({ ...image, url: '/elements/pump.png', width: 40, height: 30 }),
    'new',
  )
  assert.deepEqual(
    [created.url, created.width, created.height, created.category, created.type],
    ['/elements/pump.png', 40, 30, undefined, undefined],
  )
})

test('capabilities stay attached to the expected components', () => {
  const having = (match: (definition: ComponentDefinition) => unknown) =>
    builtInComponents.filter(match).map(({ component }) => component).sort()

  assert.deepEqual(having(({ component }) => isDomComponent(component)), [
    'arc-iframe', 'arc-modal-iframe', 'arc-numeric-input',
  ])
  assert.deepEqual(having(({ component }) => !isCacheableComponent(component)), [
    'arc-custom-image', 'arc-fan', 'arc-iframe', 'arc-image', 'arc-mixer', 'arc-modal-iframe',
    'arc-numeric-input', 'arc-pipeline', 'arc-pump', 'arc-time', 'arc-valve',
    'arc-wire',
  ])
  assert.deepEqual(having(({ useThemeStroke }) => useThemeStroke), [
    'arc-arrow', 'arc-line', 'arc-tags', 'konva-circle', 'konva-rect', 'konva-star',
  ])
  assert.deepEqual(having(({ actionTarget }) => actionTarget === 'modal'), ['arc-modal-iframe'])
})

test('unknown components fall back without borrowing another definition', () => {
  assert.equal(getComponentDefinition('toString'), undefined)
  assert.equal(isDomComponent('unknown'), false)
  assert.deepEqual(
    getNodeConfig({ component: 'unknown' }).map(({ title }: { title: string }) => title),
    ['布局', '基础外观'],
  )
})

test('one registration covers rendering, properties, theme stroke and clicks', async (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  t.after(registerComponent({
    component: 'test-valve',
    renderer: {
      create: (schema) => new Konva.Ellipse({
        id: schema.id,
        component: schema.component,
        radiusX: 10,
        radiusY: 10,
      }),
    },
    useThemeStroke: true,
    bindableProps: [{ key: 'value', label: '开度', valueType: 'number' }],
    properties: [{ title: '阀门', items: [{ label: '口径', key: 'bore', type: 'number' }] }],
  }))

  const config = getNodeConfig({ component: 'test-valve' }) as Array<{ title: string }>
  assert.deepEqual(config.map(({ title }) => title), ['布局', '基础外观', '阀门', '变量绑定'])

  const editor = new EditorEngine(environment.createContainer())
  t.after(() => editor.destroy())
  editor.loadDocument(createBoardDocument({ themeSettings: { defaultStroke: '#123456' } }))
  editor.addNode(node('test-valve'))
  assert.equal(editor.exportDocument().nodes[0].stroke, '#123456')

  const commands: unknown[] = []
  class TestRuntime extends RuntimeEngine {
    getNode(id: string) {
      return this.konvaNodeMap.get(id)
    }
  }
  const runtime = new TestRuntime(environment.createContainer(), {}, {
    commandGateway: {
      execute: async (command) => {
        commands.push(command.payload)
        return { ok: true }
      },
    },
  })
  t.after(() => runtime.destroy())
  runtime.loadDocument(createBoardDocument({
    nodes: [node('test-valve', {
      events: [{ id: 'event', trigger: 'click', enabled: true, steps: [{
        id: 'a',
        type: 'send-command',
        enabled: true,
        tagId: 't',
        value: true,
      }] }],
    })],
  }))
  assert.ok(runtime.getNode('test-valve') instanceof Konva.Ellipse)
  runtime.getNode('test-valve')!.fire('click')
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(commands, [{ tagId: 't', value: true }])
})

test('new nodes take theme colors only where the palette item sets none', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const editor = new EditorEngine(environment.createContainer())
  t.after(() => editor.destroy())
  editor.loadDocument(createBoardDocument({
    themeSettings: { defaultFill: '#eeeeee', defaultStroke: '#123456', defaultStrokeWidth: 3 },
  }))
  for (const element of getBuiltInElements()) {
    editor.addNode(createNodeFromElement(element, element.id))
  }
  const nodes = new Map(editor.exportDocument().nodes.map((item) => [item.id, item]))
  const look = (id: string) => {
    const { fill, stroke, strokeWidth } = nodes.get(id)!
    return [fill, stroke, strokeWidth]
  }
  for (const id of ['shape-rect', 'shape-square', 'shape-circle', 'shape-star']) {
    assert.deepEqual(look(id), ['#eeeeee', '#123456', 3], id)
  }
  assert.deepEqual(look('connector-line'), [undefined, '#123456', 4])
  assert.deepEqual(look('connector-arrow'), ['#123456', '#123456', 4])
  assert.deepEqual(look('controller-tags'), ['#111827', '#123456', 3])
  assert.deepEqual(look('text'), ['#0f172a', 'transparent', 0])

  // 其余组件的外观与素材定义完全一致。
  for (const { id, component, props } of getBuiltInElements()) {
    const { useThemeFill, useThemeStroke } = getComponentDefinition(component)!
    if (useThemeFill || useThemeStroke) continue
    assert.deepEqual(look(id), [props.fill, props.stroke, props.strokeWidth], id)
  }
})

test('unknown components show a labelled placeholder in the editor and runtime', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const typo = node('arc-typo')
  const nodes = [node('konva-rect', { children: [typo] }), node('arc-typo', { id: 'again' })]
  assert.deepEqual(getUnknownComponents(nodes), ['arc-typo'])

  const { label, size } = (() => {
    const placeholder = createKonvaNode(typo) as Konva.Group
    updateKonvaNode(placeholder, { width: 300 }, typo)
    return {
      label: placeholder.findOne<Konva.Text>('.label')!,
      size: placeholder.findOne('.frame')!.size(),
    }
  })()
  assert.match(label.text(), /未知组件：arc-typo/)
  assert.deepEqual(size, { width: 300, height: 60 })
})

test('unregistering restores the previous definition', () => {
  const original = getComponentDefinition('konva-rect')
  const restore = registerComponent({ component: 'konva-rect' })
  assert.notEqual(getComponentDefinition('konva-rect'), original)
  restore()
  assert.equal(getComponentDefinition('konva-rect'), original)

  registerComponent({ component: 'test-temp' })()
  assert.equal(getComponentDefinition('test-temp'), undefined)
})
