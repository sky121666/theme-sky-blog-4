import assert from 'node:assert/strict'
import test from 'node:test'
import { albumItems, albumUrl, initialiseAlbum } from '../src/js/profile-album.js'

const origin = 'https://example.org'
const media = (type, url) => ({ type, url })
const photo = media('PHOTO', '/a.jpg')
const video = media('VIDEO', 'https://cdn.example.org/v.mp4')
const moment = (name, medium = [photo], spec = {}) => ({
  metadata: { name },
  spec: { owner: 'a', visible: 'PUBLIC', approved: true, content: { medium }, ...spec },
})
const more = (items, known = new Set()) => albumItems({ page: 2, hasNext: false, items }, 'a', 2, known, origin)

test('影集公开接口用字段选择器约束作者，排序与服务端影集一致', () => {
  const url = new URL(albumUrl('sky-test', 2, 60), origin)
  assert.equal(url.pathname, '/apis/api.moment.halo.run/v1alpha1/moments')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    fieldSelector: 'spec.owner=sky-test', sort: 'spec.releaseTime,desc', page: '2', size: '60',
  })
})

test('作者影集只收公开、审核通过、属于该作者且首个附件是照片或视频的瞬间', () => {
  const items = more([
    moment('other', [photo], { owner: 'b' }), moment('self', [photo], { visible: 'PRIVATE' }),
    moment('pending', [photo], { approved: false }), moment('unknown', [photo], { approved: null }),
    moment('text', []), moment('audio', [media('AUDIO', '/a.m4a'), photo]),
    moment('post', [media('POST', '/archives/1')]), moment('bad', [media('PHOTO', 'data:,a')]),
    moment('one'), moment('two', [video, photo]),
  ])
  assert.deepEqual(items, [
    { name: 'one', href: '/moments/one', type: 'PHOTO', src: origin + '/a.jpg', count: 1 },
    { name: 'two', href: '/moments/two', type: 'VIDEO', src: video.url, count: 2 },
  ])
})

test('跨 60 条边界先排除已有封面再按响应顺序追加，批内去重', () => {
  const known = new Set(Array.from({ length: 60 }, (_, index) => '/moments/m' + index))
  const rows = more([moment('m59'), moment('m60'), moment('m60'), moment('m61')], known)
  assert.deepEqual(rows.map(item => item.href), ['/moments/m60', '/moments/m61'])
  assert.equal(known.size, 60)
})

test('错页和异常响应不能当作影集末页，纯文字批次仍可继续', () => {
  for (const response of [{ page: 1, items: [], hasNext: false }, { page: 2 }, { page: 2, items: [], hasNext: true }]) {
    assert.throws(() => albumItems(response, 'a', 2, new Set(), origin))
  }
  assert.deepEqual(albumItems({ page: 2, hasNext: true, items: [moment('text', [])] }, 'a', 2, new Set(), origin), [])
})

test('预览影集跨页重复项按路径去重，追加链接保留主题参数', async t => {
  const { JSDOM } = await import('jsdom')
  const { window } = new JSDOM(`
    <div data-profile-grid></div>
    <template data-album-tile><a aria-label="@index"><img alt="@index"><video></video>
      <span class="profile-tile-badge--video"></span></a></template>
    <button data-album-more data-owner="a" data-size="60" data-page="2"></button>
    <span data-album-empty></span><span class="profile-media-ring"></span>
    <input id="profile-tab-album" type="radio" checked>
  `, { url: origin + '/authors/a?preview-theme=theme-sky-blog-4' })
  const { document, location, history } = window
  const originalSignal = globalThis.AbortSignal
  globalThis.AbortSignal = window.AbortSignal
  t.after(() => { globalThis.AbortSignal = originalSignal })
  Object.assign(globalThis, { window, document, location, history })
  t.after(() => {
    window.close()
    for (const key of ['window', 'document', 'location', 'history']) delete globalThis[key]
  })
  const grid = document.querySelector('[data-profile-grid]')
  for (let i = 0; i < 60; i++) {
    const tile = document.createElement('a')
    tile.href = '/moments/m' + i + location.search
    tile.dataset.mediaType = 'PHOTO'
    grid.append(tile)
  }
  const button = document.querySelector('button')
  Object.defineProperty(button, 'offsetHeight', { get: () => button.hidden ? 0 : 44 })
  const pages = []
  t.mock.method(globalThis, 'fetch', async url => {
    const page = Number(new URL(url, origin).searchParams.get('page'))
    pages.push(page)
    return Response.json({ page, hasNext: page === 2, items: [moment('m60'), moment('m' + (58 + page))] })
  })
  initialiseAlbum(document.body, new window.AbortController().signal, {
    announce() {}, translate: key => key, formatMessage: key => key,
  })
  button.click()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(pages, [2, 3])
  assert.equal(grid.children.length, 62)
  assert.equal(grid.lastElementChild.href, origin + '/moments/m61' + location.search)
  assert.ok(button.hidden)
})
