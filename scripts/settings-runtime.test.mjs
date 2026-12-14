import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { initialiseBrandIcons } from '../src/js/brand.js'

const modeScript = readFileSync('src/partials/theme-mode.html', 'utf8').split('<script>')[1].split('</script>')[0]
function renderMode(dataset, systemDark) {
  const { window } = new JSDOM('<meta name="theme-color">', { runScripts: 'outside-only', url: 'https://example.org' })
  window.localStorage.setItem('skyblog4-color-scheme', 'dark')
  window.matchMedia = () => ({ matches: systemDark, addEventListener() {} })
  const root = window.document.documentElement
  Object.assign(root.dataset, dataset)
  window.eval(modeScript)
  return { window, root }
}

test('关闭明暗切换忽略残留偏好和手动调用，自动模式跟随系统', () => {
  for (const [enabled, mode, system, expected] of [
    [false, 'light', true, false], [false, 'auto', false, false],
    [false, 'auto', true, true], [false, 'dark', false, true], [true, 'light', false, true],
  ]) {
    const { root, window } = renderMode({ themeToggleEnabled: enabled, colorScheme: mode }, system)
    assert.equal(root.classList.contains('dark'), expected)
    window.skyblog4Theme.toggleColorScheme()
    assert.equal(root.classList.contains('dark'), enabled ? !expected : expected)
    window.close()
  }
})

test('错误页空值和非法配色模式回退 auto，跟随系统明暗', () => {
  for (const colorScheme of [null, 'null', '', 'invalid']) {
    for (const systemDark of [true, false]) {
      const { root, window } = renderMode({ themeToggleEnabled: false, colorScheme }, systemDark)
      assert.equal(root.dataset.colorScheme, 'auto')
      assert.equal(root.classList.contains('dark'), systemDark)
      window.close()
    }
  }
})

test('预设覆盖自定义色，自定义色逐项校验，交互色跟随明暗', () => {
  for (const [brandPalette, expected] of Object.entries({
    coral: ['#FF2442', '#E91536', '#FF6878'], pine: ['#098273', '#075E57', '#54C9A0'],
    indigo: ['#535AD8', '#4436AC', '#9699FA'], custom: ['#123456', '#E91536', '#abcdef'],
  })) {
    const { root, window } = renderMode({ brandPalette, brandPrimary: '#123456', brandSecondary: 'wrong', brandHighlight: '#abcdef' })
    assert.deepEqual(['primary', 'secondary', 'highlight'].map(key => root.style.getPropertyValue('--brand-' + key)), expected)
    assert.match(root.style.getPropertyValue('--brand-interactive'), /dark/)
    window.skyblog4Theme.toggleColorScheme()
    assert.match(root.style.getPropertyValue('--brand-interactive'), /light/)
    window.close()
  }
})

test('白名单解析无命名空间的 SVG，移除事件和外链，切页后坏图保留内置图标', () => {
  const { window } = new JSDOM('<footer><span><svg></svg></span></footer>')
  globalThis.document = window.document
  globalThis.DOMParser = window.DOMParser
  const footer = document.querySelector('footer')
  const icon = footer.firstElementChild
  icon.dataset.brandSvg = '<svg width="20" height="20"><script/><circle onclick="x" fill="url(https://example.org/x)"/><use href="https://example.org/"/></svg>'
  initialiseBrandIcons(footer)
  assert.equal(icon.firstElementChild.getAttribute('viewBox'), '0 0 20 20')
  assert.equal(icon.firstElementChild.namespaceURI, 'http://www.w3.org/2000/svg')
  assert.equal(icon.querySelector('script, [onclick], [fill], [href]'), null)
  const fallback = icon.firstElementChild
  for (const invalid of ['<svg>', '<svg><script/></svg>', 'not-svg', '']) {
    icon.dataset.brandSvg = invalid
    initialiseBrandIcons(footer)
    assert.equal(icon.firstElementChild, fallback)
  }
  window.close()
})

test('文章和瞬间弹窗保留八种互动开关组合，音乐卡片引导打开原文', async t => {
  const { openSheet, openMomentSheet, closeSheet } = await import('../src/js/sheet.js')
  const { window } = new JSDOM('<main id="page-root"></main><div id="sheet-root"></div>', { url: 'https://example.org' })
  for (const key of ['window', 'document', 'DOMParser', 'HTMLElement', 'CustomEvent', 'Element', 'location']) globalThis[key] = window[key]
  window.matchMedia = () => ({ matches: true })
  globalThis.requestAnimationFrame = callback => callback()
  let html
  t.mock.method(globalThis, 'fetch', async () => new Response(html))
  for (const [type, open] of [['post', openSheet], ['moment', openMomentSheet]]) {
    for (let flags = 0; flags < 8; flags++) {
      const actions = (flags & 1 ? '<button data-share></button>' : '') + (flags & 2 ? '<button data-upvote></button>' : '')
      html = '<article data-' + type + '-detail>'
        + (actions ? '<div data-sheet-actions>' + actions + '</div>' : '')
        + (flags & 4 ? '<section data-sheet-comments></section>' : '') + '</article>'
      await open('/' + type + '/' + flags)
      const dialog = document.querySelector('[role="dialog"]')
      assert.ok(dialog)
      for (const [selector, mask] of [['data-share', 1], ['data-upvote', 2], ['data-sheet-comments', 4], ['data-sheet-actions', 3]]) {
        assert.equal(!!dialog.querySelector('[' + selector + ']'), !!(flags & mask), type + '/' + flags + '/' + selector)
      }
      closeSheet({ immediate: true })
    }
  }
  for (const marker of ['data-music-card', 'data-ncm-card']) {
    html = `<article data-post-detail><div data-sheet-body><p>正文</p><div ${marker}>未初始化</div></div></article>`
    await openSheet('/post/' + marker)
    const dialog = document.querySelector('[role="dialog"]')
    assert.match(dialog.textContent, /正文/)
    assert.doesNotMatch(dialog.textContent, /未初始化/)
    assert.match(dialog.querySelector('.sheet-plugin-note').textContent, /打开原文/)
    assert.equal(dialog.querySelector('.sheet-toolbar a').href, 'https://example.org/post/' + marker)
    closeSheet({ immediate: true })
  }
  window.close()
})
