import assert from 'node:assert/strict'
import test from 'node:test'
import { openSheet, openMomentSheet, closeSheet, sheetIsOpen, currentSheetUrl, setSheetHistoryBridge } from '../src/js/sheet.js'

// 执行真实 Sheet 入口，DOM 只提供本组请求取消测试涉及的最小接口。
test('详情请求关闭与切换后的迟到响应不会更改页面、历史或通知', async (t) => {
  const calls = []
  const node = {
    innerHTML: '', children: [], classList: { add() {}, remove() {} },
    querySelector: () => null, querySelectorAll: () => [],
    setAttribute() {}, removeAttribute() {},
  }
  t.mock.method(globalThis, 'fetch', (_url, { signal }) => new Promise((resolve, reject) => {
    calls.push({ signal, resolve, reject })
  }))
  const saved = Object.fromEntries(['window', 'document', 'HTMLElement', 'DOMParser'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  const effects = []
  globalThis.window = { location: { href: 'http://localhost/' }, dispatchEvent: () => effects.push('notice') }
  globalThis.document = { activeElement: null, body: node, getElementById: () => node, querySelector: () => null }
  globalThis.HTMLElement = class {}
  globalThis.DOMParser = class {
    parseFromString() {
      return { querySelector: () => ({ querySelector() { throw new Error('stale render attempted') } }) }
    }
  }
  t.mock.method(console, 'error', () => effects.push('error'))
  setSheetHistoryBridge({ applyHead: () => effects.push('head'), restoreHead() {}, push: () => effects.push('push'), canGoBack: () => false })
  t.after(() => {
    closeSheet({ immediate: true })
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  })

  for (const [kind, open] of [['post', openSheet], ['moment', openMomentSheet]]) {
    await t.test(`${kind}：关闭后即使网络忽略 abort，成功响应也不能重开详情`, async () => {
      const pending = open(`/closed-${kind}`)
      const request = calls.at(-1)
      closeSheet({ immediate: true })
      assert.equal(request.signal.aborted, true)
      request.resolve({ ok: true, text: async () => '<article>late</article>' })
      await pending
      assert.equal(sheetIsOpen(), false)
      assert.equal(node.innerHTML, '')
      assert.deepEqual(effects, [])
    })
  }

  for (const lateFailure of [false, true]) {
    await t.test(`文章 A 切换瞬间 B：A 迟到${lateFailure ? '失败' : '成功'}不取消 B`, async () => {
      const first = openSheet(`/race-a-${lateFailure}`)
      const a = calls.at(-1)
      const second = openMomentSheet(`/race-b-${lateFailure}`)
      const b = calls.at(-1)
      assert.equal(a.signal.aborted, true)
      if (lateFailure) a.reject(new Error('late network failure'))
      else a.resolve({ ok: true, text: async () => '<article>late</article>' })
      await first
      assert.equal(currentSheetUrl(), `http://localhost/race-b-${lateFailure}`)
      assert.equal(b.signal.aborted, false)
      assert.deepEqual(effects, [])
      // A 的 finally 不能清空 B 的控制器，否则此处关闭无法 abort B。
      closeSheet({ immediate: true })
      assert.equal(b.signal.aborted, true)
      b.reject(new DOMException('cancelled', 'AbortError'))
      await second
      assert.deepEqual(effects, [])
    })
  }
})
