import assert from 'node:assert/strict'
import test from 'node:test'
import { cardKey, continuation, freshCards } from '../src/js/feed-pages.js'

const base = new URL('https://example.org/moments?tag=早安&tag=cafe%2B')
const moment = n => ({ dataset: { momentUrl: '/moments/' + n } })

test('续页保留筛选、多值和编码，不把其它标签或外站当成当前列表', () => {
  const next = href => continuation(href, base, true)
  assert.equal(next('/moments/page/2#top'), 'https://example.org/moments/page/2' + base.search)
  assert.equal(next('/moments/page/2?tag=cafe%2B&tag=早安'), 'https://example.org/moments/page/2?tag=cafe%2B&tag=%E6%97%A9%E5%AE%89')
  for (const url of [null, '', '/moments/page/2?tag=cafe', '/moments/diary', '/moments/page/0', 'https://[', '//other.example.org/moments', '/tags/x']) {
    assert.equal(next(url), undefined, String(url))
  }
})

test('首页从全部瞬间首批开始，文章列表保留 Halo 实际的分页链接', () => {
  const all = new URL('/moments', base)
  assert.equal(continuation('/moments', all, true), all.href)
  assert.equal(continuation('/moments?tag=tea', all, true), undefined)
  for (const path of ['/tags/tea/page/3', '/categories/tea/page/5', '/authors/a/page/2', '/archives/page/2', '/page/2']) {
    assert.equal(continuation(path, all, false), all.origin + path)
  }
  assert.equal(continuation('//other.example.org/page/2', all, false), undefined)
})

test('归档按文章链接去重，忽略跨页重复的文章并保留下一批顺序', () => {
  const row = href => ({ dataset: {}, getAttribute: name => name === 'href' ? href : null, querySelector: () => null })
  const known = new Set(['/archives/first'])
  const second = row('/archives/second')
  const third = row('/archives/third')
  assert.deepEqual(freshCards([row('/archives/first'), second, row('/archives/second'), third], known), [second, third])
  assert.throws(() => freshCards([second, row('')], known))
  assert.deepEqual([...known], ['/archives/first'])
})

test('首页首批短于、等于或跨过插件页长时均按顺序续到末尾，批内重复只追加一次', () => {
  const all = Array.from({ length: 87 }, (_, n) => moment(n))
  for (const count of [6, 10, 12, 24, 36, 59, 60]) {
    const loaded = all.slice(0, count)
    const known = new Set(loaded.map(cardKey))
    for (let start = 0; start < all.length; start += 10) {
      const batch = freshCards([...all.slice(start, start + 10), all[start]], known)
      for (const card of batch) known.add(cardKey(card))
      loaded.push(...batch)
    }
    assert.deepEqual(loaded, all)
  }
})

test('文章按固定名称、作者列表按原文链接去重，坏数据不会污染下一次重试', () => {
  const post = { dataset: { postName: 'a' } }
  const authorPost = { dataset: {}, querySelector: () => ({ getAttribute: () => '/archives/a' }) }
  const invalid = { dataset: {}, querySelector: () => null }
  const known = new Set(['a'])
  assert.throws(() => freshCards([authorPost, invalid], known))
  assert.deepEqual(freshCards([post, authorPost, authorPost], known), [authorPost])
  assert.deepEqual([...known], ['a'])
})
