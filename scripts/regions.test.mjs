import assert from 'node:assert/strict'
import test from 'node:test'
import { containersFor } from '../src/js/regions.js'

// 用同一组数据构造独立的两份文档，确保复用判断不依赖节点引用或单纯的路径前缀。
function page(key, { title = '旅行', lang = 'zh', media = [], tags, total = true } = {}) {
  const heading = { title, isEqualNode(other) { return this.title === other?.title } }
  const nodes = {
    '#page-root [data-page-list]': key && { dataset: { pageList: key }, previousElementSibling: heading },
    '.profile-heading': { textContent: title },
    '.archive-heading .archive-total': total && {},
    '.channel-track': tags && {
      querySelectorAll: () => tags.map(tag => ({ textContent: tag, getAttribute: () => '/moments?tag=' + tag })),
    },
  }
  return {
    documentElement: { lang },
    querySelector: selector => nodes[selector],
    querySelectorAll: selector => selector === '.profile-tile' ? media.map(src => ({
      getAttribute: () => '/moments/one',
      dataset: { mediaType: 'PHOTO' },
      firstElementChild: { getAttribute: () => src },
      querySelector: () => null,
    })) : [],
  }
}

test('同名的不同话题、变更的标题和语言均使用新主区', () => {
  for (const key of ['tag:a', 'category:a']) {
    const current = page(key)
    assert.equal(containersFor(current, page(key))?.length, 1)
    for (const other of [page(), page('tag:b'), page(key, { title: '新标题' }), page(key, { lang: 'en' })]) {
      assert.equal(containersFor(current, other), undefined)
    }
  }
  assert.equal(containersFor(page('tag:a'), page('category:a')), undefined)
})

test('作者、媒体或可见性改变时不保留旧影集', () => {
  const current = page('author:a', { media: ['a.png'] })
  assert.equal(containersFor(current, page('author:a', { media: ['a.png'] }))?.length, 1)
  assert.equal(containersFor(current, page('author:b', { media: ['a.png'] })), undefined)
  assert.equal(containersFor(current, page('author:a', { media: ['b.png'] })), undefined)
  assert.equal(containersFor(current, page('author:a')), undefined)
})

test('瞬间仅在两页标签列表与顺序一致时保留筛选栏', () => {
  const current = page('moments', { tags: ['全部', '山', '水'] })
  assert.equal(containersFor(current, page('moments', { tags: ['全部', '山', '水'] }))?.length, 1)
  for (const tags of [undefined, ['全部', '水', '山'], ['全部', '山']]) {
    assert.equal(containersFor(current, page('moments', { tags })), undefined)
  }
})

test('归档同步更新数量和图表，缺少统计节点时整体替换', () => {
  assert.deepEqual(containersFor(page('archives'), page('archives')), ['#page-root [data-page-list]', '.archive-heading .archive-total'])
  assert.equal(containersFor(page('archives'), page('archives', { total: false })), undefined)
})
