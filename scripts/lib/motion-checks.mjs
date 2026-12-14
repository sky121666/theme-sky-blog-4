// 在真实输入和生产构建上验收过渡。不替换 animate，也不以样式声明代替运动中的画面。
export async function verifyMotion({ send, evaluate, navigate, viewport, click, press, waitFor, delay, check }) {
  const read = (fn) => evaluate('(' + fn + ')()')
  const motion = (value) => send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value }],
  })
  const galleryLink = 'a.moment-cover[href="/moments/skyblog4-e2e-gallery"]'
  const next = '[data-moment-gallery-step=next]'
  const active = (index) => waitFor(
    'document.querySelector("[data-moment-gallery-go].is-active")?.dataset.momentGalleryGo === "' + index + '"',
    '图库选中第 ' + (index + 1) + ' 张',
  )
  const close = async () => {
    await press('Escape', 'Escape', 27)
    await waitFor("!document.querySelector('[role=dialog]') && !history.state.sheet && !document.body.classList.contains('no-scroll')", '图片关闭并解锁')
  }
  const touch = (type, x, y) => send('Input.dispatchTouchEvent', {
    type,
    touchPoints: x === undefined ? [] : [{ x, y, id: 1, radiusX: 3, radiusY: 3 }],
  })
  const drag = async (x, distance) => {
    const y = await read(() => {
      const rect = document.querySelector('[data-moment-gallery]').getBoundingClientRect()
      return Math.round(rect.top + rect.height * 0.42)
    })
    await touch('touchStart', x, y)
    await touch('touchMove', x + Math.sign(distance) * 16, y)
    await touch('touchMove', x + distance, y)
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
    return read(() => {
      const current = document.querySelector('[data-moment-gallery-slide].is-active')
      const origin = current.parentElement.getBoundingClientRect().left
      const neighbor = current.nextElementSibling
      const dot = document.querySelector('.moment-gallery-dot.is-active').getBoundingClientRect()
      const marker = document.querySelector('.moment-gallery-dot-ghost')?.getBoundingClientRect()
      return {
        x: current.getBoundingClientRect().left - origin,
        neighborX: neighbor.getBoundingClientRect().left - origin,
        visible: getComputedStyle(neighbor).visibility === 'visible' && neighbor.inert,
        width: current.offsetWidth,
        dotWidth: dot.width,
        markerShift: marker && marker.left + marker.width / 2 - dot.left - dot.width / 2,
      }
    })
  }

  await viewport(390, 844)
  await motion('no-preference')
  await navigate('/?check=motion')
  await waitFor("document.querySelector('[data-masonry-laid-out] .moment-cover > img')?.naturalWidth > 0", '可见的图片')
  check('首页冷启动不下载详情脚本或样式', await read(() =>
    !performance.getEntriesByType('resource').some((entry) => entry.name.includes('/assets/detail-'))))
  const switched = await read(() => {
    const grid = document.querySelector('#life-feed .moment-masonry')
    const photos = [...grid.querySelectorAll('.moment-cover > img')]
    document.querySelector('[data-view=album]').click()
    const moves = document.getAnimations().filter((animation) => {
      const node = animation.effect.target
      return node.matches('img') && animation.effect.getKeyframes().some((frame) => frame.clipPath && frame.transform)
    })
    return moves.length > 0 && moves.length <= 3 && grid.classList.contains('album')
      && photos.every((img) => img.isConnected) && !grid.querySelector(':scope > :not(.moment-card)')
  })
  check('视图切换同步排好方图，过渡只搬动可见照片且不挤占网格', switched)
  await delay(65)
  await read(() => {
    document.querySelector('[data-view=daily]').click()
    document.querySelector('[data-view=album]').click()
    document.querySelector('[data-view=daily]').click()
  })
  await delay(520)
  check('快速反向切换后恢复真实瀑布流，无悬浮照片和隐藏原图', await read(() =>
    !document.querySelector('.life-flip-layer, .life-flip-ghost, .moment-masonry.album')
      && !!document.querySelector('[data-masonry-laid-out]')
      && [...document.querySelectorAll('.moment-cover > img')].every((img) => getComputedStyle(img).visibility === 'visible')
      && history.state.lifeView === 'daily'))

  // 同一个任务中按下 Escape，早于 import() 的微任务完成。
  check('详情分包尚未到达时 Esc 可以撤销，未占用历史', await read(async () => {
    const start = history.length
    const cover = document.querySelector('a.moment-cover[href="/moments/skyblog4-e2e-gallery"]')
    cover.click()
    const waiting = cover.getAttribute('aria-busy') === 'true'
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 400))
    return waiting && !cover.hasAttribute('aria-busy') && history.length === start && !history.state.sheet
      && !document.querySelector('[role=dialog]') && !document.documentElement.classList.contains('is-detail-loading')
  }))
  await click(galleryLink)
  await waitFor("!!document.querySelector('.moment-sheet-panel')", '首次打开图片')
  await delay(510)
  check('详情就位后没有临时照片遮住分页和箭头', await read(() =>
    !document.querySelector('.sheet-hero') && !!document.querySelector('[data-moment-gallery-slide].is-active')
      && performance.getEntriesByType('resource').filter((entry) => entry.name.includes('/assets/detail-')).length === 2))

  const reverse = await read(async () => {
    const gallery = document.querySelector('[data-moment-gallery]')
    const previous = gallery.querySelector('[data-moment-gallery-step=previous]')
    const next = gallery.querySelector('[data-moment-gallery-step=next]')
    const changes = []
    const onChange = event => changes.push(event.detail.index)
    gallery.addEventListener('skyblog4:gallery-change', onChange)
    next.click()
    await new Promise(resolve => setTimeout(resolve, 70))
    const canReverse = !previous.disabled
    previous.click()
    await new Promise(resolve => setTimeout(resolve, 355))
    gallery.removeEventListener('skyblog4:gallery-change', onChange)
    const visible = [...gallery.querySelectorAll('figure')].filter(el => getComputedStyle(el).visibility === 'visible')
    return canReverse && !changes.length && previous.disabled && visible.length === 1
      && visible[0] === gallery.querySelector('figure.is-active') && !visible[0].inert
  })
  check('首张翻动途中可立即反向，未提交下一页，也没有旧图叠回', reverse)
  const copyTop = await evaluate("document.querySelector('.moment-detail-side').getBoundingClientRect().top")
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  try {
    const short = await drag(192, -44)
    check('松手前图片跟手平移，邻图已进入视野且不可抢焦点', Math.abs(short.x + 44) < 3
      && Math.abs(short.neighborX - short.width + 44) < 3 && short.visible, JSON.stringify(short))
    await delay(160)
    await touch('touchEnd')
    await delay(340)
    check('短距离慢拖回位，不翻页也不留行内位移', await read(() =>
      document.querySelector('[data-moment-gallery-go].is-active').dataset.momentGalleryGo === '0'
        && !document.querySelector('.moment-gallery.is-dragging, .moment-gallery-slide[style*="transform"], .moment-gallery-dot-ghost')))
    const edge = await drag(178, 92)
    check('第一张向外拖动有阻力', edge.x > 0 && edge.x < 55, String(edge.x))
    await touch('touchCancel')
    await delay(320)
    await active(0)
    check('边界拖动不改变短条槽位，取消后移除临时短条', Math.abs(edge.markerShift) < 1
      && await evaluate("!document.querySelector('.moment-gallery-dot-ghost')"))
    const side = await drag(350, -195)
    check('从右侧翻页按钮区域也可以起滑', Math.abs(side.x + 195) < 3, String(side.x))
    check('拖到一半时短条移过半个点距，分页热区仍为 44px',
      side.dotWidth === 44 && Math.abs(side.markerShift - 22) < 1, JSON.stringify(side))
    await touch('touchEnd')
    await active(1)
    check('拖动松手只前进一张，阅读栏一起更新', await read(() =>
      document.querySelector('[data-sheet-media-position]').textContent.trim() === '2 / 12'))
    const after = await evaluate("document.querySelector('.moment-detail-side').getBoundingClientRect().top")
    check('竖图翻到横图，作者与正文没有跳位', Math.abs(after - copyTop) < 1, String(after - copyTop))
  } finally {
    await send('Emulation.setTouchEmulationEnabled', { enabled: false })
  }

  await evaluate("document.querySelector('[data-moment-gallery-go].is-active').focus()")
  await press('ArrowRight', 'ArrowRight', 39)
  await active(2)
  check('键盘移动分页点后焦点与选中一致', await read(() =>
    document.activeElement.matches('[data-moment-gallery-go="2"][aria-selected=true]')))
  await press('Home', 'Home', 36)
  await active(0)
  await press('End', 'End', 35)
  check('跳至末图只展示起点和终点，不带过中间各图', await read(() => {
    const slides = [...document.querySelectorAll('[data-moment-gallery-slide]')]
    const visible = slides.filter(slide => getComputedStyle(slide).visibility === 'visible')
    return visible.length === 2 && visible[0] === slides[0] && visible[1] === slides.at(-1)
  }))
  await active(11)
  await press('Home', 'Home', 36)
  await active(0)
  await close()
  check('退出后无临时层、焦点回到封面且列表可交互', await read(() =>
    !document.querySelector('.sheet-hero, #page-root[inert]') && document.activeElement.matches('.moment-cover')))

  // 暂停真实的合成动画以固定检查时刻，比较收回的首帧与中断时的矩阵。
  const resumed = await read(async () => {
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))
    const deadline = performance.now() + 2500
    document.activeElement.click()
    while (!document.querySelector('.sheet-hero') && performance.now() < deadline) await nextFrame()
    const image = document.querySelector('.sheet-hero')
    const opening = image?.getAnimations()[0]
    if (!opening) return false
    opening.pause()
    opening.currentTime = 60
    const before = new DOMMatrix(getComputedStyle(image).transform)
    history.back()
    while (image.getAnimations()[0] === opening && performance.now() < deadline) await nextFrame()
    const frame = image.getAnimations()[0]?.effect.getKeyframes()[0]
    if (!frame) return false
    const after = new DOMMatrix(frame.transform)
    return Math.abs(before.a - after.a) < 0.001 && Math.abs(before.f - after.f) < 1
      && Math.abs(before.e - after.e) < 1 && document.querySelectorAll('.sheet-hero').length === 1
  })
  check('照片展开中途返回，收回首帧沿用当前缩放和位置', resumed)
  await waitFor("!document.querySelector('[role=dialog], .sheet-hero') && !history.state.sheet", '中途关闭后清理完毕')

  await motion('reduce')
  try {
    await click('[data-view=album]')
    check('减弱动效下切换不创建临时照片', await read(() =>
      !!document.querySelector('.moment-masonry.album') && !document.querySelector('.life-flip-layer, .life-flip-ghost')))
    await click(galleryLink)
    await waitFor("!!document.querySelector('.moment-sheet-panel')", '减弱动效的详情')
    await click(next)
    await active(1)
    check('减弱动效下不产生过渡层或滑动补间', await read(() =>
      !document.querySelector('.sheet-hero') && document.querySelector('[data-moment-gallery]').getAnimations({ subtree: true })
        .every((animation) => animation.effect.getTiming().duration < 2)))
    await close()
  } finally {
    await motion('no-preference')
  }
}
