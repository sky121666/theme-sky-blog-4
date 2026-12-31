import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { registerHooks } from 'node:module'

// 忽略测试环境中的 CSS 导入
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' }
    return nextLoad(url, context)
  },
})

const { parseTimedLyrics, formatClock, mountMusicPlayer } = await import('../src/js/music-player.js')

function setupDom(width = 1280) {
  const dom = new JSDOM('<!doctype html><html><body><div id="music-player-root" class="sky-ncm" data-ncm-floating-owner="theme" data-ncm-player-controls hidden></div></body></html>', {
    url: 'https://example.org/',
  })
  const { window } = dom
  Object.assign(globalThis, {
    window,
    document: window.document,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    KeyboardEvent: window.KeyboardEvent,
    AbortController: window.AbortController,
    sessionStorage: window.sessionStorage,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  })
  window.matchMedia = (query) => ({
    matches: query.includes('min-width: 1024px') ? width >= 1024 : false,
    addEventListener() {},
    removeEventListener() {},
  })
  return window
}

function createMockApi(initial = {}) {
  const listeners = new Set()
  const calls = []
  let state = {
    showFloating: true,
    track: { id: 'ref-1', title: '晴天', artist: '周杰伦', cover: 'https://cdn.example.org/cover.jpg' },
    phase: 'paused',
    position: 30,
    duration: 240,
    index: 0,
    size: 2,
    trial: false,
    note: '',
    playingElsewhere: false,
    needsUserGesture: false,
    bindingRequired: false,
    canToggle: true,
    canStep: true,
    canSeek: true,
    canSetVolume: true,
    canSetLoopMode: true,
    canLike: true,
    canPlayAt: true,
    volume: 0.75,
    loopMode: 'off',
    liked: false,
    queueRevision: 1,
    ...initial,
  }
  const queue = [
    { id: 'ref-1', title: '晴天', artist: '周杰伦', cover: 'https://cdn.example.org/cover.jpg' },
    { id: 'ref-2', title: '夜曲', artist: '周杰伦', cover: '' },
  ]
  const api = {
    version: 1,
    calls,
    getSnapshot: () => ({ ...state }),
    subscribe(fn) {
      listeners.add(fn)
      fn({ ...state })
      return () => listeners.delete(fn)
    },
    emit(patch) {
      state = { ...state, ...patch }
      listeners.forEach(fn => fn({ ...state }))
    },
    play() { calls.push(['play']); return Promise.resolve() },
    toggle() { calls.push(['toggle']); return Promise.resolve() },
    step(dir) { calls.push(['step', dir]) },
    seek(sec) { calls.push(['seek', sec]) },
    prepare() { calls.push(['prepare']); return Promise.resolve() },
    getQueue: () => queue,
    playAt(index) { calls.push(['playAt', index]) },
    setVolume(v) { calls.push(['setVolume', v]); return true },
    setLoopMode(m) { calls.push(['setLoopMode', m]); return true },
    setLiked(v) { calls.push(['setLiked', v]); return Promise.resolve() },
  }
  return api
}

test('formatClock 与 parseTimedLyrics 正确解析 YRC 逐字、LRC 毫秒行与纯音乐', () => {
  assert.equal(formatClock(0), '0:00')
  assert.equal(formatClock(125.9), '2:05')
  assert.deepEqual(parseTimedLyrics({ instrumental: true, lines: [{ t: 1000, text: 'x' }] }), [])

  const yrc = parseTimedLyrics({
    formats: {
      yrc: '[1000,2000](1000,1000,0)你(2000,1000,0)好\n[10000,1500](10000,1500,0)世界',
    },
  }, '间奏')
  assert.equal(yrc.length, 3)
  assert.equal(yrc[0].text, '你好')
  assert.equal(yrc[0].words.length, 2)
  assert.equal(yrc[1].interlude, true)
  assert.equal(yrc[2].text, '世界')

  const lrc = parseTimedLyrics({
    lines: [{ t: 5000, text: '第二句' }, { t: 1000, text: '第一句' }, { t: 2000, text: '   ' }],
  })
  assert.deepEqual(lrc.map(row => row.text), ['第一句', '第二句'])
})

test('mountMusicPlayer 支持显隐、手势播放、其他页播放锁、绑定入口与面板交互', async () => {
  const window = setupDom(1280)
  const root = window.document.getElementById('music-player-root')
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ lines: [{ t: 0, text: '故事的小黄花' }, { t: 30000, text: '从出生那年就飘着' }] }),
  })

  const api = createMockApi({ showFloating: false })
  window.NcmThemePlayer = api
  const handle = mountMusicPlayer(root)
  assert.equal(root.hidden, true)

  api.emit({ showFloating: true })
  assert.equal(root.hidden, false)
  assert.equal(root.dataset.shape, 'capsule')
  assert.equal(root.querySelector('[data-ncm-title]').textContent, '晴天')

  // 暂停态点击播放走同步 play() 以满足手势策略；播放态走 toggle()
  root.querySelector('.sky-ncm-cap-play').click()
  assert.deepEqual(api.calls.pop(), ['play'])
  api.emit({ phase: 'playing' })
  root.querySelector('.sky-ncm-cap-play').click()
  assert.deepEqual(api.calls.pop(), ['toggle'])

  // 展开面板触发 prepare()、队列切歌、拖动进度、循环模式、音量与 Escape 收起
  root.querySelector('[data-ncm-open="cover"]').click()
  assert.equal(root.dataset.shape, 'expanded')
  assert.ok(api.calls.some(call => call[0] === 'prepare'))

  root.querySelector('[data-ncm-tab="queue"]').click()
  const items = root.querySelectorAll('.sky-ncm-q-item')
  assert.equal(items.length, 2)
  items[1].click()
  assert.deepEqual(api.calls.pop(), ['playAt', 1])

  const seek = root.querySelector('[data-ncm-seek]')
  seek.value = '90'
  seek.dispatchEvent(new window.Event('change'))
  assert.deepEqual(api.calls.pop(), ['seek', 90])

  root.querySelector('[data-ncm-mode]').click()
  assert.deepEqual(api.calls.pop(), ['setLoopMode', 'all'])

  const vol = root.querySelector('[data-ncm-vol-input]')
  vol.value = '50'
  vol.dispatchEvent(new window.Event('input'))
  assert.deepEqual(api.calls.pop(), ['setVolume', 0.5])

  // 其他标签页正在播放时禁用播控
  api.emit({ playingElsewhere: true })
  assert.equal(root.querySelector('.sky-ncm-primary-play').disabled, true)
  assert.match(root.querySelector('[data-ncm-artist]').textContent, /其他标签页正在播放/)

  // 需绑定账号时展示 /uc/music 链接
  api.emit({ playingElsewhere: false, bindingRequired: true })
  assert.equal(root.querySelector('[data-ncm-bind]').hidden, false)

  // Escape 收回胶囊
  root.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(root.dataset.shape, 'capsule')

  handle.destroy()
  assert.equal(root.hidden, true)
})

test('mountMusicPlayer 暂停恢复不跳 +1s、间奏暂停不显示间奏点且区域具备 role="region"', async () => {
  const window = setupDom(1280)
  Object.defineProperty(window.document, 'hidden', { value: false, configurable: true })
  const root = window.document.getElementById('music-player-root')
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      formats: { yrc: '[0,1000](0,1000,0)第一句\n[10000,1000](10000,1000,0)第二句' },
    }),
  })

  let now = 1000
  const origPerf = globalThis.performance
  Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true, writable: true })
  const rafQueue = []
  window.requestAnimationFrame = globalThis.requestAnimationFrame = (fn) => {
    rafQueue.push(fn)
    return rafQueue.length
  }
  window.cancelAnimationFrame = globalThis.cancelAnimationFrame = () => {}

  try {
    const api = createMockApi({ showFloating: true, phase: 'paused', position: 5, duration: 200 })
    window.NcmThemePlayer = api
    const handle = mountMusicPlayer(root)
    await new Promise(resolve => setTimeout(resolve, 10))

    // 歌词与队列区域均具备 role="region"
    assert.equal(root.querySelector('[data-ncm-lyrics]').getAttribute('role'), 'region')
    assert.equal(root.querySelector('[data-ncm-queue-stage]').getAttribute('role'), 'region')

    // 位于间奏区间（1s–10s）但处于 paused：不显示间奏三点
    assert.equal(root.querySelector('[data-ncm-ticker] .sky-ncm-ticker-dots'), null)

    // 暂停停留 5 秒后恢复播放：sampleTime/lastSample 同步重置，首帧不跳 +1s，且显示间奏三点
    now += 5000
    api.emit({ phase: 'playing', position: 5 })
    rafQueue.shift()?.()
    assert.equal(root.querySelector('[data-ncm-seek]').value, '5')
    assert.equal(root.querySelector('[data-ncm-elapsed]').textContent, '0:05')
    assert.notEqual(root.querySelector('[data-ncm-ticker] .sky-ncm-ticker-dots'), null)

    // 再次暂停：间奏三点立即消失
    api.emit({ phase: 'paused', position: 5 })
    assert.equal(root.querySelector('[data-ncm-ticker] .sky-ncm-ticker-dots'), null)

    handle.destroy()
  } finally {
    Object.defineProperty(globalThis, 'performance', { value: origPerf, configurable: true, writable: true })
  }
})
