// 使用现有公开内容，适用于预览站和隔离 E2E。只操作浏览器，不创建或修改站点数据。
export async function verifyReading({ send, evaluate, navigate, viewport, click, press, waitFor, delay, check }) {
  const read = fn => evaluate('(' + fn + ')()')
  const panel = '.moment-sheet-panel'
  const video = '.moment-gallery-slide.is-active video'
  const close = async () => {
    await press('Escape', 'Escape', 27)
    await waitFor("!document.querySelector('.moment-sheet-panel') && !history.state.sheet", '退出详情')
  }
  const waitOpen = async () => {
    await waitFor("document.activeElement?.matches('.moment-sheet-panel') && history.state.sheet", '面板获得焦点')
    await delay(420)
  }

  await viewport(1366, 850)
  await navigate('/')
  const samples = await read(() => {
    const href = selector => document.querySelector(selector)?.getAttribute('href')
    return {
      gallery: href('.moment-cover:has(.moment-cover-count):has(img)'),
      video: href('.moment-cover:has(video)'),
      comments: href('[data-moment-card]:has(.moment-comment-count) [data-open-moment]'),
      invite: href('[data-moment-card][data-comment-count="0"] .moment-cover'),
    }
  })
  if (!samples.gallery || !samples.video) throw new Error('首页需要一组多图瞬间和一条视频瞬间')
  const cover = href => '.moment-cover[href=' + JSON.stringify(href) + ']'
  check('视频封面由原文链接接收点击', await read(() =>
    getComputedStyle(document.querySelector('.moment-cover video')).pointerEvents === 'none'))
  await click(cover(samples.video))
  await waitOpen()
  await waitFor("document.querySelector('.moment-gallery video')?.readyState >= 1", '视频元数据')
  check('详情视频手动播放且保留原生控制条', await read(() => {
    const player = document.querySelector('.moment-gallery video')
    return player.controls && player.hasAttribute('playsinline') && player.paused && !player.autoplay
  }))
  // 点击真实播放器，直接调用 play() 会漏掉控件缺失或被遮挡的回归。
  await click(video)
  await waitFor("document.querySelector('.moment-gallery video')?.currentTime > 0.04", '实际播放时间递增')
  check('视频点击后从首帧继续播放', true)
  await close()

  if (samples.comments) {
    await click('[data-moment-card]:has(.moment-comment-count) [data-open-moment]')
    await waitOpen()
    if (await evaluate("!!document.querySelector('.moment-comments-body div[id]')")) {
      const before = await evaluate('history.length')
      await click(panel + ' .moment-comment-count')
      check('评论入口聚焦讨论且不多写一层历史', await evaluate('history.length') === before &&
        await evaluate("document.activeElement?.matches('.moment-comments-body')"))
    } else {
      check('缺少讨论区时保留静态计数', await evaluate("document.querySelector('.moment-detail-stats .moment-comment-count')?.disabled"))
    }
    await close()
  }

  await click(cover(samples.gallery))
  await waitOpen()
  await press('ArrowRight', 'ArrowRight', 39)
  await waitFor("document.querySelector('[data-moment-gallery-go=\"1\"]')?.ariaSelected === 'true'", '面板方向键翻到第二张')
  check('无需先点击图片即可键盘翻页', true)
  await read(() => {
    const panel = document.querySelector('.moment-sheet-panel')
    const editor = document.createElement('textarea')
    panel.append(editor)
    editor.focus()
    for (const isComposing of [true, false]) {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing })
      if (!isComposing) event.preventDefault()
      editor.dispatchEvent(event)
    }
    editor.remove()
    panel.focus()
  })
  await delay(400)
  check('组合输入与已消费的 Escape 不关闭详情', await evaluate("!!history.state.sheet && !!document.querySelector('.moment-sheet-panel')"))
  await close()

  await viewport(390, 844)
  await navigate('/')
  await click(cover(samples.gallery))
  await waitOpen()
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  const touch = (type, x, y) => send('Input.dispatchTouchEvent', {
    type, touchPoints: x == null ? [] : [{ id: 1, x, y, radiusX: 3, radiusY: 3 }],
  })
  try {
    const y = await read(() => Math.round(document.querySelector('.moment-gallery').getBoundingClientRect().top + 125))
    await touch('touchStart', 221, y)
    await touch('touchMove', 208, y + 12)
    await touch('touchMove', 62, y + 141)
    await delay(50)
    check('斜滑只平移照片', await read(() => {
      const slide = document.querySelector('.moment-gallery-slide.is-active')
      return slide && slide.getBoundingClientRect().left < -100 && !slide.closest('.moment-sheet-panel').style.transform
    }))
    await touch('touchEnd')
    await delay(380)
    check('斜滑松手后仍停留在第二张', await evaluate("!!history.state.sheet && !!document.querySelector('[data-moment-gallery-go=\"1\"].is-active')"))
  } finally {
    await send('Emulation.setTouchEmulationEnabled', { enabled: false })
  }
  await close()
  if (samples.invite) {
    await send('Emulation.setTouchEmulationEnabled', { enabled: true })
    try {
      await click(cover(samples.invite))
      await waitOpen()
      const invite = '.moment-sheet-panel [data-comment-invite]'
      if (await evaluate(`document.querySelector('${invite}')?.offsetHeight`)) {
        await click(invite)
        await waitFor("document.querySelector('.moment-sheet-panel comment-widget')?.shadowRoot?.childElementCount", '展开评论表单')
        await delay(650)
        check('点写评论后焦点进入可见正文框，触屏输入字号至少 16px', await read(() => {
          let field = document.activeElement
          while (field.shadowRoot?.activeElement) field = field.shadowRoot.activeElement
          const rect = field.getBoundingClientRect()
          return (field.isContentEditable || field.matches('textarea:read-write'))
            && parseFloat(getComputedStyle(field).fontSize) >= 16 && rect.width > 0
            && rect.top >= document.querySelector('.sheet-toolbar').getBoundingClientRect().bottom && rect.bottom <= innerHeight
        }))
        await press('Tab', 'Tab', 9)
        check('Tab 可以从编辑框进入评论工具，焦点留在弹层内', await read(() => {
          let field = document.activeElement
          if (!field.matches('.moment-sheet-panel comment-widget')) return false
          while (field.shadowRoot?.activeElement) field = field.shadowRoot.activeElement
          return field.matches('button, a, input, [role="button"]') && !!field.getClientRects().length
        }))
        await press('Tab', 'Tab', 9, 8)
        check('Shift+Tab 返回同一编辑框', await read(() => {
          let field = document.activeElement
          while (field.shadowRoot?.activeElement) field = field.shadowRoot.activeElement
          return field.isContentEditable || field.matches('textarea:read-write')
        }))
        await evaluate("document.querySelector('.moment-sheet-panel').focus({preventScroll:true})")
      }
      await close()
    } finally {
      await send('Emulation.setTouchEmulationEnabled', { enabled: false })
    }
  }
  await viewport(320, 720)
  await navigate(samples.gallery)
  await waitFor("document.querySelector('.moment-gallery-slide[aria-hidden=true]')?.inert", '直达图库初始化')
  check('320px 原文的每个可见页点都有完整 44px 触控宽度', await read(() => {
    const gallery = document.querySelector('.moment-gallery')
    const frame = gallery.getBoundingClientRect()
    const dots = [...gallery.querySelectorAll('.moment-gallery-dot:not([hidden])')]
    return dots.length >= 2 && dots.every(dot => {
      const rect = dot.getBoundingClientRect()
      return Math.min(rect.right, frame.right) - Math.max(rect.left, frame.left) >= 43.99
    })
  }))

  await navigate('/moments')
  check('320px 顶栏的站名和工具均可点按，触控区至少为 44px', await read(() => {
    const header = document.querySelector('.app-header')
    const targets = [...header.querySelectorAll('a, button')]
    return !!header.querySelector('.mobile-brand-link') && targets.every(target => {
      const r = target.getBoundingClientRect()
      return r.width >= 44 && r.height >= 44 && target.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    })
  }))
  for (const [width, height] of [[320, 720], [768, 390]]) {
    await viewport(width, height)
    await evaluate("window.scrollTo({ top: 180, behavior: 'instant' })")
    await delay(150)
    check(width + 'px 滚动后顶栏和筛选无缝衔接且均为实色', await read(() => {
      const header = document.querySelector('.app-header')
      const filter = document.querySelector('.filter-sticky')
      const page = getComputedStyle(document.body).backgroundColor
      return header.getBoundingClientRect().top === 0
        && Math.abs(header.getBoundingClientRect().bottom - filter.getBoundingClientRect().top) < 0.5
        && [header, filter].every(el => getComputedStyle(el).backgroundColor === page)
    }))
  }
  await viewport(320, 720)
  await evaluate("window.scrollTo({ top: 0, behavior: 'instant' })")
  const fitsCard = await read(() => {
    const tag = document.querySelector('.moment-card-tags a')
    if (!tag) return null
    const original = tag.textContent
    tag.textContent = '#' + 'LaboratoryObservations_'.repeat(2)
    const bounds = tag.getBoundingClientRect()
    const card = tag.closest('.moment-card').getBoundingClientRect()
    tag.textContent = original
    return bounds.left >= card.left - 1 && bounds.right <= card.right + 1
  })
  if (fitsCard !== null) check('320px 下连续英文标签不会越过卡片边界', fitsCard)
  if (await evaluate("!!document.querySelector('.channel-track.has-more')")) {
    await click('.channel-tab:last-child')
    await waitFor("document.querySelector('.channel-tab:last-child[aria-current]') && !document.documentElement.classList.contains('is-pjax-loading')", '筛选末尾标签')
    check('末尾标签完整可见，只有左侧提示可横滑', await read(() => {
      const track = document.querySelector('.channel-track')
      const box = track.getBoundingClientRect()
      const current = track.querySelector('[aria-current]').getBoundingClientRect()
      return track.classList.contains('has-before') && !track.classList.contains('has-more')
        && current.left >= box.left - 1 && current.right <= box.right + 1
    }))
  }

  // 同一块屏幕在带地址栏和铺满屏幕时可能报告完全相同的顶部切口。
  const androidViewport = height => send('Emulation.setDeviceMetricsOverride', {
    mobile: true, width: 358, height, screenWidth: 358, screenHeight: 787, deviceScaleFactor: 2.54,
  })
  try {
    await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 15; wv) Mobile' })
    await androidViewport(690)
    await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 36, bottom: 16 } })
    await navigate('/moments')
    for (const [height, expected] of [[690, 52], [787, 88]]) {
      await androidViewport(height)
      await delay(150)
      const sizes = await read(() => {
        const header = document.querySelector('.app-header').getBoundingClientRect()
        const filter = document.querySelector('.filter-sticky').getBoundingClientRect()
        return [header.height, filter.top]
      })
      check(height === 690 ? '安卓地址栏下不重复留空' : '安卓全高视口保留切口空间',
        sizes.every(value => Math.abs(value - expected) < 0.5), sizes.join(' / '))
    }
  } finally {
    await send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
    await send('Emulation.setUserAgentOverride', { userAgent: '' })
    await viewport(320, 720)
  }
}
