import assert from 'node:assert/strict'
import test from 'node:test'
import { cardCoverShape, prepareCardCover } from '../src/js/card-cover.js'

test('卡片封面按真实尺寸选择有限比例，超长图仍使用竖图预览', () => {
  assert.equal(cardCoverShape(2400, 1600), 'landscape')
  assert.equal(cardCoverShape(1080, 1920), 'portrait')
  assert.equal(cardCoverShape(600, 12000), 'portrait')
  assert.equal(cardCoverShape(1024, 1024), 'square')
  assert.equal(cardCoverShape(1000, 950), 'square')
  assert.equal(cardCoverShape(890, 1000), 'portrait')
  assert.equal(cardCoverShape(1110, 1000), 'landscape')
})

test('未加载、失败或非法尺寸保持稳定的横图默认值', () => {
  for (const [width, height] of [[0, 0], [0, 800], [800, 0], [-1, 800], [Infinity, 800], [800, NaN], [undefined, undefined]]) {
    assert.equal(cardCoverShape(width, height), 'landscape')
  }
})

test('同一封面入口同时处理照片和视频，仅更新卡片容器', () => {
  const cover = { dataset: {} }
  const closest = (selector) => {
    assert.equal(selector, '.xhs-card .cover, .xhs-card .moment-cover')
    return cover
  }
  prepareCardCover({ closest, naturalWidth: 600, naturalHeight: 800 })
  assert.equal(cover.dataset.coverShape, 'portrait')
  prepareCardCover({ closest, videoWidth: 1920, videoHeight: 1080 })
  assert.equal(cover.dataset.coverShape, 'landscape')
  prepareCardCover({ closest: () => null, naturalWidth: 800, naturalHeight: 800 })
  assert.equal(cover.dataset.coverShape, 'landscape')
})

test('瀑布流已显示的封面保持槽位，屏外和重新分列时读取真实比例', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  globalThis.window = { innerHeight: 844 }
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original)
    else delete globalThis.window
  })
  let top = 180
  const card = { dataset: { masonryColumn: '0' } }
  const cover = {
    dataset: { coverShape: 'landscape' },
    closest: () => card,
    getBoundingClientRect: () => ({ top }),
  }
  const photo = { closest: () => cover, naturalWidth: 600, naturalHeight: 800 }
  const video = { closest: () => cover, videoWidth: 900, videoHeight: 900 }
  prepareCardCover(photo)
  assert.equal(cover.dataset.coverShape, 'landscape')
  top = -300
  prepareCardCover(video)
  assert.equal(cover.dataset.coverShape, 'landscape')
  top = 900
  prepareCardCover(video)
  assert.equal(cover.dataset.coverShape, 'square')
  top = 180
  delete card.dataset.masonryColumn
  prepareCardCover(photo)
  assert.equal(cover.dataset.coverShape, 'portrait')
})
