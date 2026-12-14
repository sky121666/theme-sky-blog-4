const galleryLink = 'a.moment-cover[href="/moments/skyblog4-e2e-gallery"]'
const next = '[data-moment-gallery-step=next]'

// 使用隔离浏览器的短期替身。分享不打开系统面板、不写剪贴板；真实 Tracker 写入由独立脚本验证。
export async function verifyFeedback({ evaluate, navigate, viewport, click, press, waitFor, delay, check, authorUrl }) {
  await viewport(320, 720)
  await navigate(authorUrl)
  const share = '.profile-share'
  await evaluate(`Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {
    window.shareCancelled = true
    throw new DOMException('Cancel', 'AbortError')
  } })`)
  await click(share)
  check('小屏分享热区至少 44px，系统取消后没有误报成功', await evaluate(`(() => {
    const button = document.querySelector('.profile-share')
    return window.shareCancelled && button.offsetWidth >= 44 && button.offsetHeight >= 44
      && !button.hasAttribute('aria-busy') && !button.classList.contains('is-copied')
      && !document.querySelector('#app-status.is-visible')
  })()`))
  await evaluate(`delete navigator.share
    Object.defineProperty(navigator, 'share', { value: undefined })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.copied = value } } })`)
  await click(share)
  await waitFor("document.querySelector('.profile-share.is-copied')", '主页分享确认')
  check('复制主页网址只在原按钮确认，状态区为读屏播报', await evaluate(`window.copied === location.href
    && !document.querySelector('#app-status.is-visible') && !!document.querySelector('#app-status').textContent`))

  await viewport(390, 844)
  // 前进后退回归已展开同一测试瞬间。在临时浏览器里重置这一项，独立验证首次访问。
  await evaluate("sessionStorage.removeItem('sky4-comment-invite')")
  await navigate('/?check=feedback')
  check('日常多图仅提供叠片和真实总量', await evaluate(`(() => {
    const badge = document.querySelector('${galleryLink} .moment-cover-count')
    return !!badge?.querySelector('svg') && badge.textContent.trim() === '12'
  })()`))
  await click(galleryLink)
  const invite = '.moment-sheet-panel [data-comment-invite]'
  await waitFor(`document.querySelector('${invite}')?.offsetHeight >= 44`, '手机零评论入口')
  await delay(420)
  check('手机无评论瞬间先提供单行入口', await evaluate(`(() => {
    window.commentMount = document.querySelector('[data-comment-invite-body] div[id]')
    return window.commentMount && !window.commentMount.getClientRects().length
  })()`))
  await click(invite)
  // 插件在挂载点进入视口后才创建宿主。展开不替换挂载点。
  await waitFor("window.commentMount.querySelector('comment-widget')?.shadowRoot?.childElementCount", '展开后插件挂载')
  check('组件挂载后不重复提示零评论', await evaluate("!document.querySelector('.moment-sheet-panel .moment-comments-empty')?.offsetHeight"))
  check('展开后保留原挂载点、单个评论组件和焦点', await evaluate(`window.commentMount.isConnected
    && document.querySelectorAll('.moment-sheet-panel comment-widget').length === 1
    && !!document.activeElement.closest('.moment-comments')`))
  await press('Tab', 'Tab', 9)
  await waitFor("document.activeElement.matches('comment-widget')", '展开后 Tab 进入评论组件', 1500)
  check('展开后下一次 Tab 进入评论组件', await evaluate("!!document.activeElement.shadowRoot?.activeElement"))
  check('等待期间防重，确认后同步点赞数，仅当前按钮播放一次反馈', await evaluate(`(async () => {
    const buttons = [...document.querySelectorAll('[data-upvote-name="skyblog4-e2e-gallery"]')]
    const current = buttons.find(button => button.closest('[role=dialog]'))
    const card = buttons.find(button => button.matches('.moment-upvote-button'))
    const before = card.getBoundingClientRect()
    const detailWidth = current.offsetWidth
    const hiddenAtZero = buttons.every(button => button.dataset.upvoteCount !== '0'
      || !button.querySelector('[data-upvote-count]').offsetWidth)
    const original = window.fetch
    let accept
    let requests = 0
    window.fetch = (url, options) => {
      if (typeof url !== 'string' || !url.endsWith('/trackers/upvote')) return original(url, options)
      requests++
      return new Promise(resolve => { accept = resolve })
    }
    try {
      const count = Number(current.dataset.upvoteCount)
      current.click()
      current.click()
      const pending = buttons.every(button => button.disabled && button.getAttribute('aria-busy') === 'true'
        && Number(button.dataset.upvoteCount) === count)
      accept(new Response(null, { status: 204 }))
      await new Promise(resolve => setTimeout(resolve, 0))
      const after = card.getBoundingClientRect()
      return requests === 1 && pending && buttons.length === 2 && hiddenAtZero
        && (count > 0 || (before.width === after.width && before.x === after.x && current.offsetWidth === detailWidth))
        && buttons.every(button =>
        !!button.querySelector('[data-upvote-count]').offsetWidth &&
        !button.disabled && button.getAttribute('aria-pressed') === 'true' && Number(button.dataset.upvoteCount) === count + 1
        && !!button.querySelector('svg.is-bursting') === (button === current)) && !document.querySelector('#app-status.is-visible')
    } finally {
      window.fetch = original
    }
  })()`))
  await press('Escape', 'Escape', 27)
  await waitFor("!document.querySelector('[role=dialog]')", '退出已展开的评论')
  await click(galleryLink)
  await waitFor("document.querySelector('.moment-sheet-panel .moment-comments')", '重开同一瞬间')
  await evaluate("document.querySelector('.moment-sheet-panel .moment-comments').scrollIntoView({ block: 'center' })")
  await waitFor("document.querySelector('.moment-sheet-panel comment-widget')?.getClientRects().length", '同一瞬间重开保留评论区')
  check('重开同一瞬间不会再次收起已展开的评论区', await evaluate(`!document.querySelector('${invite}')?.offsetHeight`))
}

// 暂停第三张图，确认等候提示，然后令这一次请求失败。重试必须能命中原地址。
export async function verifyImageRecovery({ client, sessionId, send, evaluate, navigate, viewport, click, waitFor, check }) {
  await viewport(390, 844)
  await navigate('/?check=retry')
  let paused
  const removeListener = client.onMessage((event) => {
    if (event.sessionId === sessionId && event.method === 'Fetch.requestPaused') paused = event.params
  })
  await send('Fetch.enable', { patterns: [{ urlPattern: '*photo-square.jpg*slide=3', resourceType: 'Image' }] })
  try {
    await click(galleryLink)
    await waitFor("document.querySelector('.moment-sheet-panel')", '打开故障测试图集')
    for (const index of [1, 2]) {
      await click(next)
      await waitFor(`document.querySelector('[data-moment-gallery-go="${index}"].is-active')`, '切到测试图片')
    }
    await waitFor("document.querySelector('.moment-gallery-slide.is-active .gi-hint')", '慢图原位提示')
    check('等待时只有当前图片显示提示', !!paused && await evaluate("document.querySelectorAll('.gi-state').length === 1"))
    await send('Fetch.failRequest', { requestId: paused.requestId, errorReason: 'Failed' })
    await waitFor("document.querySelector('.moment-gallery-slide.is-active .gi-retry')", '图片错误重试入口')
  } finally {
    removeListener()
    await send('Fetch.disable')
  }
  const before = await evaluate("({ url: location.href, length: history.length, origin: performance.timeOrigin })")
  check('图位失败保留正文、计数和 44px 重试按钮', await evaluate(`!!document.querySelector('.moment-detail-copy')
    && document.querySelector('[data-sheet-media-position]').textContent.trim() === '3 / 12'
    && document.querySelector('.gi-retry').offsetHeight >= 44`))
  await click('.gi-retry')
  await waitFor("document.querySelector('.moment-gallery-slide.is-active img')?.naturalWidth > 0 && !document.querySelector('.gi-state')", '原位重试成功')
  check('图片重试成功后焦点归还图库，地址、历史与原图 URL 不变', await evaluate(`document.activeElement.matches('[data-moment-gallery]')
    && document.querySelector('.moment-gallery-slide.is-active img').currentSrc === ${JSON.stringify(paused.request.url)}
    && location.href === ${JSON.stringify(before.url)} && performance.timeOrigin === ${before.origin} && history.length === ${before.length}`))
}
