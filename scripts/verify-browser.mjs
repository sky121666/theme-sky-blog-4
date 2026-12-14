import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { connectCdp } from './lib/cdp-client.mjs'
import { verifyDesktopLayout } from './lib/desktop-checks.mjs'
import { verifyFeedback, verifyImageRecovery } from './lib/feedback-checks.mjs'
import { verifyMotion } from './lib/motion-checks.mjs'
import { verifyMobileNavigation } from './lib/mobile-checks.mjs'
import { verifyNavigation } from './lib/navigation-checks.mjs'
import { verifyReading } from './lib/reading-checks.mjs'
import { verifyLongLists } from './lib/long-list-checks.mjs'
import { localPreview, pageUrl } from './lib/runtime-site.mjs'
import { verifyPreview } from './lib/preview-checks.mjs'

const previewOnly = process.argv[2] === '--preview'
const readingOnly = process.argv[2] === '--reading'
const navigationOnly = process.argv[2] === '--navigation'
const longListsOnly = process.argv[2] === '--long-lists'
const baseUrl = new URL(process.env.SKYBLOG4_BASE_URL || process.argv[previewOnly || readingOnly || navigationOnly || longListsOnly ? 3 : 2] || localPreview)
const localHosts = new Set(['127.0.0.1', 'localhost'])
const checks = []
let chrome
let client
let profileDirectory

if (!localHosts.has(baseUrl.hostname)) throw new Error('浏览器 E2E 仅允许 localhost 或 127.0.0.1')

function check(label, condition, detail = '') {
  checks.push({ detail, label, passed: Boolean(condition) })
}

function browserBinary() {
  const candidates = [
    process.env.SKYBLOG4_BROWSER_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].filter(Boolean)
  for (const candidate of candidates) if (existsSync(candidate)) return candidate
  for (const command of ['google-chrome', 'chromium', 'chromium-browser']) {
    const result = spawnSync('which', [command], { encoding: 'utf8' })
    if (result.status === 0 && result.stdout.trim()) return result.stdout.trim()
  }
  throw new Error('未找到 Chrome/Chromium；可通过 SKYBLOG4_BROWSER_BIN 指定')
}

async function waitForDevTools(directory) {
  const portFile = join(directory, 'DevToolsActivePort')
  for (let attempt = 0; attempt < 150; attempt += 1) {
    if (existsSync(portFile)) {
      const [port, path] = readFileSync(portFile, 'utf8').trim().split(/\r?\n/)
      if (port && path) return `ws://127.0.0.1:${port}${path}`
    }
    if (chrome.exitCode != null) throw new Error(`Chrome 提前退出：${chrome.exitCode}`)
    await delay(100)
  }
  throw new Error('等待 Chrome DevTools 启动超时')
}

async function run() {
  profileDirectory = mkdtempSync(join(tmpdir(), 'skyblog4-browser-e2e-'))
  let chromeLog = ''
  chrome = spawn(browserBinary(), [
    '--headless=new',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-features=Translate',
    '--disable-gpu',
    '--no-default-browser-check',
    '--no-first-run',
    '--remote-allow-origins=*',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDirectory}`,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  chrome.stderr.on('data', (chunk) => {
    chromeLog = `${chromeLog}${chunk}`.slice(-8000)
  })

  client = await connectCdp(await waitForDevTools(profileDirectory), { timeoutMs: 12000 })
  const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await client.send('Target.attachToTarget', { flatten: true, targetId })
  const send = (method, params = {}) => client.send(method, params, sessionId)
  const browserErrors = []
  const removeListener = client.onMessage((message) => {
    if (message.sessionId !== sessionId) return
    if (message.method === 'Log.entryAdded' && ['error', 'warning'].includes(message.params.entry.level)) {
      browserErrors.push(`${message.params.entry.level}: ${message.params.entry.text}`)
    }
    if (message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(`exception: ${message.params.exceptionDetails.text}`)
    }
  })

  await Promise.all([
    send('Page.enable'),
    send('Runtime.enable'),
    send('Log.enable'),
  ])

  if (baseUrl.searchParams.has('preview-theme')) {
    await send('Network.enable')
    await send('Network.setExtraHTTPHeaders', { headers: { 'Cache-Control': 'no-cache' } })
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: "if (location.origin === " + JSON.stringify(baseUrl.origin) + ") localStorage.setItem('haloTracker.disabled', '1')",
    })
  }

  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
      awaitPromise: true,
      expression,
      returnByValue: true,
    })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result.value
  }

  async function waitFor(expression, label, timeoutMs = 7000) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return
      await delay(80)
    }
    throw new Error(`等待超时：${label}（${await evaluate('location.pathname')}）`)
  }

  async function waitForMoment(name, label) {
    // 等待面板动画结束，再读取稳定的按钮和侧栏尺寸。
    await waitFor(`location.pathname === ${JSON.stringify('/moments/' + name)}
      && document.querySelector('.moment-sheet-panel[role=dialog][aria-modal=true]')
        ?.getAnimations().every(animation => animation.playState === 'finished')`, label)
  }

  async function viewport(width, height) {
    await send('Emulation.setDeviceMetricsOverride', {
      deviceScaleFactor: 1,
      height,
      mobile: false,
      screenHeight: height,
      screenWidth: width,
      width,
    })
  }

  async function navigate(path) {
    const url = pageUrl(path, baseUrl).href
    await send('Page.navigate', { url })
    await waitFor(`document.readyState === 'complete' && location.href === ${JSON.stringify(url)}`, url, 10000)
    await waitFor("document.querySelector('#page-root') !== null", `${path} 主区域`)
  }

  async function click(selector) {
    // 断点变化会触发 ResizeObserver 和瀑布流重排。点击前核对实际命中，遮挡时不强制触发。
    const point = await evaluate(`(async () => {
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
      await frame()
      await frame()
      for (let attempt = 0; attempt < 3; attempt++) {
        const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find(candidate =>
          candidate.offsetWidth && candidate.offsetHeight && getComputedStyle(candidate).visibility === 'visible')
        if (!element) return null
        // 滚动固定栏里的按钮会把页面送回原点，造成待点的作者入口消失。
        if (!element.closest('.app-header, .mobile-app-dock, .xhs-sidebar')) element.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' })
        await frame()
        await frame()
        // 深处的封面刚进入视口时，前几行懒加载的照片可能从横版变为竖版。
        const first = element.getBoundingClientRect()
        if (element.closest('[data-masonry]')) await new Promise(resolve => setTimeout(resolve, 90))
        const bounds = element.getBoundingClientRect()
        if (Math.abs(bounds.top - first.top) > 3 || Math.abs(bounds.left - first.left) > 3) continue
        const x = bounds.left + bounds.width / 2
        const y = bounds.top + bounds.height / 2
        if (element.contains(document.elementFromPoint(x, y))) return { x, y }
      }
      return null
    })()`)
    if (!point) throw new Error(`元素不可见或中心被遮挡：${selector}`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await send('Input.dispatchMouseEvent', { button: 'left', buttons: 1, clickCount: 1, type: 'mousePressed', ...point })
    await send('Input.dispatchMouseEvent', { button: 'left', buttons: 0, clickCount: 1, type: 'mouseReleased', ...point })
  }

  async function press(key, code, virtualKeyCode, modifiers = 0) {
    // 原生按钮的回车激活依赖 keypress。只派发 rawKeyDown 会漏掉默认点击。
    const down = key === 'Enter' ? { type: 'keyDown', text: '\r' } : { type: 'rawKeyDown' }
    await send('Input.dispatchKeyEvent', { code, key, modifiers, nativeVirtualKeyCode: virtualKeyCode, ...down, windowsVirtualKeyCode: virtualKeyCode })
    await send('Input.dispatchKeyEvent', { code, key, modifiers, nativeVirtualKeyCode: virtualKeyCode, type: 'keyUp', windowsVirtualKeyCode: virtualKeyCode })
  }

  const accessibilityExpression = `(() => {
    const roots = []
    const visit = (root) => {
      roots.push(root)
      root.querySelectorAll('*').forEach((element) => { if (element.shadowRoot) visit(element.shadowRoot) })
    }
    visit(document)
    let duplicateIds = 0
    let missingAlts = 0
    let unnamedControls = 0
    for (const root of roots) {
      const ids = new Set()
      root.querySelectorAll('[id]').forEach((element) => {
        if (ids.has(element.id)) duplicateIds += 1
        ids.add(element.id)
      })
      root.querySelectorAll('img').forEach((image) => { if (!image.hasAttribute('alt')) missingAlts += 1 })
      root.querySelectorAll('button,a[href],input,select,textarea,[role=button]').forEach((element) => {
        const name = (element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent || '').trim()
        if (!name) unnamedControls += 1
      })
    }
    const modal = document.querySelector('[role=dialog][aria-modal=true]')
    return {
      duplicateIds,
      focusInsideModal: !modal || modal === document.activeElement || modal.contains(document.activeElement),
      missingAlts,
      shadowRoots: roots.length - 1,
      unnamedControls,
    }
  })()`

  async function verifyVerticalMomentDetail(label) {
    const detail = await evaluate(`(() => {
      const modal = document.querySelector('[role=dialog][aria-modal=true]')
      const layout = modal.querySelector('.moment-detail-layout')
      const side = modal.querySelector('.moment-detail-side')
      const toolbar = modal.querySelector('.sheet-toolbar')
      const gallery = modal.querySelector('[data-moment-gallery]')
      const galleryBounds = gallery.getBoundingClientRect()
      const sideBounds = side.getBoundingClientRect()
      const toolbarBefore = toolbar.getBoundingClientRect()
      const previousScroll = layout.scrollTop
      // 短文有时恰好一屏。先核对真实操作行，再临时加长正文以实际测试整层滚动。
      const short = layout.scrollHeight <= layout.clientHeight
      const actions = side.querySelector('.moment-detail-actions')?.getBoundingClientRect()
      const actionsFit = actions && actions.top >= sideBounds.top - 1 && actions.bottom <= layout.getBoundingClientRect().bottom + 1
      const extra = document.createElement('div')
      if (short) {
        extra.style.minHeight = layout.clientHeight + 'px'
        side.append(extra)
      }
      layout.scrollTop = Math.min(120, layout.scrollHeight - layout.clientHeight)
      const moved = layout.scrollTop > 0
      const toolbarAfter = toolbar.getBoundingClientRect()
      const galleryAfter = gallery.getBoundingClientRect()
      layout.scrollTop = previousScroll
      extra.remove()
      return {
        short,
        actionsFit,
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        mediaBeforeCopy: galleryBounds.height > 0 && sideBounds.top >= galleryBounds.bottom - 1,
        mediaContain: [...gallery.querySelectorAll('.moment-gallery-slide > img, .moment-gallery-slide > video')].every((media) => getComputedStyle(media).objectFit === 'contain'),
        singleScroller: getComputedStyle(layout).overflowY === 'auto' && getComputedStyle(side).overflowY === 'visible' && layout.clientHeight > 0 && layout.getAttribute('tabindex') === '0',
        scrollsTogether: moved && galleryAfter.top < galleryBounds.top,
        toolbarStaysVisible: !layout.contains(toolbar) && toolbarBefore.top >= 0 && toolbarAfter.bottom <= innerHeight && Math.abs(toolbarBefore.top - toolbarAfter.top) <= 1 && toolbarBefore.bottom <= galleryBounds.top + 1,
        modalWidth: modal.getBoundingClientRect().width,
      }
    })()`)
    if (detail.short) check(`${label}短文的操作行在首屏内`, detail.actionsFit)
    check(`${label}详情只有一个可键盘操作的纵向滚动区`, detail.singleScroller && detail.scrollsTogether)
    check(`${label}详情保持媒体到正文的阅读顺序和完整媒体`, detail.mediaBeforeCopy && detail.mediaContain)
    check(`${label}详情滚动后阅读栏保持可见`, detail.toolbarStaysVisible)
    check(`${label}详情无横向溢出`, !detail.overflowX)
    return detail
  }

  if (previewOnly) {
    await verifyPreview({ evaluate, navigate, viewport, click, press, waitFor, check })
    const exceptions = browserErrors.filter(error => error.startsWith('exception:'))
    check('预览过程中没有未捕获的脚本异常', !exceptions.length, exceptions.slice(0, 3).join(' | '))
    removeListener()
    return
  }
  if (longListsOnly) await verifyLongLists({ evaluate, navigate, viewport, waitFor, delay, check })
  else if (navigationOnly) await verifyNavigation({ evaluate, navigate, viewport, click, waitFor, check })
  else await verifyReading({ send, evaluate, navigate, viewport, click, press, waitFor, delay, check })
  if (readingOnly || navigationOnly || longListsOnly) {
    check(`${longListsOnly ? '长列表' : navigationOnly ? '区域导航' : '阅读流程'}浏览器控制台无警告或错误`, !browserErrors.length, browserErrors.slice(0, 3).join(' | '))
    removeListener()
    return
  }

  await viewport(1440, 900)
  await navigate('/')
  await waitFor("[...document.querySelectorAll('.moment-cover > img')].some((image) => image.complete && image.naturalWidth > 0 && image.closest('.moment-cover').dataset.coverShape)", '真实图片封面比例就绪')
  const home = await evaluate(`(() => {
    const cards = [...document.querySelectorAll('[data-moment-card]')]
    const textCard = document.querySelector('[data-moment-url="/moments/skyblog4-e2e-text"]')
    const textBody = textCard?.querySelector('.moment-card-body')
    const textCopy = textCard?.querySelector('.moment-card-copy')
    const readLink = textCard?.querySelector('a[data-open-moment]:not(.moment-owner):not(.moment-cover)')
    const bodyBounds = textBody?.getBoundingClientRect()
    const bodyStyle = textBody && getComputedStyle(textBody)
    const copyStyle = textCopy && getComputedStyle(textCopy)
    const contentBottom = textBody && Math.max(...[...textBody.children].filter((child) => child.getBoundingClientRect().height > 0).map((child) => child.getBoundingClientRect().bottom))
    const sidebarWidth = document.querySelector('.xhs-sidebar')?.getBoundingClientRect().width || 0
    const covers = cards.flatMap((card) => [...card.querySelectorAll('.moment-cover > img, .moment-cover > video')])
      .filter((media) => media.naturalWidth > 0 || media.videoWidth > 0)
    return {
      cardCount: cards.length,
      boundedCovers: covers.length > 0 && covers.every((media) => {
        const cover = media.closest('.moment-cover')
        const bounds = cover.getBoundingClientRect()
        const ratio = bounds.width / bounds.height
        const expected = { landscape: 4 / 3, portrait: 3 / 4, square: 1 }[cover.dataset.coverShape]
        return !!expected && Math.abs(ratio - expected) < 0.02
      }),
      duplicateTags: [...document.querySelectorAll('.moment-card-tags')].some((group) => {
        const tags = [...group.querySelectorAll('a')].map((link) => link.textContent.trim())
        return new Set(tags).size !== tags.length
      }),
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      textCardHasCover: !!textCard?.querySelector('.moment-cover'),
      textCopyBounded: !!textCopy && Number(copyStyle.getPropertyValue('-webkit-line-clamp')) === 5 && textCopy.getBoundingClientRect().height > 0 && textCopy.getBoundingClientRect().height <= Number.parseFloat(copyStyle.lineHeight) * 5 + 2,
      textCardNaturalHeight: !!bodyBounds && bodyBounds.height > 0 && Number.parseFloat(bodyStyle.minHeight) === 0 && Math.abs(bodyBounds.bottom - contentBottom - Number.parseFloat(bodyStyle.paddingBottom) - Number.parseFloat(bodyStyle.borderBottomWidth)) <= 2,
      textReadLink: !!readLink && readLink.getAttribute('href') === '/moments/skyblog4-e2e-text' && !!readLink.textContent.trim() && readLink.getBoundingClientRect().height > 0,
      sidebarWidth,
      expectedSidebarWidth: document.documentElement.dataset.sidebarDensity === 'compact' ? 220 : 240,
    }
  })()`)
  check('桌面首页包含六类 E2E 瞬间', home.cardCount >= 6, `${home.cardCount}`)
  check('桌面首页无横向溢出', !home.overflowX)
  check('已加载照片和视频封面使用对应的有限比例', home.boundedCovers)
  check('纯文本摘要最多五行且卡片没有伪封面或留白占位', home.textCopyBounded && home.textCardNaturalHeight && !home.textCardHasCover)
  check('纯文本卡片具有可见的阅读全文入口', home.textReadLink)
  check('桌面导航宽度遵循默认或紧凑配置', Math.abs(home.sidebarWidth - home.expectedSidebarWidth) < 1, `${home.sidebarWidth}px`)
  check('卡片标签不重复', !home.duplicateTags)
  check('卡片零赞只显示爱心，计数和触点仍可访问', await evaluate(`(() => {
    const buttons = [...document.querySelectorAll('.moment-upvote-button')]
    return buttons.length > 0 && buttons.every(button => {
      const count = button.dataset.upvoteCount
      const value = button.querySelector('[data-upvote-count]')
      return button.offsetWidth >= 44 && button.offsetHeight >= 44 && !!button.querySelector('svg')?.getClientRects().length
        && value?.textContent === count && button.getAttribute('aria-label')?.includes(count)
        && (value.getClientRects().length > 0) === (Number(count) > 0)
    })
  })()`))

  const themeBefore = await evaluate(`({ dark: document.documentElement.classList.contains('dark'), duration: getComputedStyle(document.documentElement).getPropertyValue('--duration-theme').trim(), viewTransition: typeof document.startViewTransition === 'function' })`)
  await click('[data-theme-toggle]')
  await delay(80)
  const themeMiddle = await evaluate(`document.documentElement.classList.contains('is-theme-transitioning')`)
  await delay(560)
  const themeAfter = await evaluate(`document.documentElement.classList.contains('dark')`)
  check('主题切换使用浏览器 View Transition 能力', themeBefore.viewTransition)
  check('主题过渡时长为 520ms', themeBefore.duration === '.52s' || themeBefore.duration === '0.52s', themeBefore.duration)
  check('暗亮色切换生效且过渡状态持续', themeBefore.dark !== themeAfter && themeMiddle)

  const homeTimeOrigin = await evaluate('performance.timeOrigin')
  await click('a[href="/moments/skyblog4-e2e-gallery"][data-open-moment]')
  await waitForMoment('skyblog4-e2e-gallery', '图集详情层')
  const gallery = await evaluate(`(() => {
    const modal = document.querySelector('[role=dialog][aria-modal=true]')
    const bounds = modal.getBoundingClientRect()
    const side = modal.querySelector('.moment-detail-side').getBoundingClientRect()
    return {
      ajax: performance.timeOrigin === ${homeTimeOrigin},
      counter: modal.querySelector('[data-moment-gallery-position]')?.textContent.trim(),
      toolbarCounter: modal.querySelector('[data-sheet-media-position]')?.textContent.trim(),
      closeHeight: modal.querySelector('.sheet-toolbar [data-close-sheet]')?.getBoundingClientRect().height,
      focusInside: modal === document.activeElement || modal.contains(document.activeElement),
      slides: modal.querySelectorAll('[data-moment-gallery-slide]').length,
      visibleDots: [...modal.querySelectorAll('[data-moment-gallery-go]')].filter((dot) => !dot.hidden).length,
      boundedPanel: bounds.width <= 1200 && bounds.left >= 32 && innerWidth - bounds.right >= 32,
      sideWidth: side.width,
      mediaContain: [...modal.querySelectorAll('.moment-gallery-slide > img, .moment-gallery-slide > video')].every((media) => getComputedStyle(media).objectFit === 'contain'),
    }
  })()`)
  check('瞬间详情通过 AJAX 打开并保持原页面', gallery.ajax)
  check('十二图详情仅显示七个分页点', gallery.slides === 12 && gallery.visibleDots === 7, `${gallery.slides}/${gallery.visibleDots}`)
  check('详情层初始焦点在弹层内', gallery.focusInside)
  check('桌面详情具有44px关闭入口和媒体位置', gallery.closeHeight >= 44 && gallery.toolbarCounter === '1 / 12')
  check('桌面详情限制最大宽度和外边距', gallery.boundedPanel)
  check('桌面详情阅读侧栏保持340至380px', gallery.sideWidth >= 339.5 && gallery.sideWidth <= 380.5, `${gallery.sideWidth}px`)
  check('详情照片和视频保持完整显示', gallery.mediaContain)
  await waitFor("document.querySelector('.moment-sheet-panel comment-widget')?.shadowRoot?.childElementCount", '评论组件挂载')
  await press('Tab', 'Tab', 9, 8)
  check('初始反向Tab可达评论Shadow DOM中的末项', await evaluate(`(() => {
    let active = document.activeElement
    const host = active
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
    return host?.localName === 'comment-widget' && active !== host
  })()`))
  await press('Tab', 'Tab', 9)
  check('末项Tab返回阅读栏关闭按钮', await evaluate("document.activeElement?.matches('.sheet-toolbar [data-close-sheet]')"))
  await click('[data-moment-gallery-step="next"]')
  await waitFor("document.querySelector('[data-moment-gallery-position]')?.textContent.trim() === '2 / 12'", '图库切换到第二项')
  check('图库下一项与计数同步', true)
  check('阅读栏媒体位置同步', await evaluate("document.querySelector('[data-sheet-media-position]')?.textContent.trim() === '2 / 12'"))
  await click('.sheet-toolbar [data-close-sheet]')
  await waitFor("location.pathname === '/' && !document.querySelector('[role=dialog][aria-modal=true]')", '关闭图集详情')
  const focusRestored = await evaluate(`document.activeElement?.getAttribute('href') === '/moments/skyblog4-e2e-gallery'`)
  check('显式关闭详情并恢复卡片焦点', focusRestored)

  await click('a[href="/moments/skyblog4-e2e-text"][data-open-moment]')
  await waitForMoment('skyblog4-e2e-text', '纯文本详情层')
  await waitFor(`(() => {
    const comments = document.querySelector('.moment-sheet-panel comment-widget')?.shadowRoot
    const composedText = (root) => {
      let text = root.textContent || ''
      root.querySelectorAll('*').forEach((element) => { if (element.shadowRoot) text += composedText(element.shadowRoot) })
      return text
    }
    return comments && composedText(comments).includes('评论写入自动验证')
  })()`, '评论组件加载样本评论')
  check('评论组件在 AJAX 详情中加载真实评论', true)
  const textDetail = await evaluate(`(() => {
    const modal = document.querySelector('[role=dialog][aria-modal=true]')
    return {
      hasGallery: !!modal.querySelector('[data-moment-gallery]'),
      textOnly: modal.classList.contains('moment-sheet-panel--text-only'),
    }
  })()`)
  check('纯文本详情使用无图库单栏布局', textDetail.textOnly && !textDetail.hasGallery)
  await press('Escape', 'Escape', 27)
  await waitFor("location.pathname === '/' && !document.querySelector('[role=dialog][aria-modal=true]')", '关闭纯文本详情')

  await click('a[href="/moments/skyblog4-e2e-missing-author"][data-open-moment]')
  await waitForMoment('skyblog4-e2e-missing-author', '缺失作者详情')
  const missingAuthor = await evaluate(`(() => {
    const modal = document.querySelector('[role=dialog][aria-modal=true]')
    return { fallback: modal?.textContent.includes('已删除用户'), focusInside: !!modal && (modal === document.activeElement || modal.contains(document.activeElement)) }
  })()`)
  check('缺失作者显示删除用户占位且不破坏焦点', missingAuthor.fallback && missingAuthor.focusInside)
  await press('Escape', 'Escape', 27)
  await waitFor("location.pathname === '/' && !document.querySelector('[role=dialog][aria-modal=true]')", '关闭缺失作者详情')

  await viewport(1024, 768)
  await click('a[href="/moments/skyblog4-e2e-gallery"][data-open-moment]')
  await waitForMoment('skyblog4-e2e-gallery', '窄桌面详情')
  const narrow = await evaluate(`(() => {
    const modal = document.querySelector('[role=dialog][aria-modal=true]')
    const gallery = modal.querySelector('[data-moment-gallery]').getBoundingClientRect()
    const side = modal.querySelector('.moment-detail-side').getBoundingClientRect()
    return { galleryWidth: gallery.width, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth, sideWidth: side.width }
  })()`)
  check('1024px 阅读侧栏保持340至380px并为媒体保留空间', narrow.galleryWidth > narrow.sideWidth && narrow.sideWidth >= 339.5 && narrow.sideWidth <= 380.5, `${narrow.galleryWidth}/${narrow.sideWidth}`)
  check('1024px 详情无横向溢出', !narrow.overflowX)
  await press('Escape', 'Escape', 27)
  await waitFor("location.pathname === '/' && !document.querySelector('[role=dialog][aria-modal=true]')", '关闭窄桌面详情')

  for (const size of [
    { height: 820, width: 1280 },
    { height: 900, width: 768 },
    { height: 740, width: 320 },
  ]) {
    await viewport(size.width, size.height)
    await navigate('/')
    const responsive = await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-moment-card]')]
      return {
        cards: cards.length,
        datedFixtures: cards.filter((card) => card.dataset.momentUrl?.startsWith('/moments/skyblog4-e2e-') && card.querySelector('.moment-card-date')).length,
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        pageWidth: document.querySelector('#page-root')?.getBoundingClientRect().width || 0,
        metadataFits: cards.every((card) => {
          const owner = card.querySelector('.moment-owner')?.getBoundingClientRect()
          const statsElement = card.querySelector('.moment-stats')
          const stats = statsElement?.getBoundingClientRect()
          const hasStats = statsElement && [...statsElement.children].some((child) => child.getBoundingClientRect().height > 0)
          const date = card.querySelector('.moment-card-date')
          const bounds = card.getBoundingClientRect()
          const dateBounds = date?.getBoundingClientRect()
          if (!owner || !stats) return false
          const sameRow = owner.right <= stats.left + 1
            && (!hasStats || Math.min(owner.bottom, stats.bottom) > Math.max(owner.top, stats.top))
          const wrapped = innerWidth < 360 && hasStats && stats.top >= owner.bottom
          return (sameRow || wrapped) && owner.width > 0
            && [owner, stats].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
              && rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1)
            && (!date || (!date.closest('.moment-stats') && dateBounds.height > 0 && date.scrollWidth <= date.clientWidth + 1
              && dateBounds.left >= bounds.left - 1 && dateBounds.right <= bounds.right + 1))
        }),
      }
    })()`)
    check(`${size.width}px 首页布局完整且无横向溢出`, responsive.cards >= 6 && responsive.pageWidth > 0 && !responsive.overflowX, `${responsive.cards}/${responsive.pageWidth}`)
    check(`${size.width}px 作者与互动无重叠或越界且独立日期可见`, responsive.metadataFits && responsive.datedFixtures >= 6)
    if (size.width === 768) {
      await click('a[href="/moments/skyblog4-e2e-gallery"][data-open-moment]')
      await waitForMoment('skyblog4-e2e-gallery', '平板图集详情')
      await verifyVerticalMomentDetail('768px ')
      await press('Escape', 'Escape', 27)
      await waitFor("location.pathname === '/' && !document.querySelector('[role=dialog][aria-modal=true]')", '关闭平板详情')
    }
  }

  await viewport(390, 844)
  await navigate('/')
  const mobileHome = await evaluate(`(() => {
    const cards = [...document.querySelectorAll('[data-moment-card]')]
    return { cardCount: cards.length, maxCardWidth: Math.max(...cards.map((card) => card.getBoundingClientRect().width)), overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth }
  })()`)
  check('390px 首页双列卡片自然收窄', mobileHome.cardCount >= 6 && mobileHome.maxCardWidth < 190, `${mobileHome.maxCardWidth}px`)
  check('390px 首页无横向溢出', !mobileHome.overflowX)
  await click('a[href="/moments/skyblog4-e2e-gallery"][data-open-moment]')
  await waitForMoment('skyblog4-e2e-gallery', '移动端图集详情')
  const mobileDetail = await verifyVerticalMomentDetail('390px ')
  check('390px 详情宽度不超过视口', mobileDetail.modalWidth <= 390, `${mobileDetail.modalWidth}px`)
  check('移动端返回及主题互动目标至少44px', await evaluate(`(() => {
    const modal = document.querySelector('[role=dialog]')
    const back = modal.querySelector('.sheet-toolbar [data-close-sheet]')
    const original = modal.querySelector('.sheet-toolbar a')
    const position = modal.querySelector('[data-sheet-media-position]')
    return back?.querySelector('.sheet-back-label.sr-only')?.textContent.trim() === '返回'
      && back.querySelector('.sheet-back-icon').offsetWidth > 0 && !back.querySelector('.sheet-close-icon').offsetWidth
      && original?.getAttribute('aria-label') === '打开原文' && original.pathname === location.pathname
      && !!original.querySelector('svg') && position.textContent.trim() === '1 / 12'
      && Math.abs(position.getBoundingClientRect().left + position.offsetWidth / 2 - innerWidth / 2) <= 1
      && [...modal.querySelectorAll('.sheet-toolbar-action, .content-action-button, .moment-share-button, .moment-gallery-dot')]
      .filter((element) => !element.hidden).every((element) => {
        const rect = element.getBoundingClientRect()
        return rect.width >= 44 && rect.height >= 44
      })
  })()`))
  const accessibility = await evaluate(accessibilityExpression)
  check('详情及插件 Shadow DOM 无重复 ID', accessibility.duplicateIds === 0, `${accessibility.duplicateIds}`)
  check('详情及插件图片均有 alt', accessibility.missingAlts === 0, `${accessibility.missingAlts}`)
  check('详情及插件控件均有可访问名称', accessibility.unnamedControls === 0, `${accessibility.unnamedControls}`)
  check('移动端模态焦点保持在详情层', accessibility.focusInsideModal)
  await click('.sheet-toolbar [data-close-sheet]')
  await waitFor("location.pathname === '/' && !document.querySelector('[role=dialog][aria-modal=true]')", '关闭移动端详情')

  const mobileTimeOrigin = await evaluate('performance.timeOrigin')
  const navigationRequests = "performance.getEntriesByType('resource').filter(r => r.name.includes('/assets/navigation-')).length"
  check('首页和瞬间阅读未提前加载 Swup', await evaluate(navigationRequests) === 0)
  await click('[data-view=album]')
  await waitFor("document.querySelector('#life-feed .album') && document.querySelector('[data-view=album]').ariaPressed === 'true'", '手机影集')
  const album = await evaluate(`(() => {
    const grid = document.querySelector('#life-feed .album')
    const covers = [...grid.querySelectorAll('.moment-cover > img, .moment-cover > video')]
    const cards = [...grid.children].filter(card => card.getClientRects().length > 0)
    return getComputedStyle(grid).gridTemplateColumns.split(' ').length === 3
      && covers.length >= 3 && cards.length === covers.length
      && cards.every((card, index) => {
        const link = card.querySelector('a[data-open-moment]')
        const rect = link.getBoundingClientRect()
        return link.contains(covers[index]) && Math.abs(rect.width - rect.height) < 1
          && !card.querySelector('.moment-card-body').getClientRects().length
      })
  })()`)
  check('影集按原顺序只展示三列正方形照片和视频封面', album)
  await click('.album a[href="/moments/skyblog4-e2e-gallery"]')
  await waitForMoment('skyblog4-e2e-gallery', '影集打开瞬间')
  await evaluate('history.back(); true')
  await waitFor("location.pathname === '/' && !document.querySelector('[role=dialog]')", '影集后退')
  check('关闭瞬间后焦点回到原影集封面', await evaluate("document.activeElement?.matches('.album .moment-cover')"))
  await send('Page.reload')
  await waitFor(`performance.timeOrigin !== ${mobileTimeOrigin} && document.querySelector('#life-feed .album')`, '刷新保留影集')
  check('刷新后保留影集视图', await evaluate("document.querySelector('[data-view=album]').ariaPressed === 'true'"))
  await waitFor("document.readyState === 'complete' && (!history.state?.scrollY || scrollY > 0)", '刷新后还原阅读位置')
  check('还原滚动不会误收起底栏', await evaluate("!document.querySelector('.mobile-app-dock.is-folded')"))
  const archiveTimeOrigin = await evaluate('performance.timeOrigin')
  await evaluate("window.skyVisits = 0; document.addEventListener('swup:page:view', () => window.skyVisits++); true")
  await click('a[href="/archives"][data-pjax]')
  await waitFor("location.pathname === '/archives' && document.querySelector('.archive-page')", 'PJAX 归档页')
  const archive = await evaluate(`({ heading: document.querySelector('.archive-heading h1')?.textContent.trim(), overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth, sameDocument: performance.timeOrigin === ${archiveTimeOrigin} })`)
  check('归档入口使用 PJAX 且保留文档上下文', archive.sameDocument && archive.heading === '文章归档')
  check('移动端归档无横向溢出', !archive.overflowX)
  const postLink = '.archive-entry[data-open-post]'
  const postUrl = await evaluate(`document.querySelector('${postLink}')?.href`)
  if (!postUrl || new URL(postUrl).origin !== baseUrl.origin) throw new Error('归档需要一篇可直达的本站公开文章')
  await click(postLink)
  await waitFor(`location.href === ${JSON.stringify(postUrl)} && document.querySelector('.sheet-panel .sheet-content h1')`, '文章详情层')
  const post = await evaluate(`(async () => {
    const response = await fetch(location.href, { redirect: 'error' })
    const original = new DOMParser().parseFromString(await response.text(), 'text/html')
    const panel = document.querySelector('.sheet-panel')
    const author = original.querySelector('[data-sheet-author]')?.innerHTML.trim()
    const title = original.querySelector('[data-sheet-title]')?.textContent.trim()
    return {
      sameAuthor: response.ok && !!author && author === panel.querySelector('.sheet-author')?.innerHTML.trim(),
      sameTitle: !!title && title === panel.querySelector('h1').textContent.trim(),
      sameDocument: performance.timeOrigin === ${archiveTimeOrigin},
    }
  })()`)
  check('文章通过 AJAX 打开并保留原文标题', post.sameDocument && post.sameTitle)
  check('文章弹层完整保留原文作者栏', post.sameAuthor)
  await click('.sheet-toolbar [data-close-sheet]')
  await waitFor("location.pathname === '/archives' && !document.querySelector('[role=dialog]')", '关闭文章详情')
  check('返回归档后焦点恢复且滚动解锁', await evaluate(`document.activeElement?.href === ${JSON.stringify(postUrl)}
    && !document.body.classList.contains('no-scroll') && !document.querySelector('#page-root').inert`))
  await evaluate('history.back(); true')
  await waitFor("location.pathname === '/' && document.querySelectorAll('[data-moment-card]').length >= 6", 'PJAX 后退首页')
  const backPreserved = await evaluate(`performance.timeOrigin === ${archiveTimeOrigin}`)
  check('PJAX 后退恢复首页且不整页刷新', backPreserved)

  await waitFor("document.querySelector('#life-feed .album') && window.skyVisits === 2", 'Swup 返回影集')
  check('Swup 只加载一次，页面后退保留影集', await evaluate(navigationRequests) === 1)
  await click('[data-view=daily]')
  await waitFor("document.querySelector('#life-feed [data-masonry-laid-out]')", '日常瀑布流恢复')
  check('日常恢复文本卡片和互动按钮', await evaluate(`[...document.querySelectorAll('#life-feed .moment-card-body')].every(el => el.getClientRects().length)
    && !!document.querySelector('#life-feed .moment-card--text [data-upvote]')`))
  await click('a[href="/moments/skyblog4-e2e-gallery"][data-open-moment]')
  await waitForMoment('skyblog4-e2e-gallery', 'Swup 返回后重开瞬间')
  await evaluate('history.back(); true')
  await waitFor("!document.querySelector('[role=dialog]')", '返回日常')
  await evaluate('history.forward(); true')
  await waitForMoment('skyblog4-e2e-gallery', '前进恢复瞬间')
  check('弹层前进后退不触发整页切换', await evaluate("window.skyVisits === 2 && !!document.querySelector('#life-feed')"))
  // 手机零评论场景需先打开邀请，插件进入视口后才会挂载。
  if (await evaluate("document.querySelector('.moment-sheet-panel [data-comment-invite]')?.offsetHeight")) {
    await click('.moment-sheet-panel [data-comment-invite]')
  }
  await evaluate("document.querySelector('.moment-sheet-panel .moment-comments').scrollIntoView({ block: 'center' })")
  await waitFor("document.querySelector('.moment-sheet-panel comment-widget')?.shadowRoot?.childElementCount", '前进后滚到评论区')
  check('前进恢复瞬间后评论只挂载一次', await evaluate("document.querySelectorAll('.moment-sheet-panel comment-widget').length === 1"))
  await press('Escape', 'Escape', 27)
  await waitFor("location.pathname === '/' && !document.querySelector('[role=dialog]')", '前进后关闭瞬间')

  // 在第一个页面仍等待响应时点击另一个入口。封锁首个请求，确保能重现慢网竞态。
  await evaluate(`(() => {
    const fetchPage = window.fetch
    window.restoreFetch = () => { window.fetch = fetchPage }
    window.fetch = (url, options) => {
      if (new URL(url, location.href).pathname !== '/moments') return fetchPage(url, options)
      window.slowVisit = options.signal
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
      })
    }
  })()`)
  try {
    await click('.home-feed-heading a')
    await waitFor('window.slowVisit', '首次切页等待响应')
    await click('[data-nav="archives"]')
    await waitFor("document.querySelector('.archive-page') && !document.documentElement.classList.contains('is-pjax-loading')", '第二次导航生效')
    check('连续切页取消旧请求并保留当前文档', await evaluate(`window.slowVisit?.aborted && performance.timeOrigin === ${archiveTimeOrigin}`))
    await evaluate('history.back(); true')
    await waitFor("document.querySelector('#life-feed') && !document.documentElement.classList.contains('is-pjax-loading')", '连续切页后返回首页')
    check('被取消的导航不占用历史记录', await evaluate("location.pathname === '/' && window.skyVisits === 4"))
  } finally {
    await evaluate('window.restoreFetch?.()')
  }

  // 弹层 URL 刷新后是直达页。即使尚未加载 Swup，后退也须恢复正确的列表。
  await click('[data-view=album]')
  await click('.album a[href="/moments/skyblog4-e2e-gallery"]')
  await waitForMoment('skyblog4-e2e-gallery', '影集详情刷新前')
  await send('Page.reload')
  await waitFor(`performance.timeOrigin !== ${archiveTimeOrigin} && document.readyState === 'complete'
    && document.querySelector('.moment-detail-side')`, '详情刷新后直达原文')
  check('刷新详情 URL 后恢复独立原文页', await evaluate("!history.state.sheet && history.state.route === location.href && !document.querySelector('[role=dialog]')"))
  await evaluate('history.back(); true')
  await waitFor("location.pathname === '/' && document.querySelector('#life-feed .album')", '原文后退回影集')
  check('直达原文后退恢复影集内容与地址', await evaluate("!document.querySelector('.moment-detail-side') && history.state.route === location.href"))

  // 个人主页：按图集卡片实际提供的作者入口进入，不假设固定用户名或所有卡片都有主页。
  await viewport(1440, 900)
  await navigate('/')
  // 上一步可能把影集视图留在历史状态里，作者入口只在日常卡片正文中可见。
  if (await evaluate("document.querySelector('[data-view=album]')?.ariaPressed === 'true'")) await click('[data-view=daily]')
  const authorLink = '[data-moment-url="/moments/skyblog4-e2e-gallery"] a[data-author-link][data-pjax]'
  await waitFor(`document.querySelector(${JSON.stringify(authorLink)})`, '图集作者入口')
  const author = await evaluate(`(() => {
    const entry = document.querySelector(${JSON.stringify(authorLink)})
    const missing = document.querySelector('[data-moment-url="/moments/skyblog4-e2e-missing-author"]')
    const cover = missing?.querySelector('.moment-cover img, .moment-cover video')
    const valid = (link) => {
      const url = new URL(link.getAttribute('href'), location.href)
      const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
      return url.origin === location.origin && parts.length === 2 && parts[0] === 'authors' && !!parts[1]
        && link.getClientRects().length > 0 && !!link.querySelector('img, video, .moment-owner-avatar')
    }
    return {
      detail: entry.matches('[data-open-moment]') || !!entry.closest('[data-open-moment]'),
      href: entry.href,
      missing: !!missing,
      missingCover: cover ? new URL(cover.getAttribute('src'), location.href).href : null,
      missingLink: !!missing && [...missing.querySelectorAll('a[href]')].some((link) => new URL(link.getAttribute('href'), location.href).pathname.startsWith('/authors/')),
      others: [...document.querySelectorAll('[data-moment-card] a[data-author-link][data-pjax]')].filter((link) => link !== entry).map(valid),
      valid: valid(entry),
    }
  })()`)
  check('图集作者入口指向作者主页且不误开瞬间', author.valid && !author.detail, new URL(author.href).pathname)
  check('其他实际提供的作者主页入口均有效', author.others.every(Boolean))
  check('缺失作者瞬间保留封面且不提供作者主页入口', author.missing && !!author.missingCover && !author.missingLink)
  if (!author.valid) throw new Error('图集瞬间缺少有效的作者主页入口')
  const authorUrl = new URL(author.href)

  await evaluate("window.skyVisits = 0; document.addEventListener('swup:page:view', () => window.skyVisits++); true")
  const profileOrigin = await evaluate('performance.timeOrigin')
  await click(authorLink)
  await waitFor(`location.pathname === ${JSON.stringify(authorUrl.pathname)}
    && document.querySelector('[data-author-profile] [data-profile-grid] a[data-open-moment]') && window.skyVisits === 1`, 'Swup 个人主页', 12000)
  const profile = await evaluate(`(() => {
    const root = document.querySelector('[data-author-profile]')
    const grid = root.querySelector('[data-profile-grid]')
    const tiles = [...grid.querySelectorAll('a[data-open-moment]')].filter((link) => link.getClientRects().length > 0)
    const cover = ${JSON.stringify(author.missingCover)}
    const path = (link) => new URL(link.href).pathname
    return {
      album: document.querySelector('#profile-tab-album')?.checked === true,
      gallery: tiles.some((link) => path(link) === '/moments/skyblog4-e2e-gallery'),
      missingCover: !!cover && [...grid.querySelectorAll('img, video')].some((media) => media.src === cover),
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      profile: root.getClientRects().length > 0,
      sameDocument: performance.timeOrigin === ${profileOrigin},
      sheet: !!document.querySelector('[role=dialog][aria-modal=true]'),
      text: tiles.some((link) => path(link) === '/moments/skyblog4-e2e-text'),
      tiles: tiles.length,
      valid: tiles.every((link) => new URL(link.href).origin === location.origin && path(link).startsWith('/moments/') && !!link.querySelector('img, video')),
    }
  })()`)
  check('作者入口通过 Swup 打开个人主页且不误开瞬间', profile.sameDocument && !profile.sheet)
  check('个人主页影集只收录本人有封面的瞬间', profile.profile && profile.album && profile.tiles >= 1 && profile.gallery && profile.valid && !profile.text, `${profile.tiles}`)
  check('个人主页影集不混入缺失作者的瞬间', !profile.missingCover)
  check('个人主页无横向溢出', !profile.overflowX)
  check('作者统计有可见标签、真实数字和装饰图标', await evaluate(`(() => {
    const stats = [...document.querySelectorAll('.profile-stat')]
    return stats.length > 0 && stats.every(item => item.querySelector('svg[aria-hidden=true]')
      && item.querySelector('.profile-stat-label')?.offsetWidth > 0
      && Number.isInteger(Number(item.querySelector('strong')?.textContent))
      && item.scrollWidth <= item.clientWidth + 1)
  })()`))

  // 影集里的视频格需要真实画面或有效海报，先滚动进视口再判断，避免把空白格当成正常封面。
  const profileVideo = await evaluate(`(() => {
    const video = document.querySelector('[data-profile-grid] video')
    if (!video) return null
    const tile = video.closest('a[data-open-moment]')
    video.scrollIntoView({ behavior: 'instant', block: 'center' })
    const bounds = video.getBoundingClientRect()
    return {
      inViewport: bounds.bottom > 0 && bounds.top < innerHeight && bounds.right > 0 && bounds.left < innerWidth,
      poster: video.getAttribute('poster'),
      src: video.currentSrc || video.src,
      videoTile: !!tile?.querySelector('.profile-tile-badge--video'),
    }
  })()`)
  if (profileVideo) {
    const posterValid = !!profileVideo.poster && await evaluate(`new Promise((resolve) => {
      const image = new Image()
      image.onload = () => resolve(image.naturalWidth > 0)
      image.onerror = () => resolve(false)
      image.src = ${JSON.stringify(new URL(profileVideo.poster, baseUrl).href)}
    })`)
    const videoReady = await waitFor(`(() => {
      const video = document.querySelector('[data-profile-grid] video')
      return !!video && video.videoWidth > 0
    })()`, '个人主页影集视频画面', 8000).then(() => true).catch(() => false)
    if (videoReady) check('作者影集的视频标记显示真实时长', await evaluate(`(() => {
      const video = document.querySelector('[data-profile-grid] video')
      const tile = video.closest('a')
      const badge = document.getElementById(tile.getAttribute('aria-describedby'))
      const time = badge?.querySelector('time')
      return tile.contains(badge) && !!time?.offsetWidth && time.dateTime === 'PT' + Math.round(video.duration) + 'S'
        && time.scrollWidth <= time.clientWidth + 1
    })()`))
    const videoState = await evaluate(`(() => {
      const video = document.querySelector('[data-profile-grid] video')
      const bounds = video.getBoundingClientRect()
      return {
        inViewport: bounds.bottom > 0 && bounds.top < innerHeight && bounds.width > 0 && bounds.height > 0,
        readyState: video.readyState,
        videoWidth: video.videoWidth,
      }
    })()`)
    check('个人主页影集视频格显示真实画面或有效海报且不留空白', profileVideo.videoTile
      && profileVideo.inViewport && videoState.inViewport && (posterValid || (videoReady && videoState.videoWidth > 0)),
    `${videoState.videoWidth}px · readyState ${videoState.readyState} · poster ${posterValid}`)
  }

  // 文章页签显示时，短列表可能已在自动续页范围内，切换前记下服务端首批链接。
  const firstBatch = await evaluate(`(() => ({
    items: [...document.querySelectorAll('[data-profile-posts] a[data-open-post]')].map(link => link.href),
    next: document.querySelector('[data-profile-posts] a[rel=next]')?.href,
  }))()`)
  await click('label[for="profile-tab-posts"]')
  await waitFor(`document.querySelector('#profile-tab-posts')?.checked
    && [...document.querySelectorAll('[data-profile-posts] a[data-open-post]')].some((link) => link.getClientRects().length > 0)`, '个人主页文章页签')
  const posts = await evaluate(`(() => {
    const links = [...document.querySelectorAll('[data-profile-posts] a[data-open-post]')].filter((link) => link.getClientRects().length > 0)
    return {
      links: links.length,
      valid: links.every((link) => link.href.startsWith(location.origin) && !!link.textContent.trim()) }
  })()`)
  check('文章页签展示可直达的文章列表', posts.links >= 1 && posts.valid, `${posts.links}`)
  const firstPost = await evaluate("document.querySelector('[data-profile-posts] a[data-open-post]')?.href")
  await click('[data-profile-posts] a[data-open-post]')
  await waitFor(`location.href === ${JSON.stringify(firstPost)} && document.querySelector('.sheet-panel .sheet-content h1')`, '个人主页文章详情')
  check('个人主页文章通过 AJAX 打开且不离开文档', await evaluate(`performance.timeOrigin === ${profileOrigin}`))
  await click('.sheet-toolbar [data-close-sheet]')
  await waitFor(`location.pathname === ${JSON.stringify(authorUrl.pathname)} && !document.querySelector('[role=dialog]')
    && document.querySelector('#profile-tab-posts')?.checked
    && [...document.querySelectorAll('[data-profile-posts] a[data-open-post]')].some((link) => link.getClientRects().length > 0)`, '关闭个人主页文章详情')
  check('关闭文章详情回到文章页签并恢复焦点', await evaluate(`document.activeElement?.href === ${JSON.stringify(firstPost)}`))

  if (firstBatch.next) {
    await evaluate("scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })")
    await waitFor(`document.querySelectorAll('[data-profile-posts] a[data-open-post]').length > ${firstBatch.items.length}`, '文章列表自动续页', 12000)
    const combined = await evaluate("[...document.querySelectorAll('[data-profile-posts] a[data-open-post]')].map(link => link.href)")
    check('续页保留首批文章，追加内容不重复', firstBatch.items.every((href, index) => combined[index] === href)
      && new Set(combined).size === combined.length)
    check('续页保留地址、文章页签和文档', await evaluate(`location.href === ${JSON.stringify(authorUrl.href)}
      && performance.timeOrigin === ${profileOrigin} && window.skyVisits === 1
      && document.querySelector('#profile-tab-posts')?.checked
      && history.state.feedPages?.[0] === ${JSON.stringify(firstBatch.next)}`))

    await navigate(firstBatch.next)
    const second = await evaluate("[...document.querySelectorAll('[data-profile-posts] a[data-open-post]')].map(link => link.href)")
    check('第二页可直达，内容与追加结果一致且能回到上一页', second.length > 0
      && second.every((href, index) => href === combined[firstBatch.items.length + index])
      && await evaluate("document.querySelector('#profile-tab-posts')?.checked && !!document.querySelector('[data-profile-posts] a[rel=prev]')"))
    const secondOrigin = await evaluate('performance.timeOrigin')
    await click('[data-profile-posts] a[rel=prev]')
    await waitFor(`location.href === ${JSON.stringify(authorUrl.href)}
      && !document.documentElement.classList.contains('is-pjax-loading')
      && document.querySelector('#profile-tab-posts')?.checked`, '直达第二页后回到作者文章', 12000)
    check('上一页通过 Swup 恢复第一批文章', await evaluate(`performance.timeOrigin === ${secondOrigin}
      && ${JSON.stringify(firstBatch.items)}.every((url, i) => document.querySelectorAll('[data-profile-posts] a[data-open-post]')[i]?.href === url)`))
  }

  await viewport(390, 844)
  await navigate('/')
  await waitFor(`document.querySelector(${JSON.stringify(authorLink)})`, '390px 个人主页作者入口')
  await evaluate("window.skyVisits = 0; document.addEventListener('swup:page:view', () => window.skyVisits++); true")
  const mobileOrigin = await evaluate('performance.timeOrigin')
  await click(authorLink)
  await waitFor(`location.pathname === ${JSON.stringify(authorUrl.pathname)}
    && document.querySelector('[data-author-profile] [data-profile-grid] a[data-open-moment]') && window.skyVisits === 1`, '390px Swup 个人主页', 12000)
  check('390px 作者入口通过 Swup 打开个人主页', await evaluate(`performance.timeOrigin === ${mobileOrigin} && !document.querySelector('[role=dialog][aria-modal=true]')`))
  const mobileGrid = await evaluate(`(() => {
    const grid = document.querySelector('[data-author-profile] [data-profile-grid]')
    return {
      columns: getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }
  })()`)
  check('390px 个人主页影集保持三列且无横向溢出', mobileGrid.columns === 3 && !mobileGrid.overflowX, `${mobileGrid.columns}`)
  await evaluate("window.scrollTo({ top: Math.min(240, Math.max(0, document.documentElement.scrollHeight - innerHeight)), behavior: 'instant' }); true")
  const gridTile = '[data-profile-grid] a[href$="/moments/skyblog4-e2e-gallery"]'
  await click(gridTile)
  await waitForMoment('skyblog4-e2e-gallery', '个人主页照片弹层')
  const openedScroll = await evaluate('Number(history.state?.scrollY) || 0')
  check('个人主页照片通过 AJAX 弹层打开', await evaluate(`performance.timeOrigin === ${mobileOrigin}
    && typeof history.state?.sheet === 'string' && history.state.sheet.includes('/moments/skyblog4-e2e-gallery')`))
  await click('.sheet-toolbar [data-close-sheet]')
  await waitFor(`location.pathname === ${JSON.stringify(authorUrl.pathname)}
    && !document.querySelector('[role=dialog][aria-modal=true]') && Math.abs(window.scrollY - ${openedScroll}) <= 2
    && document.activeElement?.matches(${JSON.stringify(gridTile)})`, '关闭个人主页照片弹层')
  check('关闭照片弹层后焦点回到个人主页照片', await evaluate(`document.activeElement?.getAttribute('href')?.endsWith('/moments/skyblog4-e2e-gallery')`))
  await click(gridTile)
  await waitForMoment('skyblog4-e2e-gallery', '个人主页照片后退前')
  const backScroll = await evaluate('Number(history.state?.scrollY) || 0')
  await evaluate('history.back(); true')
  await waitFor(`location.pathname === ${JSON.stringify(authorUrl.pathname)} && !document.querySelector('[role=dialog]')
    && Math.abs(window.scrollY - ${backScroll}) <= 2`, '后退返回个人主页同一位置')
  check('后退照片弹层后回到个人主页同一位置', await evaluate(`!!document.querySelector('[data-author-profile]') && history.state?.route === location.href`))
  await evaluate('history.back(); true')
  await waitFor(`location.pathname === '/' && document.querySelectorAll('[data-moment-card]').length >= 6 && window.skyVisits === 2`, '个人主页后退首页')
  check('个人主页后退首页保留文档并恢复瞬间列表', await evaluate(`performance.timeOrigin === ${mobileOrigin}
    && !document.querySelector('[data-author-profile]')`), await evaluate('String(window.skyVisits)'))

  // 再走一次首页卡片头像入口，验证文章弹层后退/前进时文章页签与文档状态都保留。
  await viewport(1440, 900)
  await navigate('/')
  if (await evaluate("document.querySelector('[data-view=album]')?.ariaPressed === 'true'")) await click('[data-view=daily]')
  await waitFor(`document.querySelector(${JSON.stringify(authorLink)})`, '首页卡片头像入口')
  const avatarHref = await evaluate(`document.querySelector(${JSON.stringify(authorLink)})?.href || null`)
  if (!avatarHref) throw new Error('首页卡片缺少作者头像入口')
  const avatarUrl = new URL(avatarHref)
  const avatarSelector = `${authorLink} img, ${authorLink} .moment-owner-avatar`
  const avatarVisible = await evaluate(`!!document.querySelector(${JSON.stringify(avatarSelector)})`)
  await evaluate("window.skyVisits = 0; document.addEventListener('swup:page:view', () => window.skyVisits++); true")
  const avatarOrigin = await evaluate('performance.timeOrigin')
  await click(avatarVisible ? avatarSelector : authorLink)
  await waitFor(`location.href === ${JSON.stringify(avatarUrl.href)}
    && document.querySelector('[data-author-profile]') && window.skyVisits === 1`, '首页头像进入作者主页', 12000)
  check('首页卡片头像通过 Swup 进入作者主页', await evaluate(`performance.timeOrigin === ${avatarOrigin}
    && !document.querySelector('[role=dialog][aria-modal=true]')`))
  await click('label[for="profile-tab-posts"]')
  await waitFor(`document.querySelector('#profile-tab-posts')?.checked
    && [...document.querySelectorAll('[data-profile-posts] a[data-open-post]')].some((link) => link.getClientRects().length > 0)`, '头像进入后的文章页签')
  // 先离开主页，避免仅验证开关弹层时仍保留在原页面上的 radio。
  await evaluate('history.back(); true')
  await waitFor("location.pathname === '/' && document.querySelector('#life-feed') && window.skyVisits === 2 && !document.documentElement.classList.contains('is-pjax-loading')", '从作者文章页签回到首页')
  await evaluate('history.forward(); true')
  await waitFor(`location.href === ${JSON.stringify(avatarUrl.href)}
    && window.skyVisits === 3 && !document.documentElement.classList.contains('is-pjax-loading')
    && document.querySelector('[data-profile-posts] a[data-open-post]')?.offsetHeight > 0`, '前进恢复作者文章页签')
  check('离开作者主页后直接前进可恢复文章页签', await evaluate(`performance.timeOrigin === ${avatarOrigin}
    && document.querySelector('#profile-tab-posts')?.checked && !document.querySelector('[role=dialog]')`))

  const avatarPost = await evaluate("document.querySelector('[data-profile-posts] a[data-open-post]')?.href || null")
  if (!avatarPost) throw new Error('作者主页缺少可打开的文章')
  await click('[data-profile-posts] a[data-open-post]')
  await waitFor(`location.href === ${JSON.stringify(avatarPost)}
    && document.querySelector('.sheet-panel .sheet-content h1') && document.querySelector('#profile-tab-posts')?.checked`, '作者文章弹层')
  await evaluate('history.back(); true')
  await waitFor(`location.href === ${JSON.stringify(avatarUrl.href)}
    && window.skyVisits === 3 && !document.querySelector('[role=dialog]')
    && document.querySelector('#profile-tab-posts')?.checked
    && [...document.querySelectorAll('[data-profile-posts] a[data-open-post]')].some((link) => link.getClientRects().length > 0)`, '后退关闭作者文章弹层')
  check('作者文章后退恢复文章页签且不整页刷新', await evaluate(`performance.timeOrigin === ${avatarOrigin}
    && !document.querySelector('[role=dialog]')`))
  await evaluate('history.forward(); true')
  await waitFor(`location.href === ${JSON.stringify(avatarPost)}
    && document.querySelector('.sheet-panel .sheet-content h1') && document.querySelector('#profile-tab-posts')?.checked`, '前进重开作者文章弹层')
  check('作者文章前进重开弹层并保持文章页签', await evaluate(`performance.timeOrigin === ${avatarOrigin}`))
  await click('.sheet-panel a[data-author-link]')
  await waitFor(`location.href === ${JSON.stringify(avatarUrl.href)} && !history.state.sheet
    && !document.querySelector('[role=dialog]') && document.querySelector('#profile-tab-posts')?.checked`, '点作者返回原主页')
  check('弹层中点同一作者只关闭详情，保留原主页和文章焦点', await evaluate(`window.skyVisits === 3
    && performance.timeOrigin === ${avatarOrigin} && document.activeElement.href === ${JSON.stringify(avatarPost)}
    && !document.querySelector('#page-root').inert`))

  await verifyDesktopLayout({ viewport, navigate, evaluate, waitFor, click, press, check, authorUrl: avatarUrl.href })
  await verifyMobileNavigation({ send, evaluate, navigate, viewport, click, press, waitFor, delay, check, authorUrl: avatarUrl.href })
  await verifyFeedback({ evaluate, navigate, viewport, click, press, waitFor, delay, check, authorUrl: avatarUrl.href })
  await verifyMotion({ send, evaluate, navigate, viewport, click, press, waitFor, delay, check })
  await delay(300)
  check('浏览器控制台无警告或错误', browserErrors.length === 0, browserErrors.slice(0, 3).join(' | '))
  removeListener()

  // 刻意阻断脚本会产生 Network 错误，放在正常流程的控制台检查之后。
  await send('Network.enable')
  await send('Network.setCacheDisabled', { cacheDisabled: true })
  await verifyImageRecovery({ client, sessionId, send, evaluate, navigate, viewport, click, waitFor, check })
  await send('Network.setBlockedURLs', { urls: ['*/assets/main-*.js*'] })
  await navigate('/?fallback=html')
  await waitFor("document.querySelector('.moment-cover > img')?.naturalWidth > 0", '无脚本的照片封面')
  check('主脚本加载失败时保留照片、标题与原生链接', await evaluate(`(() => {
    const image = document.querySelector('.moment-cover > img')
    return !!image.closest('a[href]') && getComputedStyle(image).opacity === '1' && getComputedStyle(image).filter === 'none'
      && document.querySelector('[data-life-views]').hidden && document.querySelector('.home-feed-heading h2').offsetHeight > 0
  })()`))
  await click('a[href="/moments/skyblog4-e2e-gallery"][data-open-moment]')
  await waitFor("location.pathname === '/moments/skyblog4-e2e-gallery' && document.querySelector('.moment-detail-side')", '无脚本直达瞬间')
  check('主脚本加载失败时可阅读完整瞬间', await evaluate("!!document.querySelector('.moment-detail-copy')"))

  for (const ext of ['js', 'css']) {
    await send('Network.setBlockedURLs', { urls: [`*/assets/detail-*.${ext}*`] })
    await navigate('/?fallback=detail-' + ext)
    const before = await evaluate('performance.timeOrigin')
    await click('a.moment-cover[href="/moments/skyblog4-e2e-gallery"]')
    await waitFor("location.pathname === '/moments/skyblog4-e2e-gallery' && document.querySelector('#page-root .moment-detail-copy')", '分包故障直达详情')
    check('详情 ' + ext + ' 下载失败时通过原链接进入正文', await evaluate(`performance.timeOrigin !== ${before} && !document.body.classList.contains('no-scroll')`))
  }

  await send('Network.setBlockedURLs', { urls: ['*/assets/navigation-*.js*'] })
  await navigate('/?fallback=navigation')
  await waitFor("document.querySelector('[data-masonry-laid-out]')", '首页主脚本正常工作')
  const fresh = await evaluate('performance.timeOrigin')
  await click('[data-nav="archives"]')
  await waitFor("location.pathname === '/archives' && document.querySelector('.archive-page')", '分包无法加载时直达归档')
  check('Swup 下载失败时自动使用原生导航', await evaluate(`performance.timeOrigin !== ${fresh}`))
  if (chromeLog.includes('FATAL')) check('Chrome 运行无致命错误', false, chromeLog.slice(-500))
}

try {
  await run()
} catch (error) {
  check('浏览器 E2E 完整执行', false, error instanceof Error ? error.message : String(error))
} finally {
  client?.close()
  if (chrome?.kill('SIGTERM')) {
    const timeout = setTimeout(() => chrome.kill('SIGKILL'), 5000)
    await once(chrome, 'close')
    clearTimeout(timeout)
  }
  if (profileDirectory) rmSync(profileDirectory, { force: true, recursive: true, maxRetries: 3 })
}

console.log(`sky-blog-3(ins风) 浏览器 E2E：${baseUrl.href}`)
checks.forEach((item) => console.log(`${item.passed ? 'PASS' : 'FAIL'} ${item.label}${item.detail ? ` — ${item.detail}` : ''}`))
if (checks.some((item) => !item.passed)) process.exit(1)
