// 用真实触点验证底栏。已收起时透明区域必须由下面的内容收到点击。
export async function verifyMobileNavigation({ send, evaluate, navigate, viewport, click, press, waitFor, delay, check, authorUrl }) {
  const read = fn => evaluate('(' + fn + ')()')
  const dock = '.mobile-app-dock'
  const tap = async selector => {
    const point = await evaluate(`(() => {
      const element = document.querySelector('${selector}')
      const rect = element.getBoundingClientRect()
      const x = rect.left + rect.width / 2
      const y = rect.top + rect.height / 2
      return element.contains(document.elementFromPoint(x, y)) ? { x, y } : null
    })()`)
    if (!point) throw new Error('触点被遮挡 ' + selector)
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await delay(60)
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await viewport(390, 844)
  await navigate('/')
  const origin = await evaluate('performance.timeOrigin')
  check('首页两个计数分别对应列表和有照片或视频的封面', await read(() =>
    Number(document.querySelector('[data-view=daily] [data-view-count]').textContent) === document.querySelectorAll('#life-feed [data-moment-card]').length
    && Number(document.querySelector('[data-view=album] [data-view-count]').textContent) === document.querySelectorAll('#life-feed .moment-cover > :is(img, video)').length))
  check('手机底栏触点至少 44px，底边与左右留出安全距离', await read(() => {
    const nav = document.querySelector('.mobile-app-dock')
    const rect = nav.getBoundingClientRect()
    return rect.left >= 12 && rect.right <= innerWidth - 12 && rect.bottom <= innerHeight - 12
      && [...nav.querySelectorAll('a')].every(item => {
        const box = item.getBoundingClientRect()
        return box.width >= 44 && box.height >= 44
          && item.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
      })
  }))
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  try {
    await evaluate('scrollTo({ top: 170, behavior: "instant" })')
    await waitFor("document.querySelector('.mobile-app-dock.is-folded')", '下滑收起导航')
    await delay(350)
    const before = await evaluate('scrollY')
    check('收起项居中，左右露出的照片可直接触摸', await read(() => {
      const rect = document.querySelector('.mobile-dock-expand').getBoundingClientRect()
      return Math.abs((rect.left + rect.right - innerWidth) / 2) <= 1 && rect.height >= 44
        && [36, innerWidth - 36].every(x => !document.elementFromPoint(x, rect.top + 20).closest('.mobile-app-dock'))
    }))
    await tap('.mobile-dock-expand')
    await delay(350)
    check('点收起项只展开，原阅读位置不动', await evaluate(`scrollY === ${before} && !document.querySelector('.mobile-app-dock.is-folded')`))
    await evaluate('scrollBy({ top: 60, behavior: "instant" })')
    await waitFor("document.querySelector('.mobile-app-dock.is-folded')", '再次下滑收起底栏')
    const foldedY = await evaluate('scrollY')
    await press('Enter', 'Enter', 13)
    await delay(350)
    check('触摸展开再收起，回车不误触透明链接', await evaluate('scrollY === ' + foldedY) && await read(() => {
      const dock = document.querySelector('.mobile-app-dock')
      const trigger = dock.querySelector('.mobile-dock-expand')
      return trigger.tabIndex === 0 && trigger.getAttribute('aria-expanded') === 'false'
        && [...dock.querySelectorAll('a')].every(link => link.inert && document.activeElement !== link)
    }))
    await evaluate("document.querySelector('.mobile-dock-expand').focus({ preventScroll: true })")
    await press('Enter', 'Enter', 13)
    await delay(350)
    check('键盘展开底栏后焦点移交给当前栏目', await read(() =>
      document.activeElement.matches('.mobile-app-dock a[aria-current]') && !document.activeElement.inert
      && document.querySelector('.mobile-dock-expand').tabIndex === -1))
    await tap(dock + ' [data-nav=home]')
    await waitFor('scrollY === 0', '当前页再点回顶')
    await tap(dock + ' [data-nav=archives]')
    await waitFor("document.querySelector('.archive-page') && document.querySelector('.mobile-app-dock [data-nav=archives][aria-current]')", '手机底栏切至文章')
    check('底栏换页只移动一个选中块，保持同一文档', await evaluate(`performance.timeOrigin === ${origin}
      && document.querySelectorAll('.mobile-app-dock [aria-current]').length === 1`))
  } finally {
    await send('Emulation.setTouchEmulationEnabled', { enabled: false })
  }

  check('归档柱高、篇数和位置取自已加载的发文日期，单日不画图', await read(() => {
    const chart = document.querySelector('[data-archive-chart]')
    const entries = [...document.querySelectorAll('.archive-entry')]
    const dates = [...new Set(entries.map(entry => entry.querySelector('time').dataset.archiveDate))]
    if (!chart || !dates.every(Boolean)) return false
    if (dates.length < 2) return chart.hidden
    const bars = [...chart.querySelectorAll('a')]
    const groups = dates.map(date => entries.filter(item => item.querySelector('time').dataset.archiveDate === date))
    const peak = Math.max(...groups.map(group => group.length))
    return !chart.hidden && bars.length === dates.length && bars.every((bar, i) =>
      bar.hash === '#' + groups[i][0].id && bar.offsetWidth >= 44 && bar.offsetHeight >= 44
      && Number(bar.querySelector('b').textContent) === groups[i].length
      && Number(bar.style.getPropertyValue('--bar')) === groups[i].length / peak)
  }))
  if (await evaluate("!!document.querySelector('.ac-bar')")) {
    const id = await evaluate("document.querySelector('.ac-bar:last-child').hash.slice(1)")
    await click(`.ac-bar[href="#${id}"]`)
    check('点日期将焦点交给当日第一篇，未误开文章详情', await evaluate(`document.activeElement.id === ${JSON.stringify(id)} && !document.querySelector('[role=dialog]')`))
    await delay(650)
    if (await evaluate("!!document.querySelector('.mobile-app-dock.is-folded')")) {
      await click('.mobile-dock-expand')
      await delay(350)
    }
    await click('.mobile-app-dock [data-nav=home]')
    await waitFor("document.querySelector('#life-feed') && !document.documentElement.classList.contains('is-pjax-loading')", '从归档回到首页')
    await evaluate('history.back(); true')
    await waitFor("document.querySelector('.ac-bar[aria-current=location]') && !document.documentElement.classList.contains('is-pjax-loading')", '返回归档')
    const visibleDate = await read(() => {
      const current = document.querySelector('.ac-bar[aria-current=location]')
      if (!current) return null
      const bar = current.getBoundingClientRect()
      const track = current.parentElement.getBoundingClientRect()
      return bar.left >= track.left - 1 && bar.right <= track.right + 1 ? current.hash.slice(1) : null
    })
    check('跨页后退恢复同一天，选中柱回到可见范围', visibleDate === id)
  }

  await viewport(320, 720)
  await navigate(authorUrl)
  const longBio = await evaluate("!!document.querySelector('.profile-bio-toggle:not([hidden])')")
  if (longBio) await click('.profile-bio-toggle')
  check('作者页无误选的导航项，照片和视频数对应实际封面', await read(() => {
    const tiles = document.querySelectorAll('.profile-tile')
    const photos = document.querySelectorAll('.profile-tile > img').length
    const videos = document.querySelectorAll('.profile-tile > video').length
    const counts = [...document.querySelectorAll('.profile-media-count')].map(item => Number(item.textContent))
    const angle = parseFloat(document.querySelector('.profile-media-ring').style.getPropertyValue('--pf-photo-deg'))
    return !document.querySelector('.mobile-app-dock [aria-current]') && photos && videos
      && Math.abs(angle - photos / tiles.length * 360) < 0.01
      && counts.join() === [tiles.length, photos, videos].join()
      && [...document.querySelectorAll('.profile-media-opt')].every(item => item.offsetHeight >= 44 && item.scrollWidth <= item.clientWidth + 1)
  }))
  await click('label[for=profile-filter-photo]')
  check('照片筛选移除视频触点，保留原链接', await read(() =>
    [...document.querySelectorAll('.profile-tile')].every(tile => Boolean(tile.offsetHeight) === Boolean(tile.querySelector('img')))))
  await press('ArrowRight', 'ArrowRight', 39)
  check('键盘切到视频后只显示视频，焦点跟随', await read(() =>
    document.activeElement.id === 'profile-filter-video' && [...document.querySelectorAll('.profile-tile')]
      .every(tile => Boolean(tile.offsetHeight) === Boolean(tile.querySelector('video')))))
  const profileOrigin = await evaluate('performance.timeOrigin')
  await click('.mobile-app-dock [data-nav=home]')
  await waitFor("document.querySelector('#life-feed') && !document.documentElement.classList.contains('is-pjax-loading')", '离开筛选页')
  await evaluate('history.back(); true')
  await waitFor("document.querySelector('#profile-filter-video')", '后退返回作者页')
  check('从首页后退保留这次选中的视频筛选', await evaluate(`performance.timeOrigin === ${profileOrigin}
    && document.querySelector('#profile-filter-video').checked && !document.querySelector('.profile-tile img').offsetHeight`))
  if (longBio) check('同一历史记录恢复长简介与展开按钮状态', await read(() =>
    !!document.querySelector('.profile-bio--open') && !!document.querySelector('.profile-bio-toggle[aria-expanded=true]')))
  await click('label[for=profile-filter-all]')
  check('恢复全部后没有丢图或横向溢出', await read(() =>
    document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.profile-tile')].every(tile => tile.offsetHeight)))
  await viewport(1280, 850)
  check('桌面只留侧栏，不重复放置底栏', await read(() =>
    document.querySelector('.xhs-sidebar').offsetWidth && !document.querySelector('.mobile-app-dock').offsetWidth))
}
