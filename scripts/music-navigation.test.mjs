import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createNavigation } from '../src/js/navigation.js'

test('Swup 只在卡片可初始化且挂载完成后派发一次页面事件', async () => {
  const { window } = new JSDOM('<main id="page-root"></main>', { url: 'https://example.org/', pretendToBeVisual: true })
  for (const key of ['window', 'document', 'history', 'location', 'CustomEvent', 'Element', 'HTMLElement', 'Node', 'DOMParser', 'Document', 'AbortController', 'requestAnimationFrame', 'cancelAnimationFrame']) globalThis[key] = window[key]
  window.scrollTo = () => {}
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
