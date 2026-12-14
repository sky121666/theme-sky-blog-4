// 整个序列只开一次首页，验证拖动窗口时 ResizeObserver 真的更新了原来的卡片。
export async function verifyDesktopLayout({ viewport, navigate, evaluate, waitFor, click, press, check, authorUrl }) {
  const read = fn => evaluate('(' + fn + ')()')
  const resize = async (width, height) => {
    await viewport(width, height)
    await read(async () => {
      // 第一帧触发尺寸观察，第二帧应用布局，第三帧读取稳定位置。
      for (let i = 0; i < 3; i++) await new Promise(resolve => requestAnimationFrame(resolve))
    })
  }
  await viewport(1023, 780)
  await navigate('/')
  await waitFor("document.querySelector('#life-feed [data-masonry-laid-out]')", '桌面调宽前的日常视图')
  const start = await evaluate('performance.timeOrigin')
  const sequence = [[1023, 3], [1024, 3], [1280, 4], [1366, 4], [1440, 4], [1536, 5], [1920, 5], [2560, 5], [1024, 3]]
  for (const density of ['balanced', 'compact']) {
    await evaluate(`Object.assign(document.documentElement.dataset, { sidebarDensity: '${density}', feedDensity: '${density}' }); true`)
    for (const [width, columns] of sequence) {
      await resize(width, width === 1024 ? 480 : 780)
      const info = await read(() => {
        const root = document.documentElement
        const sidebar = document.querySelector('.xhs-sidebar')
        const dock = document.querySelector('.mobile-app-dock')
        const header = document.querySelector('.app-header')
        const shell = document.querySelector('.xhs-app-shell').getBoundingClientRect()
        const feed = document.querySelector('#life-feed .masonry').getBoundingClientRect()
        const cards = [...document.querySelectorAll('#life-feed .moment-card')].map(card => card.getBoundingClientRect())
        const nav = innerWidth < 1024
          ? !sidebar.offsetWidth && dock.offsetWidth && header.offsetHeight
          : sidebar.offsetWidth && !dock.offsetWidth && !header.offsetHeight
            && sidebar.scrollWidth <= sidebar.clientWidth + 1
            && [...sidebar.querySelectorAll('.side-nav-item, .side-utility-button')].every(el => el.offsetWidth >= 44 && el.offsetHeight >= 44)
        const valid = cards.every((box, index) => box.left >= feed.left - 1 && box.right <= feed.right + 1
          && box.bottom <= feed.bottom + 2 && cards.slice(0, index).every(other =>
            box.left >= other.right - 1 || box.right <= other.left + 1 || box.top >= other.bottom - 1 || box.bottom <= other.top + 1))
        return {
          columns: new Set(cards.map(box => Math.round(box.left))).size,
          aligned: Math.abs(shell.left + shell.right - root.clientWidth) <= 1 && feed.width <= 1385,
          fits: root.scrollWidth <= root.clientWidth && valid && !!nav,
          width: Math.round(feed.width),
        }
      })
      check(`${density} ${width}px 导航互斥、主体居中、卡片无重叠`, info.columns === columns && info.aligned && info.fits
        && (width !== 1024 || info.width >= 790), JSON.stringify(info))
    }
  }

  await evaluate("window.scrollTo({ top: 300, behavior: 'instant' })")
  await waitFor('scrollY > 0', '下滑日常列表')
  await click('.xhs-side-nav [data-nav=home]')
  await waitFor('scrollY === 0', '当前栏目回顶')
  check('调宽、切密度和点击当前栏目均没有刷新文档', await evaluate('performance.timeOrigin === ' + start))

  await navigate(authorUrl)
  await waitFor("document.querySelector('[data-profile-grid]')?.offsetWidth > 0", '桌面作者影集')
  check('窄桌面头像和分享与图墙齐边，筛选与页签共用一行', await read(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect()
    const tabs = rect('.profile-tabs')
    const filters = rect('.profile-media-filter')
    const grid = rect('.profile-grid')
    return Math.abs(tabs.top - filters.top) < 1 && tabs.right <= filters.left
      && Math.abs(rect('.profile-avatar').left - grid.left) < 1 && Math.abs(rect('.profile-share').right - grid.right) < 1
  }))
  await click('label[for=profile-filter-photo]')
  await click('label[for=profile-tab-posts]')
  check('切到文章后照片筛选退出键盘顺序', await read(() =>
    !document.querySelector('.profile-media-filter').offsetHeight
      && [...document.querySelectorAll('.profile-media-radio')].every(item => !item.getClientRects().length)))
  await click('label[for=profile-tab-album]')
  check('切回影集保留原筛选和可见链接', await read(() =>
    document.querySelector('#profile-filter-photo').checked && !!document.querySelector('.profile-grid img').offsetHeight
      && !document.querySelector('.profile-grid video').offsetHeight))

  await navigate('/archives')
  for (const selector of ['.archive-entry:has(.archive-entry-cover)', '.archive-entry:not(:has(.archive-entry-cover))']) {
    if (!await evaluate(`!!document.querySelector('${selector}')`)) continue
    await click(selector)
    await waitFor(`document.querySelector('.sheet-panel .sheet-content') && !document.querySelector('.sheet-hero')
      && document.querySelector('.sheet-panel').getAnimations().every(animation => animation.playState === 'finished')`, '文章弹层就绪')
    // 短文也要实际验证末尾可达。仅在隔离浏览器给正文加长，不写回任何文章。
    const coveredPost = await read(() => {
      const body = document.querySelector('.sheet-content .prose-xhs')
      body.style.minHeight = '1200px'
      for (let i = 0; i < 42; i++) {
        const p = document.createElement('p')
        p.dataset.readerTest = String(i)
        p.textContent = '换栏后仍能从这段接着读。'.repeat(5)
        body.append(p)
      }
      const marker = document.createElement('div')
      marker.className = 'end-marker'
      marker.style.height = '4px'
      document.querySelector('.sheet-content').append(marker)
      document.querySelector('.sheet-panel [tabindex="0"]').focus({ preventScroll: true })
      return !!document.querySelector('.sheet-media')
    })
    if (coveredPost) {
      await resize(1280, 720)
      for (const [width, index] of [[820, 12], [900, 20], [899, 26], [1024, 30]]) {
        await evaluate(`(async () => {
          const area = document.querySelector('.sheet-panel [tabindex="0"]')
          const text = document.querySelector('[data-reader-test="${index}"]')
          area.scrollTop += text.getBoundingClientRect().top - area.getBoundingClientRect().top
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        })()`)
        await resize(width, 720)
        const delta = await evaluate(`(() => {
          const area = document.querySelector('.sheet-panel [tabindex="0"]')
          const text = document.querySelector('[data-reader-test="${index}"]')
          return Math.abs(text.getBoundingClientRect().top - area.getBoundingClientRect().top)
        })()`)
        check(`带封面文章切到 ${width}px 保留原段落`, delta < 3, String(delta))
      }
    }
    for (const width of [768, 899, 900, 1024, 820]) {
      await resize(width, 480)
      const info = await read(() => {
        const panel = document.querySelector('.sheet-panel')
        const layout = panel.querySelector('.sheet-layout')
        const copy = panel.querySelector('.sheet-content')
        const covered = !!panel.querySelector('.sheet-media')
        const split = covered && innerWidth >= 900
        const region = split ? copy : layout
        const other = split ? layout : copy
        const toolbar = panel.querySelector('.sheet-toolbar')
        const top = toolbar.getBoundingClientRect().top
        region.scrollTop = region.scrollHeight
        const end = panel.querySelector('.end-marker').getBoundingClientRect()
        const box = region.getBoundingClientRect()
        const result = {
          covered,
          single: region.tabIndex === 0 && other.tabIndex === -1 && getComputedStyle(region).overflowY === 'auto'
            && getComputedStyle(other).overflowY !== 'auto',
          reachable: region.scrollTop > 0 && end.bottom <= box.bottom + 1 && end.top >= box.top - 1,
          fixed: top >= 0 && Math.abs(top - toolbar.getBoundingClientRect().top) < 1 && box.bottom <= innerHeight,
          fits: copy.scrollWidth <= copy.clientWidth + 1 && (!split || (copy.offsetWidth >= 340 && copy.offsetWidth <= 380)),
        }
        region.scrollTop = 0
        return result
      })
      check(`${width}×480 ${info.covered ? '带封面' : '无封面'}正文末尾可读、单滚动区、工具条可达`,
        info.single && info.reachable && info.fixed && info.fits, JSON.stringify(info))
    }
    await press('Escape', 'Escape', 27)
    await waitFor("!document.querySelector('.sheet-panel') && document.activeElement.matches('.archive-entry')", '关闭文章恢复归档焦点')
  }
}
