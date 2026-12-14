// 每次直达后在当前文档保存节点引用。整页刷新会丢失探针，无法冒充区域更新。
export async function verifyNavigation({ evaluate, navigate, viewport, click, waitFor, check }) {
  const read = (fn) => evaluate(`(${fn})()`)
  async function open(path, fixed, items) {
    await navigate(path)
    await evaluate(`(() => {
      const probe = window.navProbe = {
        url: location.href, visits: 0,
        fixed: document.querySelector(${JSON.stringify(fixed)}),
        nodes: (root = document) => [...root.querySelectorAll(${JSON.stringify(items)})],
        items: root => probe.nodes(root).map(el => el.href ? new URL(el.getAttribute('href'), location.href).href : el.dataset.momentUrl),
      }
      probe.first = probe.items()
      if (!probe.fixed || !probe.first.length) throw new Error('缺少区域或列表样本：' + location.pathname)
      document.addEventListener('swup:visit:end', () => probe.visits++)
    })()`)
  }

  async function visit(label, selector) {
    const url = selector ? await evaluate(`document.querySelector(${JSON.stringify(selector)})?.href`) : await evaluate('navProbe.url')
    if (!url) throw new Error(`${label}缺少链接：${selector}`)
    const next = await evaluate('navProbe.visits + 1')
    if (selector) await click(selector)
    else await evaluate('history.back()')
    await waitFor(`window.navProbe?.visits === ${next} && location.href === ${JSON.stringify(url)}
      && !document.documentElement.classList.contains('is-pjax-loading')`, label, 12000)
  }

  const changed = () => navProbe.items().length > 0 && navProbe.items().every(url => !navProbe.first.includes(url))
  const restored = () => JSON.stringify(navProbe.items()) === JSON.stringify(navProbe.first)
  const allSelected = () => document.querySelectorAll('.channel-track [aria-current]').length === 1
    && document.querySelector('.channel-tab:first-child.channel-tab--active[aria-current=page]')?.href === navProbe.url

  await viewport(320, 720)
  await open('/moments', '.channel-track', '.moment-feed [data-moment-card]')
  await read(() => {
    navProbe.feed = document.querySelector('.moment-feed')
    document.addEventListener('click', event => { navProbe.click = event }, { capture: true, once: true })
  })
  await click('.channel-track .channel-tab:first-child')
  check('直达瞬间后点击当前全部拦截原生跳转且不更新列表', await read(() =>
    window.navProbe?.click?.defaultPrevented && !navProbe.visits && location.href === navProbe.url
    && navProbe.feed === document.querySelector('.moment-feed') && !document.documentElement.classList.contains('is-pjax-loading'))
    && await read(allSelected))

  // click 会自动居中目标，在事件捕获阶段记录用户点击时的真实位置。
  await read(() => {
    navProbe.fixed.addEventListener('click', () => { navProbe.left = navProbe.fixed.scrollLeft }, { capture: true, once: true })
  })
  await visit('切换末尾标签', '.channel-track .channel-tab:last-child')
  const sameTrack = () => navProbe.fixed === document.querySelector('.channel-track')
    && navProbe.left > 1 && Math.abs(navProbe.fixed.scrollLeft - navProbe.left) <= 1
  check('标签切换保留轨道和横向位置，更新选中项及列表', await read(sameTrack) && await read(() =>
    navProbe.fixed.querySelectorAll('[aria-current]').length === 1
    && document.activeElement === navProbe.fixed.querySelector('.channel-tab--active[aria-current=page]')
    && document.activeElement.href === location.href
    && navProbe.items().length > 0) && !await read(restored))
  await evaluate("document.querySelector('.channel-track').scrollTo({ left: 0, behavior: 'instant' })")
  await waitFor("document.querySelector('.channel-track').scrollLeft === 0", '后退前移开轨道')
  await visit('标签后退')
  check('后退恢复全部瞬间及原横向位置', await read(sameTrack) && await read(allSelected) && await read(restored))
  await evaluate('history.forward()')
  await waitFor("navProbe.visits === 3 && navProbe.fixed.lastElementChild.hasAttribute('aria-current')", '标签前进')
  check('浏览器前进恢复该记录最后的横向位置', await read(() => navProbe.fixed.scrollLeft === 0))
  await visit('重新返回全部')

  // 使用真实响应核对追加顺序和末页，避免依赖测试站的固定条数。
  const more = '[data-feed-pagination] a[data-feed-next][data-feed-load-more]'
  async function watchFeed(failFirst) {
    await waitFor(`document.querySelector('${more}') !== null`, '增强下一页链接')
    await evaluate(`(() => {
      const probe = navProbe
      const original = window.fetch
      probe.restore = () => { window.fetch = original }
      probe.next = document.querySelector('${more}')
      probe.page = probe.next.href
      probe.length = history.length
      probe.visitsBefore = probe.visits
      probe.original = probe.nodes()
      probe.requests = []
      window.fetch = async (input, options) => {
        if (new URL(input.url || input, location.href).href !== probe.page) return original(input, options)
        probe.requests.push({ busy: probe.next.ariaBusy === 'true', y: scrollY,
          gap: probe.next.getBoundingClientRect().top - innerHeight })
        if (${failFirst} && probe.requests.length === 1) throw new TypeError('临时网络中断')
        const response = await original(input, options)
        const page = new DOMParser().parseFromString(await response.clone().text(), 'text/html')
        probe.extra = probe.items(page)
        return response
      }
    })()`)
  }

  const inPlace = () => location.href === navProbe.url && history.length === navProbe.length
    && navProbe.visits === navProbe.visitsBefore && navProbe.original.every((node, i) => node === navProbe.nodes()[i])
  const saved = () => Array.isArray(history.state?.feedPages) && history.state.feedPages.length === 1
    && history.state.feedPages[0] === navProbe.page
  const complete = () => navProbe.extra?.length > 0 && !document.querySelector('[data-feed-next]')
    && JSON.stringify(navProbe.items()) === JSON.stringify([...navProbe.first, ...navProbe.extra])
  const approach = (gap = 320) => evaluate(`(() => {
    if (!navProbe.next.isConnected) return
    const top = scrollY + navProbe.next.getBoundingClientRect().top - innerHeight - ${gap}
    scrollTo({ top, behavior: 'instant' })
  })()`)
  async function checkAppend(label, attempts) {
    await waitFor('navProbe.items().length > navProbe.first.length', label)
    check(label + '保留原节点、滚动位置、地址和历史长度', await read(inPlace) && await read(() =>
      Math.abs(scrollY - navProbe.requests.at(-1).y) <= 2))
    check(label + '请求期间标忙，按响应顺序追加并记录末页 URL', await read(complete) && await read(saved)
      && await evaluate(`navProbe.requests.length === ${attempts} && navProbe.requests.every(r => r.busy)`))
  }

  await watchFeed(true)
  try {
    await approach()
    await waitFor("navProbe.requests.length && !navProbe.next.hasAttribute('aria-busy')", '瞬间自动加载失败解除忙碌')
    // 离开再进入观察范围，确认失败后仍需显式点击。
    await evaluate("scrollTo({ top: 0, behavior: 'instant' })")
    await read(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))
    await approach()
    await evaluate('new Promise(resolve => setTimeout(resolve, 500))')
    check('瞬间在视口下方预加载，失败后保留原链接且不自动重试', await read(inPlace) && await read(restored)
      && await read(() => navProbe.requests.length === 1 && navProbe.requests[0].gap > 0
        && navProbe.requests[0].gap <= 420 && navProbe.next.isConnected && navProbe.next.href === navProbe.page
        && !navProbe.next.hasAttribute('aria-busy') && !history.state?.feedPages?.length))
    await click(more)
    await checkAppend('瞬间点击原链接重试', 2)
    check('瞬间追加后仍选中全部且保留标签轨道', await read(allSelected) && await read(sameTrack))
  } finally {
    await evaluate('window.navProbe?.restore()')
  }

  // 从追加部分离开，记录 CDP 居中点击后的实际位置。
  await read(() => {
    const link = navProbe.nodes().slice(navProbe.first.length).reverse()
      .map(card => card.querySelector('a[data-author-link][data-pjax]')).find(Boolean)
    if (!link) throw new Error('追加瞬间缺少站内作者链接')
    link.dataset.navProbe = 'author'
    link.addEventListener('click', () => {
      navProbe.departure = scrollY
      navProbe.layout = navProbe.nodes().map(card => [card.offsetLeft, card.offsetTop])
      navProbe.focus = link.closest('[data-moment-card]').dataset.momentUrl
    }, { once: true })
  })
  await visit('从追加瞬间访问作者', 'a[data-nav-probe=author]')
  await visit('返回追加后的瞬间')
  check('返回瞬间恢复追加内容、分页记录和离开位置', await read(complete) && await read(saved)
    && await read(() => navProbe.departure > 0 && Math.abs(scrollY - navProbe.departure) <= 3))
  check('后退保留卡片列位和原作者入口的键盘焦点', await read(() =>
    document.activeElement.closest('[data-moment-card]')?.dataset.momentUrl === navProbe.focus
    && navProbe.nodes().every((card, i) => card.offsetLeft === navProbe.layout[i][0] && Math.abs(card.offsetTop - navProbe.layout[i][1]) <= 1)))

  const archiveGroups = () => {
    const entries = navProbe.nodes()
    const years = new Set()
    const months = new Set()
    for (const entry of entries) {
      if (!entry.matches('.archive-years > .archive-year > .archive-months > .archive-month > .archive-list > a.archive-entry')) return false
      const date = entry.querySelector('time')?.dataset.archiveDate
      if (!date) return false
      const year = entry.closest('.archive-year').querySelector('.archive-year-label')?.textContent.trim()
      const month = entry.closest('.archive-month').querySelector('.archive-month-label')?.textContent.trim().match(/\d+$/)?.[0]
      if (year !== date.slice(0, 4) || Number(month) !== Number(date.slice(5, 7))) return false
      years.add(year)
      months.add(date.slice(0, 7))
    }
    return document.querySelectorAll('.archive-years').length === 1
      && document.querySelectorAll('.archive-year').length === years.size
      && document.querySelectorAll('.archive-month').length === months.size
  }
  const chartMatches = () => {
    const entries = [...document.querySelectorAll('.archive-entry')]
    if (!entries.length || entries.some(entry => !entry.querySelector('time')?.dataset.archiveDate)) return false
    if (entries.some(entry => !entry.id || document.querySelectorAll('#' + CSS.escape(entry.id)).length !== 1)) return false
    const days = Object.values(Object.groupBy(entries, entry => entry.querySelector('time').dataset.archiveDate))
    const chart = document.querySelector('[data-archive-chart]')
    const bars = [...chart.querySelectorAll('.ac-bar')]
    const size = document.querySelector('[data-archive-size]')
    if (Number(size?.querySelector('b')?.textContent) !== entries.length) return false
    const loaded = entries.length / Number(size.dataset.archiveSize)
    const ratio = getComputedStyle(size.closest('header')).getPropertyValue('--loaded')
    if (size.hidden !== (loaded >= 1) || (size.hidden ? ratio !== '' : Number(ratio) !== loaded)) return false
    if (days.length < 2) return chart.hidden && !bars.length
    const peak = Math.max(...days.map(day => day.length))
    return !chart.hidden && bars.length === days.length && bars.every((bar, i) =>
      bar.href === new URL('#' + days[i][0].id, location.href).href && Number(bar.querySelector('b').textContent) === days[i].length
      && Number(bar.style.getPropertyValue('--bar')) === days[i].length / peak)
  }
  await open('/archives', '.archive-title', '.archive-entry')
  check('归档首页篇数、日期柱和锚点匹配列表，单日隐藏图表', await read(chartMatches))
  await watchFeed(false)
  try {
    await approach(440)
    await read(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))
    check('归档下一页在预加载范围外不请求', await read(() => !navProbe.requests.length && navProbe.next.getBoundingClientRect().top - innerHeight > 420))
    await approach(400)
    await checkAppend('归档自动追加', 1)
    check('归档在视口下方约 420px 自动续页并保留标题', await read(() =>
      navProbe.fixed === document.querySelector('.archive-title')
      && navProbe.requests[0].gap >= 380 && navProbe.requests[0].gap <= 420))
    check('归档跨页按日期归入唯一的年份和月份', await read(archiveGroups))
    check('归档追加后篇数、唯一锚点和每日柱图匹配完整列表', await read(chartMatches))
  } finally {
    await evaluate('window.navProbe?.restore()')
  }

  // 自动续页会移除末页入口，改从第二页的上一页链接验证 Swup 重试。
  await open('/archives/page/2', '.archive-title', '.archive-entry')
  await read(() => {
    const original = window.fetch
    navProbe.attempts = 0
    navProbe.restore = () => { window.fetch = original }
    const previous = document.querySelector('.archive-pagination a[data-feed-previous]')
    window.fetch = (url, options) => {
      if (new URL(url, location.href).href === previous.href && !navProbe.attempts++) {
        navProbe.pending = previous.ariaBusy === 'true' && navProbe.items().length === navProbe.first.length
        return Promise.reject(new TypeError('临时网络中断'))
      }
      return original(url, options)
    }
  })
  try {
    await visit('归档翻页', '.archive-pagination a[data-feed-previous]')
  } finally {
    await evaluate('window.navProbe?.restore()')
  }
  check('翻页等待时保留旧列表，网络中断只重试一次', await read(() =>
    navProbe.pending && navProbe.attempts === 2 && !document.querySelector('[data-pjax][aria-busy=true]')))
  check('归档换页保留标题并替换文章', await read(() => navProbe.fixed === document.querySelector('.archive-title')) && await read(changed))
  check('归档换页后按新列表重算篇数和图表', await read(chartMatches))

  // 回退导航的 URL 已经是目标页。即使两次 GET 都失败，也不能再多退一条记录。
  const origin = await evaluate('performance.timeOrigin')
  const previousUrl = await evaluate('navProbe.url')
  await read(() => {
    const original = window.fetch
    window.fetch = (url, options) => new URL(url, location.href).href === navProbe.url
      ? Promise.reject(new TypeError('持续网络中断'))
      : original(url, options)
    history.back()
  })
  await waitFor(`performance.timeOrigin !== ${origin} && location.pathname === '/archives/page/2'
    && document.querySelector('.archive-title')`, '后退请求失败时重新打开上一页')
  check('持续失败只回到预期的上一页', await evaluate('location.href') === previousUrl
    && await read(() => !!document.querySelector('.archive-entry') && !window.navProbe))

  await navigate('/')
  const author = await read(() => document.querySelector('[data-moment-card] a[data-author-link][data-pjax]')?.pathname)
  if (!author) throw new Error('首页缺少作者链接')
  await open(author, '.profile-header', '[data-profile-posts] a[data-open-post]')
  await waitFor("document.querySelector('.profile-bio-toggle:not([hidden])')?.offsetHeight > 0", `${author} 需要可展开的长简介`)
  await click('.profile-bio-toggle')
  await click('label[for=profile-filter-photo]')
  const profile = () => !!document.querySelector('.profile-header .profile-bio--open')
    && !!document.querySelector('.profile-header .profile-bio-toggle[aria-expanded=true]')
    && document.querySelector('#profile-filter-photo')?.checked && document.querySelector('#profile-tab-posts')?.checked
    && document.querySelector('[data-profile-posts] a[data-open-post]')?.offsetHeight > 0
  await watchFeed(false)
  try {
    await evaluate("scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })")
    await evaluate('new Promise(resolve => setTimeout(resolve, 350))')
    check('影集滚到底时隐藏的文章不自动加载', await read(() =>
      document.querySelector('#profile-tab-album')?.checked && !navProbe.next.offsetHeight && !navProbe.requests.length))
    await click('label[for=profile-tab-posts]')
    await waitFor(`(${profile})()`, '展开简介、选中照片筛选并切到文章')
    await approach()
    await checkAppend('作者文章自动追加', 1)
    check('追加保留作者资料头、展开简介、筛选及文章页签', await read(profile)
      && await read(() => navProbe.fixed === document.querySelector('.profile-header')))
  } finally {
    await evaluate('window.navProbe?.restore()')
  }

  await read(() => {
    scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
    navProbe.departure = scrollY
  })
  await waitFor("document.querySelector('.mobile-app-dock:not(.switching)')", '作者页底栏稳定')
  if (await evaluate("!!document.querySelector('.mobile-app-dock.is-folded')")) {
    await click('.mobile-dock-expand')
    await waitFor("document.querySelector('.mobile-app-dock:not(.switching):not(.is-folded)')", '展开底栏')
  }
  await visit('从作者文章进入首页', '.mobile-app-dock a[data-nav=home][data-pjax]')
  await visit('返回作者文章')
  check('返回作者页恢复简介、筛选、文章页签、追加内容和位置', await read(profile) && await read(complete)
    && await read(saved) && await read(() => navProbe.departure > 0 && Math.abs(scrollY - navProbe.departure) <= 3))
}
