import test from 'node:test'
import assert from 'node:assert/strict'
import { fitText } from './fitText.ts'

/** 每个字符宽为字号的一半，汉字与字号相同。 */
const measure = (text: string, fontSize: number) =>
  [...text].reduce((width, char) => width + (char > '\u2e80' ? fontSize : fontSize / 2), 0)
const fit = (text: string, width: number, height = 20, fontSize = 20) =>
  fitText({ text, fontSize, lineHeight: 1, width, height, measure })

test('content that fits is unchanged', () => {
  assert.deepEqual(fit('1450 rpm', 80), { text: '1450 rpm', fontSize: 20 })
  // 单行比可用高度高时仍能完整显示，不需要缩小。
  assert.deepEqual(fit('56.7', 80, 5), { text: '56.7', fontSize: 20 })
})

test('font shrinks until the whole number fits', () => {
  assert.deepEqual(fit('1450 rpm', 56), { text: '1450 rpm', fontSize: 14 })
  assert.deepEqual(fit('-1234.56', 60), { text: '-1234.56', fontSize: 15 })
})

test('a number that cannot fit is never partly shown', () => {
  for (const text of ['1450 rpm', '-1234.56', '设备 12 号', '2026-12-20']) {
    assert.deepEqual(fit(text, 12), { text: '###', fontSize: 20 }, text)
  }
  assert.deepEqual(fit('1234567', 0), { text: '###', fontSize: 20 })
  // 设计字号本来就很小时不放大。
  assert.deepEqual(fit('123456', 10, 20, 6), { text: '###', fontSize: 6 })
})

test('lines break between words but never inside a number or after a minus sign', () => {
  assert.deepEqual(fit('1450 rpm', 40, 40), { text: '1450\nrpm', fontSize: 20 })
  assert.deepEqual(fit('温度 -12.5', 60, 40), { text: '温度\n-12.5', fontSize: 20 })
  assert.deepEqual(fit('运行正常', 40, 40), { text: '运行\n正常', fontSize: 20 })
  assert.deepEqual(fit('a\nb', 40, 40), { text: 'a\nb', fontSize: 20 })
})

test('text without digits may be shortened by the caller', () => {
  assert.equal(fit('maintenance', 20), null)
  assert.deepEqual(fit('', 20), { text: '', fontSize: 20 })
})
