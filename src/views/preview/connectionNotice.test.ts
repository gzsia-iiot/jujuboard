import test from 'node:test'
import assert from 'node:assert/strict'

import { getConnectionNotice } from './connectionNotice.ts'

const getNotice = (connectionState: string, problem = '', hasBindings = true) =>
  getConnectionNotice({ connectionState, problem, hasBindings })

test('a missing data source is explained only when the screen uses variables', () => {
  assert.match(getNotice('disabled'), /^没有配置数据源/)
  assert.equal(getNotice('disabled', '', false), '')
})

test('connection notices include the reason when it is known', () => {
  assert.equal(getNotice('connected'), '')
  assert.equal(getNotice('idle'), '')
  assert.equal(getNotice('disconnected'), '数据连接已断开，画面显示的是最后一次收到的值')
  assert.match(getNotice('error', '无法连接 MQTT 服务'), /^数据连接已断开.*原因：无法连接 MQTT 服务$/)
  assert.match(getNotice('connecting', '无法连接 MQTT 服务'), /^正在连接.*原因：无法连接 MQTT 服务$/)
  assert.equal(getNotice('connected', '格式不正确'), '部分数据收不到。原因：格式不正确')
})
