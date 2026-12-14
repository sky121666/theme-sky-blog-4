// 独立运行。只滚动到分页入口附近，绝不点击加载、点赞或详情。
export async function verifyLongLists({ evaluate, navigate, viewport, waitFor, delay, check }) {
  const read = (fn) => evaluate(`(${fn})()`)
  const original = await read(() => [innerWidth, innerHeight])
  await viewport(390, 760)
  try {
    await navigate('/moments')
    await waitFor(`document.querySelector('.moment-feed [data-masonry-laid-out]')
      && document.querySelector('.moment-feed [data-feed-next][data-feed-load-more]')`, '瞬间瀑布流与自动续页就绪')
    await read(async () => {
      const grid = document.querySelector('.moment-feed [data-masonry]')
      const next = document.querySelector('.moment-feed [data-feed-next]')
      const nodes = () => [...grid.querySelectorAll(':scope > [data-moment-card]')]
      const first = nodes()
      if (first.length !== 10) throw new Error(`长列表需要首批 10 条瞬间，实际 ${first.length} 条`)
      const expected = first.map(card => card.dataset.momentUrl)
      const prefix = '__local_long_list_' + crypto.randomUUID()
      const pages = [next.href]
      for (let page = 3; page <= 30; page++) {
        pages.push(new URL(`/moments/page/${page}?${prefix}`, location.href).href)
      }

      // 在惰性模板内克隆，清掉媒体和已挂载的布局状态后才序列化。
      const template = document.createElement('template')
      template.innerHTML = (first.find(card => card.matches('.moment-card--text')) || first[0]).outerHTML
      const sample = template.content.firstElementChild
      sample.removeAttribute('style')
      delete sample.dataset.masonryColumn
      sample.querySelectorAll('.moment-cover, .moment-card-copy, .moment-card-tags, img, video, audio, [data-upvote]').forEach(el => el.remove())
      const body = sample.querySelector('.moment-card-body')
      body.insertAdjacentHTML('afterbegin', '<div class="moment-card-copy prose-xhs" data-moment-content-source data-moment-tag-source></div>')
      if (!body.querySelector('.card-read-more')) {
        body.querySelector('.moment-card-copy').insertAdjacentHTML('afterend', '<a class="card-read-more" data-open-moment>阅读全文</a>')
      }
      body.querySelector('.moment-card-meta').insertAdjacentHTML('beforebegin',
        '<div class="moment-card-tags"><a data-pjax></a></div>')
      function makeCard(index) {
        const card = sample.cloneNode(true)
        const url = '/moments/' + prefix + '-' + index
        card.dataset.momentUrl = url
        card.classList.add('moment-card--text')
        card.querySelectorAll('[data-open-moment]').forEach(link => link.setAttribute('href', url))
        card.querySelector('.moment-card-copy').textContent = index + ' ' + '长列表换栏与连续阅读。'.repeat(index % 3 ? 2 : 64)
        const tag = card.querySelector('.moment-card-tags a')
        const name = 'LongTag'.repeat(index % 2 ? 6 : 1) + index
        tag.textContent = '#' + name
        tag.setAttribute('href', '/moments?tag=' + name)
        return card.outerHTML
      }

      // 首批懒加载封面可能改变比例。先让已有图片完成布局，再取相对瀑布流的布局坐标，排除悬停位移。
      await document.fonts.ready
      for (const image of grid.querySelectorAll('.moment-cover img')) image.loading = 'eager'
      const originalFetch = window.fetch
      const probe = window.longListProbe = {
        grid, next, first, nodes, expected, calls: 0,
        restore() { window.fetch = originalFetch },
        rects: () => first.map(card => [card.offsetLeft, card.offsetTop]),
      }
      window.fetch = async function (input, init) {
        const href = new URL(input.url || input, location.href).href
        const batch = pages.indexOf(href)
        if (batch < 0 || (init?.method || input.method || 'GET') !== 'GET') {
          return originalFetch.call(this, input, init)
        }
        if (batch !== probe.calls++) throw new Error('续页重复或乱序')
        const cards = Array.from({ length: 10 }, (_, i) => makeCard(11 + batch * 10 + i)).join('')
        const more = pages[batch + 1] ? `<nav data-feed-pagination><a data-feed-next href="${pages[batch + 1]}">下一页</a></nav>` : ''
        return new Response(`<main id="page-root"><section class="home-feed moment-feed" data-page-list="moments">
          <div class="masonry moment-masonry" data-masonry>${cards}</div>${more}</section></main>`,
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
      }
      for (let i = 11; i <= 300; i++) expected.push('/moments/' + prefix + '-' + i)
    })
    await waitFor(`[...longListProbe.grid.querySelectorAll('.moment-cover img')].every(img => img.complete)
      && longListProbe.first.every(card => card.getAnimations().every(a => a.playState === 'finished'))`,
    '首批封面与入场动画稳定')
    await delay(100)
    await read(() => {
      const p = longListProbe
      p.start = performance.now()
      p.initial = p.rects()
    })
    for (let count = 20; count <= 300; count += 10) {
      await read(() => {
        const { next } = longListProbe
        scrollBy({ top: next.getBoundingClientRect().top - innerHeight - 200, behavior: 'instant' })
      })
      await waitFor(`longListProbe.nodes().length >= ${count} && !longListProbe.next.hasAttribute('aria-busy')
        && longListProbe.nodes()[${count - 1}].hasAttribute('data-masonry-column')`, `滚动自动追加至 ${count} 条`)
      const error = await read(() => {
        const p = longListProbe
        const cards = p.nodes()
        const positions = p.rects()
        if (p.first.some((card, i) => cards[i] !== card || positions[i].some((v, j) => Math.abs(v - p.initial[i][j]) > 1))) return '首批节点或位置变化'
        if (cards.some((card, i) => card.dataset.momentUrl !== p.expected[i])) return '瞬间标识缺失、重复或乱序'
      })
      if (error) throw new Error(`${count} 条时${error}`)
    }
    const result = await read(() => {
      const p = longListProbe
      return {
        elapsed: Math.round(performance.now() - p.start),
        complete: p.calls === 29 && p.nodes().length === 300 && new Set(p.expected).size === 300,
        idle: !p.next.isConnected && !p.next.hasAttribute('aria-busy') && !p.next.hasAttribute('aria-disabled')
          && !document.querySelector('.moment-feed [data-feed-next], .moment-feed [aria-busy=true]'),
      }
    })
    check('29 次自动续页共 300 条，顺序唯一且首批节点和位置稳定', result.complete, `含滚动与轮询共 ${result.elapsed} ms`)
    check('末页移除入口并解除忙碌和禁用状态', result.idle)

    for (const width of [390, 1440, 768]) {
      await viewport(width, 760)
      await waitFor(`(() => {
        const { grid, nodes } = longListProbe
        const columns = Number(getComputedStyle(grid).getPropertyValue('--masonry-columns'))
        return columns >= ${width === 390 ? 2 : 3} && new Set(nodes().map(card => card.offsetLeft)).size === columns
      })()`, `${width}px 换栏完成`)
      await read(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
      await delay(100)
      const layout = await read(() => {
        const { nodes, grid } = longListProbe
        const cards = nodes()
        const boxes = cards.map(card => card.getBoundingClientRect())
        const bounds = grid.getBoundingClientRect()
        const bottom = Math.max(...boxes.map(box => box.bottom))
        const last = boxes.findIndex(box => box.bottom === bottom)
        const hit = last >= 0 && document.elementFromPoint(boxes[last].left + boxes[last].width / 2, bottom - 16)
        const invalid = boxes.findIndex((a, i) => !a.width || !a.height || a.left < bounds.left - 1 || a.right > bounds.right + 1
          || boxes.some((b, j) => j < i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1))
        return {
          valid: boxes.length === 300 && invalid < 0 && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
          reachable: Boolean(hit && cards[last].contains(hit)) && bottom <= innerHeight + 1 && bottom > 0 && bottom <= bounds.bottom + 1,
          invalid, bottom,
        }
      })
      check(`${width}px 多列无重叠和横向溢出`, layout.valid, layout.invalid < 0 ? '' : `异常卡片序号 ${layout.invalid + 1}`)
      check(`${width}px 滚到底可见最深一列的末尾`, layout.reachable, `底边 ${Math.round(layout.bottom)}px`)
    }
  } finally {
    // 清空当前记录，防止 pagehide 又将合成分页写回。重开原页以丢弃组件内部的分页与观察器。
    const installed = await read(() => {
      if (!window.longListProbe) return false
      longListProbe.next.remove()
      longListProbe.restore()
      history.replaceState(null, '')
      return true
    })
    try {
      if (installed) {
        await navigate('/moments')
        await waitFor("!window.longListProbe && document.readyState === 'complete'", '恢复原始瞬间文档')
      }
    } finally {
      await viewport(...original)
    }
  }
}
