import assert from 'node:assert/strict'
import test from 'node:test'
import {
  captureMasonry, disposeStableMasonry, initialiseStableMasonry,
  layoutAppendedCards, prepareImages, restoreMasonry,
} from '../src/js/masonry.js'

test('瀑布流只测量新增和变化的卡片，恢复列位时重新测量', () => {
  let frame, reads = 0, columns = 2
  const observers = []
  class ResizeObserver {
    constructor(callback) { observers.push(callback) }
    observe() {}
    disconnect() {}
  }
  Object.assign(globalThis, {
    window: { ResizeObserver }, ResizeObserver,
    requestAnimationFrame(callback) { frame = callback; return 1 },
    getComputedStyle: () => ({ getPropertyValue: key => key.endsWith('columns') ? columns : 12 }),
  })

  const writes = []
  function card(index) {
    return {
      dataset: { postName: String(index) },
      matches: () => true, querySelectorAll: () => [], querySelector: () => null,
      removeAttribute() {},
      height: 100,
      get offsetHeight() { reads++; return this.height },
      style: new Proxy({ removeProperty(key) { delete this[key] } }, {
        set(style, key, value) {
          writes.push([index, key])
          style[key] = value
          return true
        },
      }),
    }
  }
  const cards = Array.from({ length: 100 }, (_, i) => card(i))
  const grid = {
    children: cards, isConnected: true, clientWidth: 412, dataset: {},
    style: { removeProperty(key) { delete this[key] } },
  }
  const scope = { querySelectorAll: () => [grid], querySelector: () => grid }
  initialiseStableMasonry(scope)
  assert.equal(reads, 100)
  assert.equal(cards[1].style.top, '0px')
  assert.equal(cards[1].style.left, '212px')
  writes.length = 0
  cards.push(card(100))
  layoutAppendedCards(grid, cards.slice(-1))
  assert.equal(reads, 101)
  assert.equal(cards[100].style.top, '5600px')
  assert.ok(writes.every(([index]) => index === 100))

  writes.length = 0
  const saved = captureMasonry(scope)
  let load
  const image = {
    closest: selector => selector === '.xhs-card' ? cards[96] : selector.startsWith('.masonry') ? grid : null,
    addEventListener(event, callback) { if (event === 'load') load = callback },
    classList: { add() {}, remove() {} },
  }
  prepareImages({ querySelectorAll: () => [image] })
  cards[96].height += 10
  load()
  cards[97].height += 20
  observers[0]([{ target: cards[97] }])
  frame()
  assert.equal(reads, 103)
  assert.deepEqual(writes, [[98, 'top'], [99, 'top'], [100, 'top']])
  assert.equal(grid.style.height, '5710px')

  writes.length = 0
  observers[0]([{ target: cards[97] }, { target: cards[97] }])
  frame()
  assert.equal(reads, 104)
  assert.deepEqual(writes, [])

  cards[96].height = 100
  saved.cards[100][1] = '1'
  restoreMasonry(scope, saved)
  assert.equal(reads, 205)
  assert.equal(cards[100].style.left, '212px')
  assert.equal(cards[100].style.top, '5620px')
  assert.equal(grid.style.height, '5720px')

  columns = 3
  observers[1]([{ contentRect: { width: 412.1 } }])
  frame()
  assert.equal(cards[2].style.top, '0px')
  grid.clientWidth = 624
  observers[1]([{ contentRect: { width: 624 } }])
  frame()
  assert.equal(cards[2].style.left, '424px')
  disposeStableMasonry(scope)
  assert.equal(cards[2].style.left, undefined)
  cards[0].height = 50
  initialiseStableMasonry(scope)
  assert.equal(cards[3].style.top, '62px')
})
