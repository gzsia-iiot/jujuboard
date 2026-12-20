import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

import { EditorEngine } from '../../core/EditorEngine.ts'
import { engineManager } from '../../core/engineManager.ts'
import { installKonvaTestEnvironment } from '../../core/testing/konvaTestEnvironment.ts'
import type { BoardNode } from '../../core/types.ts'
import { createBoardDocument, ScreenError } from '../../utils/boardDocuments.ts'
import {
  createLocalScreenRepository,
  LOCAL_SCREENS_KEY,
  setScreenRepository,
} from '../../runtime/screenRepository.ts'
import { getDraftKey, readDraft } from '../../utils/screenDrafts.ts'
import { useEditorStore } from './useEditorStore.ts'

const node = (id: string): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x: 0,
  y: 0,
  properties: { visible: true },
})

const screen = (screenId: string, ...ids: string[]) =>
  createBoardDocument({ meta: { screenId, title: screenId }, nodes: ids.map(node) })

const local = createLocalScreenRepository()
const save = (document: ReturnType<typeof screen>) => local.create(document)
const ids = (document?: ReturnType<typeof screen>) => document?.nodes.map((item) => item.id)
const savedIds = async (screenId: string) => ids((await local.read(screenId)).document)
const draftIds = (screenId: string) => ids(readDraft(screenId)?.document)
/** 等待草稿写入。 */
const settle = () => new Promise((resolve) => setTimeout(resolve))

const setup = (t: test.TestContext) => {
  const items = new Map<string, string>()
  const storage = {
    quotaExceeded: false,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storage.quotaExceeded) throw new Error('QuotaExceededError')
      items.set(key, value)
    },
    removeItem: (key: string) => items.delete(key),
  }
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: storage },
  })
  const environment = installKonvaTestEnvironment()

  const pinia = createPinia()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: {} }],
  })
  createApp({}).use(router).use(pinia)
  const store = useEditorStore(pinia)
  const engine = new EditorEngine(
    environment.createContainer(),
    { onNodesChange: store.applyNodes },
    { bindKeyboard: false },
  )
  engineManager.setEditor(engine)
  const repository = createLocalScreenRepository()
  setScreenRepository(repository)
  t.after(async () => {
    await settle()
    store.$dispose()
    engineManager.setEditor(null)
    engine.destroy()
    environment.restore()
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  return { store, engine, storage, repository }
}

test('switching screens keeps unsaved edits as a draft and never mixes documents', async (t) => {
  const { store, engine } = setup(t)
  await save(screen('a', 'a1'))
  await save(screen('b', 'b1'))

  await store.openScreen('a')
  engine.addNode(node('a2'))
  assert.equal(await store.openScreen('b'), true)
  await settle()

  assert.equal(store.documentMeta.screenId, 'b')
  assert.equal(store.saveStatus, 'saved')
  assert.deepEqual(await savedIds('a'), ['a1'])
  assert.deepEqual(draftIds('a'), ['a1', 'a2'])
  assert.equal(readDraft('b'), null)
  await store.openScreen('a')
  assert.deepEqual(ids(store.exportDocument()), ['a1', 'a2'])
  assert.equal(store.saveStatus, 'unsaved')
  assert.notEqual(store.restoredDraftTime, '')
})

test('a screen is not left while its edits cannot be kept as a draft', async (t) => {
  const { store, engine, storage } = setup(t)
  await save(screen('a'))
  await save(screen('b'))
  await store.openScreen('a')
  engine.addNode(node('a1'))
  storage.quotaExceeded = true

  assert.equal(await store.openScreen('b'), false)
  assert.equal(await store.createScreen('新画面'), false)
  await assert.rejects(store.importDocument(screen('c')), /没有存为草稿/)
  assert.equal(store.documentMeta.screenId, 'a')
  assert.deepEqual(ids(store.exportDocument()), ['a1'])
  assert.match(store.draftError, /没有存为草稿/)
  assert.equal(store.canEdit, true)
})

test('a new screen starts from defaults and is listed', async (t) => {
  const { store } = setup(t)
  const source = screen('a', 'a1')
  source.settings.canvasState.width = 640
  await save(source)
  await store.openScreen('a')

  assert.equal(await store.createScreen('泵房'), true)
  assert.equal(store.canvasState.width, 1920)
  assert.deepEqual(store.exportDocument().nodes, [])
  assert.deepEqual((await local.list()).map((item) => item.title), ['a', '泵房'])
  assert.deepEqual(await savedIds('a'), ['a1'])
})

test('imports keep the current screen and report what would be replaced', async (t) => {
  const { store, engine } = setup(t)
  await save(screen('a'))
  await save(screen('b', 'b1'))
  await store.openScreen('a')
  engine.addNode(node('a1'))

  // 以编辑中的内容为准，本地保存的还是空白画面。
  const current = await store.getImportConflict(screen('a'))
  assert.deepEqual([current?.nodeCount, current?.isCurrent], [1, true])
  assert.equal(await store.getImportConflict(screen('new')), null)
  const other = await store.getImportConflict(screen('b'))
  assert.deepEqual([other?.nodeCount, other?.isCurrent], [1, false])

  await store.importDocument(screen('new', 'n1'))
  assert.equal(store.documentMeta.screenId, 'new')
  assert.equal(store.saveStatus, 'saved')
  assert.deepEqual(await savedIds('a'), [])
  assert.deepEqual(draftIds('a'), ['a1'])
  assert.deepEqual(await savedIds('new'), ['n1'])
})

test('blank screens are replaced without asking, customized or unreadable ones are not', async (t) => {
  const { store, storage } = setup(t)
  await save(screen('blank'))
  const colored = screen('colored')
  colored.settings.themeSettings.canvasBackground = '#000000'
  await save(colored)
  await store.openScreen('blank')
  assert.equal(await store.getImportConflict(screen('new')), null)
  assert.equal(await store.getImportConflict(screen('blank')), null)
  assert.equal((await store.getImportConflict(screen('colored')))?.nodeCount, 0)

  // 面板刚改完、还没有同步到画布的设置也算。
  store.canvasState.width = 640
  assert.equal((await store.getImportConflict(screen('blank')))?.isCurrent, true)

  const key = LOCAL_SCREENS_KEY
  const registry = JSON.parse(storage.getItem(key)!)
  registry.broken = { version: 99, nodes: [] }
  storage.setItem(key, JSON.stringify(registry))
  assert.match((await store.getImportConflict(screen('broken')))!.error, /版本/)
})

test('importing as a new screen keeps both screens', async (t) => {
  const { store, engine } = setup(t)
  await save(screen('a', 'a1'))
  await save(screen('b', 'b1'))
  await store.openScreen('a')
  engine.addNode(node('a2'))

  await store.importDocument(screen('a', 'x'), { asNew: true })
  const { screenId, title } = store.documentMeta
  assert.match(screenId, /^screen-/)
  assert.equal(title, 'a（导入）')
  assert.deepEqual(draftIds('a'), ['a1', 'a2'])
  assert.deepEqual(await savedIds(screenId), ['x'])

  const renamed = screen('b', 'y')
  renamed.meta.title = '二号泵房'
  await store.importDocument(renamed, { asNew: true })
  assert.equal(store.documentMeta.title, '二号泵房')
  assert.deepEqual(await savedIds('b'), ['b1'])
})

test('an import that cannot be stored leaves the current screen open', async (t) => {
  const { store, storage } = setup(t)
  await save(screen('a', 'a1'))
  await store.openScreen('a')
  storage.quotaExceeded = true
  await assert.rejects(store.importDocument(screen('new', 'x')), /空间不足/)
  assert.equal(store.documentMeta.screenId, 'a')
  assert.equal(store.canEdit, true)
})

test('an import replaces an existing screen only after it is saved', async (t) => {
  const { store, engine } = setup(t)
  await save(screen('a', 'a1'))
  await save(screen('b', 'b1'))
  await store.openScreen('a')
  await store.importDocument(screen('a', 'x'))
  assert.equal(store.documentMeta.screenId, 'a')
  assert.equal(store.saveStatus, 'unsaved')
  assert.deepEqual(await savedIds('a'), ['a1'])
  assert.equal(await store.saveDocument(), true)
  assert.deepEqual(await savedIds('a'), ['x'])

  await store.importDocument(screen('b', 'y'))
  assert.equal(store.saveStatus, 'unsaved')
  assert.deepEqual(await savedIds('b'), ['b1'])
  await store.discardChanges()
  assert.deepEqual(ids(store.exportDocument()), ['b1'])

  // 导入的内容与已保存的相同时，之前的草稿不能留下。
  engine.addNode(node('b2'))
  await settle()
  await store.importDocument(screen('b', 'b1'))
  assert.equal(store.saveStatus, 'saved')
  assert.equal(readDraft('b'), null)
})

test('title and canvas settings are kept in the draft and then saved', async (t) => {
  const { store } = setup(t)
  await save(screen('a'))
  await store.openScreen('a')
  await settle()

  store.documentMeta.title = '新标题'
  store.canvasState.width = 1280
  await settle()
  assert.equal(readDraft('a')?.document.meta.title, '新标题')
  assert.equal(await store.saveDocument(), true)
  const { document, revision } = await local.read('a')
  assert.equal(document.meta.title, '新标题')
  assert.equal(document.settings.canvasState.width, 1280)
  assert.equal(revision, 2)
  assert.equal(readDraft('a'), null)
})

test('the notice about removed modals disappears when the removal is undone', async (t) => {
  const { store } = setup(t)
  store.applyRemovedActionTargets(['按钮', '图形'])
  assert.match(store.documentNotice, /按钮、图形/)
  store.applyRemovedActionTargets([])
  assert.equal(store.documentNotice, '')

  store.documentNotice = '其他提示'
  store.applyRemovedActionTargets([])
  assert.equal(store.documentNotice, '其他提示')
})

test('moving a selection from the panel is undone in one step', async (t) => {
  const { store, engine } = setup(t)
  const document = screen('a', 'n1', 'n2')
  document.nodes[1]!.x = 50
  store.loadDocument(document)
  const positions = () => engine.exportDocument().nodes.map(({ x }) => x)

  // 与属性面板相同：先预览，再按预览后的位置提交。
  for (const [index, x] of [30, 80].entries()) store.updateNode(`n${index + 1}`, { x })
  store.updateNodesWithHistory([
    { id: 'n1', newProps: { x: 30 } },
    { id: 'n2', newProps: { x: 80 } },
  ])
  engine.undo()
  assert.deepEqual(positions(), [0, 50])
  engine.redo()
  assert.deepEqual(positions(), [30, 80])
})

test('zooming from the menu keeps the center of the view in place', async (t) => {
  const { store, engine } = setup(t)
  store.loadDocument(screen('a', 'n1'))
  engine.setViewport(-300, -100, 1)
  // 与引擎相同，以画布容器的中心为准。
  const stage = (engine as unknown as { stage: { width(): number; height(): number } }).stage
  const getCenter = () => {
    const { x, y } = engine.stageToCanvas({ x: stage.width() / 2, y: stage.height() / 2 })
    return [Math.round(x), Math.round(y)]
  }
  const before = getCenter()
  const { setScale, zoomIn, zoomOut } = store.canvasControls

  setScale(2)
  assert.equal(engine.getViewport().scale, 2)
  assert.deepEqual(getCenter(), before)
  zoomIn()
  assert.equal(engine.getViewport().scale.toFixed(1), '2.1')
  zoomOut()
  zoomOut()
  assert.equal(engine.getViewport().scale.toFixed(1), '1.9')
  assert.deepEqual(getCenter(), before)

  // 超出范围时停在最大比例，画面也不移动。
  setScale(100)
  assert.equal(engine.getViewport().scale, 4)
  assert.deepEqual(getCenter(), before)
})

test('opening or importing a screen with unknown components says so and keeps them', async (t) => {
  const { store } = setup(t)
  const document = screen('typo', 'n1')
  document.nodes[0]!.component = 'arc-typo'
  await store.importDocument(document)
  assert.match(store.documentNotice, /不认识的组件（arc-typo）/)

  await save(screen('a'))
  await store.openScreen('a')
  assert.equal(store.documentNotice.includes('arc-typo'), false)
  await store.openScreen('typo')
  assert.match(store.documentNotice, /arc-typo/)
  assert.equal(store.exportDocument().nodes[0]!.component, 'arc-typo')
})

test('without an id the first screen that can be opened is shown', async (t) => {
  const { store, storage } = setup(t)
  storage.setItem(
    LOCAL_SCREENS_KEY,
    JSON.stringify({ broken: { version: 99, nodes: [] }, b: screen('b', 'b1') }),
  )
  assert.equal(await store.openScreen(), true)
  assert.equal(store.documentMeta.screenId, 'b')
  assert.equal(store.canEdit, true)
})

test('nothing is created or saved until the user adds a screen', async (t) => {
  const { store, engine } = setup(t)
  assert.equal(await store.openScreen(), false)
  assert.equal(store.openProblem?.reason, 'empty')
  assert.equal(store.canEdit, false)
  engine.addNode(node('lost'))
  await settle()
  assert.deepEqual(await local.list(), [])

  assert.equal(await store.createScreen('总览'), true)
  assert.equal(store.canEdit, true)
  assert.equal(store.openProblem, null)
  assert.deepEqual(store.exportDocument().nodes, [])
  assert.equal((await local.list()).length, 1)
})

test('a missing screen opens the list and an unreadable one is left untouched', async (t) => {
  const { store, storage } = setup(t)
  const text = JSON.stringify({ future: { version: 99, nodes: [] } })
  storage.setItem(LOCAL_SCREENS_KEY, text)

  assert.equal(await store.openScreen('typo'), false)
  assert.equal(store.openProblem?.reason, 'missing')
  assert.equal(store.isScreenListVisible, true)

  store.isScreenListVisible = false
  assert.equal(await store.openScreen('future'), false)
  assert.match(store.openProblem!.message, /画面 future 无法打开：.*版本/)
  assert.equal(store.isScreenListVisible, false)
  await store.saveDocument()
  await settle()
  assert.equal(storage.getItem(LOCAL_SCREENS_KEY), text)
})

test('a failed read keeps the current screen and can be retried', async (t) => {
  const { store, engine, repository } = setup(t)
  await save(screen('a', 'a1'))
  await save(screen('b', 'b1'))
  await store.openScreen('a')
  const { read } = repository
  repository.read = async () => {
    throw new ScreenError('unavailable', '无法访问服务器')
  }

  assert.equal(await store.openScreen('b'), false)
  assert.equal(store.documentMeta.screenId, 'a')
  assert.equal(store.canEdit, true)
  assert.equal(store.openProblem?.message, '画面 b 无法打开：无法访问服务器')
  engine.addNode(node('a2'))
  await settle()
  assert.deepEqual(draftIds('a'), ['a1', 'a2'])

  repository.read = read
  assert.equal(await store.retryOpen(), true)
  assert.equal(store.documentMeta.screenId, 'b')
  assert.equal(store.openProblem, null)
})

test('only the last chosen screen is shown', async (t) => {
  const { store, repository } = setup(t)
  for (const id of ['a', 'b', 'c']) await save(screen(id, `${id}1`))
  await store.openScreen('a')
  const { read } = repository
  const finish: Record<string, () => void> = {}
  repository.read = async (screenId) => {
    await new Promise<void>((resolve) => (finish[screenId] = resolve))
    return read(screenId)
  }

  const openB = store.openScreen('b')
  await settle()
  assert.equal(store.canEdit, false)
  const openC = store.openScreen('c')
  await settle()
  finish.c!()
  assert.equal(await openC, true)
  finish.b!()
  assert.equal(await openB, false)
  assert.equal(store.documentMeta.screenId, 'c')

  // 回到当前画面时，取消正在进行的切换。
  const openA = store.openScreen('a')
  await settle()
  assert.equal(await store.openScreen('c'), true)
  finish.a!()
  assert.equal(await openA, false)
  assert.equal(store.documentMeta.screenId, 'c')
  assert.equal(store.canEdit, true)
})

test('corrupted data is backed up before starting over', async (t) => {
  const { store, storage } = setup(t)
  storage.setItem(LOCAL_SCREENS_KEY, '{broken')
  await store.openScreen()
  assert.equal(store.openProblem?.reason, 'corrupted')
  const backup = await store.resetCorruptedScreens()
  assert.equal(storage.getItem(backup!), '{broken')
  assert.equal(store.openProblem?.reason, 'empty')
})

test('opening and undoing back to the saved content is not an unsaved change', async (t) => {
  const { store, engine, storage } = setup(t)
  await save(screen('a', 'a1'))
  const text = storage.getItem(LOCAL_SCREENS_KEY)
  await store.openScreen('a')
  await settle()
  assert.equal(store.saveStatus, 'saved')

  engine.addNode(node('a2'))
  await settle()
  assert.equal(store.saveStatus, 'unsaved')
  engine.undo()
  await settle()
  assert.equal(store.saveStatus, 'saved')
  assert.equal(readDraft('a'), null)
  // 没有修改时不重复保存。
  assert.equal(await store.saveDocument(), true)
  assert.equal(storage.getItem(LOCAL_SCREENS_KEY), text)
})

test('edits made while saving stay unsaved and are saved once more', async (t) => {
  const { store, engine, repository } = setup(t)
  await save(screen('a'))
  await store.openScreen('a')
  const original = repository.save
  const finish: Array<() => void> = []
  repository.save = async (...args) => {
    await new Promise<void>((resolve) => finish.push(resolve))
    return original(...args)
  }

  engine.addNode(node('a1'))
  const first = store.saveDocument()
  assert.equal(store.saveStatus, 'saving')
  engine.addNode(node('a2'))
  const others = [store.saveDocument(), store.saveDocument()]
  await settle()
  assert.equal(finish.length, 1)
  finish[0]!()
  assert.equal(await first, true)
  assert.deepEqual(await savedIds('a'), ['a1'])
  assert.equal(store.isDirty, true)
  assert.deepEqual(draftIds('a'), ['a1', 'a2'])
  await settle()
  finish[1]!()
  assert.deepEqual(await Promise.all(others), [true, true])
  assert.equal(finish.length, 2)
  assert.deepEqual(await savedIds('a'), ['a1', 'a2'])
  assert.equal(store.saveStatus, 'saved')
})

test('a failed save keeps the draft and can be repeated', async (t) => {
  const { store, engine, repository } = setup(t)
  await save(screen('a'))
  await store.openScreen('a')
  const original = repository.save
  repository.save = async () => {
    throw new ScreenError('unavailable', '无法访问服务器')
  }
  engine.addNode(node('a1'))
  assert.equal(await store.saveDocument(), false)
  assert.equal(store.saveStatus, 'failed')
  assert.match(store.saveError, /无法访问服务器/)
  assert.deepEqual(draftIds('a'), ['a1'])
  repository.save = original
  assert.equal(await store.saveDocument(), true)
  assert.equal(store.saveError, '')
})

test('a save that succeeded without a response is not a conflict', async (t) => {
  const { store, engine, repository } = setup(t)
  await save(screen('a'))
  await store.openScreen('a')
  const original = repository.save
  const loseResponse = async () => {
    repository.save = async (...args) => {
      await original(...args)
      throw new ScreenError('unavailable', '请求超时')
    }
    assert.equal(await store.saveDocument(), false)
    repository.save = original
  }
  engine.addNode(node('a1'))
  await loseResponse()
  assert.equal(await store.saveDocument(), true)

  // 失败后又修改过，同样不是他人的修改。
  engine.addNode(node('a2'))
  await loseResponse()
  engine.addNode(node('a3'))
  assert.equal(await store.saveDocument(), true)
  assert.equal(store.saveConflict, null)
  assert.deepEqual(await savedIds('a'), ['a1', 'a2', 'a3'])
})

/** 打开画面并修改，期间他人也保存过。 */
const setupConflict = async (t: test.TestContext) => {
  const context = setup(t)
  await save(screen('a'))
  await context.store.openScreen('a')
  context.engine.addNode(node('mine'))
  await settle()
  await local.save(screen('a', 'theirs'), 1)
  return context
}

test('a conflict overwrites nothing until the user decides', async (t) => {
  const { store } = await setupConflict(t)
  assert.equal(await store.saveDocument(), false)
  assert.equal(store.saveConflict?.revision, 2)
  assert.match(store.saveError, /被修改/)
  assert.deepEqual(await savedIds('a'), ['theirs'])
  assert.deepEqual(draftIds('a'), ['mine'])

  // 确认期间又有人保存时，重新提示。
  await local.save(screen('a', 'theirs', 'more'), 2)
  assert.equal(await store.overwriteSaved(), false)
  assert.equal(store.saveConflict?.revision, 3)
  assert.equal(await store.overwriteSaved(), true)
  assert.deepEqual(await savedIds('a'), ['mine'])
})

test('a conflict can be resolved by keeping both or by using the saved content', async (t) => {
  const { store, engine } = await setupConflict(t)
  await store.saveDocument()
  await assert.rejects(store.saveAsNewScreen('副本', 'a'), /已被其他画面使用/)
  await assert.rejects(store.saveAsNewScreen('副本', 'a/b'), /只能包含/)
  assert.deepEqual(draftIds('a'), ['mine'])
  assert.equal(store.canEdit, true)

  await store.saveAsNewScreen('副本', 'copy')
  assert.equal(store.documentMeta.screenId, 'copy')
  assert.equal(store.saveStatus, 'saved')
  assert.equal(store.saveConflict, null)
  assert.deepEqual(await savedIds('copy'), ['mine'])
  assert.deepEqual(await savedIds('a'), ['theirs'])
  assert.equal(readDraft('a'), null)

  engine.addNode(node('extra'))
  await settle()
  await store.discardChanges()
  assert.deepEqual(ids(store.exportDocument()), ['mine'])
  assert.equal(readDraft('copy'), null)
})

test('a draft based on an older version reports the conflict when it is opened', async (t) => {
  const { store } = await setupConflict(t)
  store.closeDocument()
  await store.openScreen('a')
  assert.deepEqual(ids(store.exportDocument()), ['mine'])
  assert.equal(store.saveConflict?.revision, 2)
  assert.equal(await store.saveDocument(), false)
  assert.deepEqual(await savedIds('a'), ['theirs'])
})

test('failing to discard keeps the edits', async (t) => {
  const { store, engine, repository } = setup(t)
  await save(screen('a'))
  await store.openScreen('a')
  engine.addNode(node('a1'))
  await settle()
  repository.read = async () => {
    throw new ScreenError('unavailable', '无法访问服务器')
  }
  await assert.rejects(store.discardChanges(), /无法访问/)
  assert.deepEqual(draftIds('a'), ['a1'])
  assert.equal(store.canEdit, true)
})

test('a draft can still be opened and kept after its screen was deleted', async (t) => {
  const { store, engine, storage } = setup(t)
  await save(screen('a'))
  await store.openScreen('a')
  engine.addNode(node('a1'))
  await settle()
  store.closeDocument()
  storage.setItem(LOCAL_SCREENS_KEY, '{}')

  assert.equal(await store.openScreen('a'), true)
  assert.match(store.documentNotice, /未找到画面 a/)
  assert.equal(await store.saveDocument(), false)
  assert.match(store.saveError, /另存为新画面/)
  await store.saveAsNewScreen('恢复')
  assert.deepEqual(await savedIds(store.documentMeta.screenId), ['a1'])
})

test('an unreadable draft does not prevent opening the screen', async (t) => {
  const { store, storage } = setup(t)
  await save(screen('a', 'a1'))
  storage.setItem(getDraftKey('a'), '{bad')
  assert.equal(await store.openScreen('a'), true)
  assert.match(store.documentNotice, /草稿无法识别/)
  assert.deepEqual(ids(store.exportDocument()), ['a1'])
})

test('deleting the current screen removes its draft and opens another one', async (t) => {
  const { store, engine } = setup(t)
  const { revision } = await save(screen('a', 'a1'))
  await save(screen('b', 'b1'))
  await store.openScreen('a')
  engine.addNode(node('a2'))
  // 列表中的版本号是保存之前的。
  assert.equal(await store.saveDocument(), true)
  engine.addNode(node('a3'))
  await settle()

  await store.deleteScreen({ screenId: 'a', revision })
  await settle()
  assert.equal(store.documentMeta.screenId, 'b')
  assert.equal(readDraft('a'), null)
  assert.deepEqual((await local.list()).map((item) => item.screenId), ['b'])

  await store.deleteScreen({ screenId: 'b', revision: 1 })
  assert.equal(store.openProblem?.reason, 'empty')
  assert.equal(store.canEdit, false)
})

test('a screen that is still in use stays open with its edits', async (t) => {
  const { store, engine } = setup(t)
  await save(screen('a'))
  const main = screen('main')
  main.nodes = [{ ...node('f'), component: 'arc-iframe', screenId: 'a' } as BoardNode]
  await save(main)
  await store.openScreen('a')
  engine.addNode(node('a1'))
  await settle()
  await assert.rejects(store.deleteScreen({ screenId: 'a', revision: 1 }), /还在使用/)
  assert.equal(store.documentMeta.screenId, 'a')
  assert.deepEqual(draftIds('a'), ['a1'])
  await store.deleteScreen({ screenId: 'a', revision: 1 }, { force: true })
  assert.equal(store.documentMeta.screenId, 'main')
})
