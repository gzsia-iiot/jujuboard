import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ABNORMAL_COLORS,
  getContrast,
  getStatusMarkColor,
  getStatusTextColor,
  isAbnormalTone,
} from './statusColors.ts'

const TONES = Object.keys(ABNORMAL_COLORS) as Array<keyof typeof ABNORMAL_COLORS>
const BACKGROUNDS = ['#ffffff', '#f8fafc', '#e2e8f0', '#1e293b', '#0f172a', '#000000']

test('abnormal text is readable on light and dark backgrounds', () => {
  for (const tone of TONES) {
    for (const background of BACKGROUNDS) {
      const contrast = getContrast(getStatusTextColor(tone, { background }), background)
      assert.ok(contrast >= 4.5, `${tone} ${background} ${contrast.toFixed(2)}`)
    }
    for (const background of ['#ffffff', '#0f172a']) {
      const contrast = getContrast(getStatusMarkColor(tone)!, background)
      assert.ok(contrast >= 3, `${tone} ${background} ${contrast.toFixed(2)}`)
    }
  }
})

test('a transparent background is inferred from the design text color', () => {
  const { onLight, onDark } = ABNORMAL_COLORS.bad
  const pick = (text?: string, background?: string) => getStatusTextColor('bad', { text, background })
  for (const background of [undefined, '', 'transparent', 'rgba(0,0,0,0.1)']) {
    assert.equal(pick('#ffffff', background), onDark)
    assert.equal(pick('#111827', background), onLight)
  }
  assert.equal(pick('#dc2626'), onLight)
  assert.equal(pick(undefined), onLight)
  // 背景不透明时以背景为准。
  assert.equal(pick('#ffffff', '#ffffff'), onLight)
  assert.equal(pick('#111827', 'rgb(15, 23, 42)'), onDark)
})

test('each abnormal tone has its own color and other tones have none', () => {
  assert.equal(new Set(TONES.map(getStatusMarkColor)).size, TONES.length)
  for (const tone of ['normal', 'busy', 'success'] as const) {
    assert.equal(isAbnormalTone(tone), false)
    assert.equal(getStatusMarkColor(tone), undefined)
  }
})
