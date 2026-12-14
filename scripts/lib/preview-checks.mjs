// 共享站的内容会变化。只使用已有的多图瞬间、标签和归档链接，不依赖固定的样本名或总数。
export async function verifyPreview({ evaluate, navigate, viewport, click, press, waitFor, check }) {
  const read = fn => evaluate('(' + fn + ')()')
  await viewport(320, 720)
  await navigate('/')
  await waitFor("document.querySelector('[data-masonry-laid-out]')", '首页排版完成')
  const start = await evaluate('performance.timeOrigin')
  const preview = await evaluate("new URL(location.href).searchParams.get('preview-theme')")
  if (preview !== 'theme-sky-blog-4') throw new Error('需要 sky-blog-3(ins风) 的预览地址')
  // 主题已启用时，Halo 的 @{...} 会省去多余的预览参数。单独请求无参数首页，
  // 比较主脚本的实际构建路径，不能因待测链接本身缺少参数就放宽校验。
  const active = await read(async () => {
    const script = document.querySelector('script[src*="/themes/theme-sky-blog-4/assets/main-"]')
    if (!script) throw new Error('预览未加载本主题主脚本')
    const home = await fetch('/', { cache: 'no-store', headers: { Accept: 'text/html' } })
    return home.ok && (await home.text()).includes(new URL(script.src).pathname)
  })
  const keepsTheme = href => {
    const values = new URL(href).searchParams.getAll('preview-theme')
    return values.length === 0 ? active : values.length === 1 && values[0] === preview
  }
  const mode = active ? '已启用主题' : '预览主题'

  check('侧栏和底栏共用一至四个栏目，顺序、名称及目标一致', await read(() => {
    const items = nav => [...document.querySelectorAll(nav + ' a[data-nav]')]
      .map(a => [a.textContent.trim(), a.href, a.target])
    const desktop = items('.xhs-side-nav')
    return desktop.length > 0 && desktop.length <= 4 && desktop.every(([label]) => label)
      && JSON.stringify(desktop) === JSON.stringify(items('.mobile-app-dock'))
  }))

  for (const [width, height] of [[320, 720], [844, 390], [1440, 900], [390, 844]]) {
    await viewport(width, height)
    // 等到瀑布流完成新列宽的测量，避免读取旋转前的绝对定位坐标。
    await waitFor(`(() => {
      const grid = document.querySelector('[data-masonry-laid-out]')
      return innerWidth === ${width} && [...grid.children].every(card => card.offsetLeft + card.offsetWidth <= grid.clientWidth + 1)
    })()`, `${width}px 首页重排`, 2500)
    const result = await read(() => {
      const dock = document.querySelector('.mobile-app-dock')
      if (document.documentElement.scrollWidth > innerWidth) return '页面宽度 ' + document.documentElement.scrollWidth
      if (!!dock.offsetHeight !== (innerWidth < 1024)) return '底栏断点不符'
      const links = [...document.querySelectorAll('a[data-nav]')].filter(link => link.offsetWidth)
      if (!links.length) return '缺少可见的导航项'
      for (const link of links) {
        const box = link.getBoundingClientRect()
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        if (!link.contains(hit)) return link.dataset.nav + ' 被遮挡 ' + hit?.localName
      }
      return ''
    })
    check(`${width}px 导航可点且页面无横向溢出`, !result, result)
  }
  const links = await read(() => [...document.querySelectorAll('a[data-open-moment], a.moment-inline-tag, .moment-card-tags a')]
    .map(link => link.href))
  check(`瞬间卡片与标签保持${mode}，无重复参数`, links.length > 0 && links.every(keepsTheme))
  await click('.moment-cover:has(img):has(.moment-cover-count)')
  await waitFor("document.querySelector('.moment-sheet-panel') && history.state.sheet", '打开多图瞬间')
  check(`照片详情保持${mode}`, keepsTheme(await evaluate('location.href')))
  await press('Escape', 'Escape', 27)
  await waitFor("!document.querySelector('.moment-sheet-panel') && location.pathname === '/'", '返回首页')
  await click('.moment-card-tags a[data-pjax]')
  await waitFor("location.pathname === '/moments' && document.querySelector('.channel-tab[aria-current]')", '标签筛选')
  check(`筛选后保持${mode}`, keepsTheme(await evaluate('location.href')))
  // 归档不一定在所选菜单内。优先验证站内栏目，没有可用栏目时通过品牌返回。
  const { target, selector } = await read(() => {
    const links = [...document.querySelectorAll('.mobile-app-dock a[data-nav][data-pjax]')]
    const link = links.find(a => a.dataset.nav === 'archives')
      || links.find(a => ['/', '/categories', '/tags'].includes(a.pathname))
    const brand = document.querySelector('.mobile-brand-link')
    return link
      ? { target: link.href, selector: '.mobile-app-dock a[data-nav][href=' + CSS.escape(link.getAttribute('href')) + ']' }
      : { target: brand.href, selector: '.mobile-brand-link' }
  })
  await click(selector)
  await waitFor(`location.href === ${JSON.stringify(target)} && !document.documentElement.classList.contains('is-pjax-loading')`, '从筛选进入所选栏目')
  check(`栏目切换无刷新且保持${mode}`, await evaluate('performance.timeOrigin') === start
    && keepsTheme(await evaluate('location.href')))
  if (new URL(target).pathname !== '/archives') await navigate('/archives')
  await waitFor("document.querySelector('a.archive-entry')", '打开归档')
}
