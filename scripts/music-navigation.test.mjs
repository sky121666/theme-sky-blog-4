import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createNavigation } from '../src/js/navigation.js'

function setup() {
  const { window } = new JSDOM('<main id="page-root"></main>', { url: 'https://example.org/', pretendToBeVisual: true })
  for (const key of ['window', 'document', 'history', 'location', 'CustomEvent', 'Element', 'HTMLElement', 'Node', 'DOMParser', 'Document', 'AbortController', 'requestAnimationFrame', 'cancelAnimationFrame']) globalThis[key] = window[key]
  window.scrollTo = () => {}
  return window
}

test('Swup 只在卡片可初始化且挂载完成后派发一次页面事件', async () => {
  const window = setup()
  const events = []
  document.addEventListener('swup:page:view', () => events.push('view'))
  const swup = createNavigation({
    start() {}, finish() {}, unmount() {},
    mount() { events.push('mount') },
    regions: { prepareVisit() {}, settleVisit() { events.push('settle') } },
  })
  await new Promise(resolve => swup.hooks.once('enable', resolve))
  try {
    for (const marker of ['data-music-card', 'data-ncm-card']) {
      const html = `<main id="page-root"><div ${marker}></div></main>`
      const visit = swup.createVisit({ to: '/' })
      visit.meta.request = new AbortController()
      visit.to.document = new DOMParser().parseFromString(html, 'text/html')
      delete window.__haloMusicCard
      await assert.rejects(swup.hooks.call('content:replace', visit, {}, () => {}), /完整导航/)
      assert.deepEqual(events, [])
      window.__haloMusicCard = () => {}
      await swup.renderPage(visit, { url: '/', html })
      assert.deepEqual(events.splice(0), ['mount', 'settle', 'view'])
      assert.ok(document.querySelector(`#page-root [${marker}]`))
    }
  } finally {
    await swup.destroy()
    window.close()
  }
})

test('音乐桥接在初始化和请求时发布实例，销毁后停止响应', async () => {
  const window = setup()
  const ready = []
  document.addEventListener('ncm:swup-ready', event => ready.push(event.detail))
  const request = () => document.dispatchEvent(new CustomEvent('ncm:request-swup'))
  const swup = createNavigation({})
  await new Promise(resolve => swup.hooks.once('enable', resolve))
  assert.equal(ready.length, 1)
  request()
  assert.equal(ready.length, 2)
  assert.ok(ready.every(instance => instance === swup))
  await swup.destroy()
  request()
  assert.equal(ready.length, 2)
  window.close()
})

test('音乐弹窗保留底层页面并将访问传给结束回调', async () => {
  const window = setup()
  let finished
  const swup = createNavigation({ unmount: assert.fail, mount: assert.fail, finish: visit => { finished = visit } })
  await new Promise(resolve => swup.hooks.once('enable', resolve))
  try {
    const root = document.querySelector('#page-root')
    root.textContent = '原页面'
    const visit = swup.createVisit({ to: '/music' })
    visit.meta.ncmMusic = true
    visit.containers = []
    await swup.hooks.call('content:replace', visit, {}, assert.fail)
    assert.equal(document.querySelector('#page-root'), root)
    assert.equal(root.textContent, '原页面')
    await swup.hooks.call('visit:end', visit)
    assert.equal(finished, visit)
  } finally {
    await swup.destroy()
    window.close()
  }
})

test('评论分页后退交给插件，标签切换交给 Swup', async () => {
  const window = setup()
  history.replaceState({}, '', '/moments?tag=a&comment-page=2#halo-comment')
  globalThis.matchMedia = () => ({ matches: false })
  const { syncSamePage } = await import('../src/js/main.js')
  delete globalThis.matchMedia
  const swup = createNavigation({ isSamePage: syncSamePage })
  await new Promise(resolve => swup.hooks.once('enable', resolve))
  try {
    for (const tag of ['a', 'b']) {
      history.replaceState({ source: 'swup' }, '', '/moments?tag=' + tag)
      assert.equal(swup.options.skipPopStateHandling({ state: history.state }), tag === 'a')
    }
  } finally {
    await swup.destroy()
    window.close()
  }
})
