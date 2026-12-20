import test from 'node:test'
import assert from 'node:assert/strict'

import { parseDeviceTemplate } from '../core/templates/deviceTemplate.ts'
import { createBoardDocument, parseBoardDocument, ScreenError } from '../utils/boardDocuments.ts'
import type { ScreenErrorReason } from '../utils/boardDocuments.ts'
import { createLocalScreenRepository, ScreenInUseError } from './screenRepository.ts'
import {
  LOCAL_TEMPLATES_KEY,
  createLocalTemplateRepository,
  expandScreen,
} from './templateRepository.ts'

const template = (id: string, name = id) =>
  parseDeviceTemplate({
    id,
    name,
    width: 10,
    height: 10,
    params: [{ name: '$dev', label: '设备名', type: 'device' }],
    nodes: [{ id: 'shape', component: 'konva-rect' }],
  })

const device = (id: string, templateId: string, contextVars = {}) => ({
  ...{ id, name: id, component: 'device-template', templateId, contextVars },
})

const setup = (t: test.TestContext, text?: string) => {
  const items = new Map<string, string>(text === undefined ? [] : [[LOCAL_TEMPLATES_KEY, text]])
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => items.set(key, value),
      },
    },
  })
  t.after(() => Reflect.deleteProperty(globalThis, 'window'))
  return { items, templates: createLocalTemplateRepository(), screens: createLocalScreenRepository() }
}

const failsWith = (reason: ScreenErrorReason, message: RegExp) => (error: unknown) => {
  assert.ok(error instanceof ScreenError)
  assert.equal(error.reason, reason)
  assert.match(error.message, message)
  return true
}

test('templates are created, listed, read and saved', async (t) => {
  const { templates } = setup(t)
  assert.deepEqual(await templates.list(), [])
  await templates.create(template('a', '水泵'))
  assert.deepEqual((await templates.read('a')).template, template('a', '水泵'))
  const { updatedAt } = await templates.save(template('a', '风机'), 1)
  assert.deepEqual(await templates.list(), [
    { id: 'a', name: '风机', error: '', revision: 2, updatedAt },
  ])
  await assert.rejects(templates.create(template('a')), failsWith('exists', /其他设备模板/))
  await assert.rejects(templates.save(template('a'), 1), failsWith('conflict', /已被修改/))
  await assert.rejects(templates.save(template('b'), 1), failsWith('missing', /已被删除/))
  await assert.rejects(templates.read('b'), failsWith('missing', /未找到设备模板 b/))
})

test('a broken template does not affect the others', async (t) => {
  const { templates } = setup(t, JSON.stringify({ a: template('a'), b: { name: '坏的' } }))
  const [first, second] = await templates.list()
  assert.equal(first!.error, '')
  assert.equal(second!.name, '坏的')
  assert.match(second!.error, /不是有效的设备模板/)
  await assert.rejects(templates.read('b'), failsWith('unreadable', /不是有效的设备模板/))
})

test('a template in use cannot be deleted', async (t) => {
  const { templates, screens } = setup(t)
  await templates.create(template('a'))
  await screens.create(
    parseBoardDocument({ meta: { screenId: 'main', title: '总览' }, nodes: [device('1', 'a')] }),
  )
  await assert.rejects(templates.remove('a', 1), (error) => {
    assert.ok(error instanceof ScreenInUseError)
    assert.deepEqual(error.usedBy, [{ screenId: 'main', title: '总览' }])
    return true
  })
  await screens.save(createBoardDocument({ meta: { screenId: 'main' } }), 1)
  await templates.remove('a', 1)
  assert.deepEqual(await templates.list(), [])
  // 旧页面不能覆盖重新建立的模板。
  assert.equal((await templates.create(template('a'))).revision, 2)
})

test('a screen is expanded with the saved templates and problems are explained', async (t) => {
  const { templates } = setup(t)
  await templates.create(template('a'))
  const { document, problems } = await expandScreen(
    parseBoardDocument({
      nodes: [
        device('1', 'a', { $dev: 'pump_01' }),
        device('2', 'a'),
        device('3', 'gone'),
        device('4', 'gone'),
      ],
    }),
  )
  assert.deepEqual(document.nodes.map(({ id }) => id), ['1/shape', '2/shape', '3', '4'])
  assert.deepEqual(problems, [
    '设备模板 gone 无法使用：未找到设备模板 gone',
    '2：没有填写设备名',
  ])
})
