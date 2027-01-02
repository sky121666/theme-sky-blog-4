/* @halo-contract plugin=PluginMoments surface=template contract=1.20.1 */
/* @halo-contract plugin=PluginCommentWidget surface=template-tag contract=3.6.0 */
/* @halo-contract plugin=plugin-ncm surface=script-injection contract=1.0.13 */
import { translate, formatMessage } from './messages.js'
import { initialiseContentRuntime } from './content-runtime.js'
import { prepareCommentInvite } from './comment-invite.js'
import { disposeMomentGalleries, gestureAxis, initialiseMomentGalleries } from './moment-gallery.js'
import { initialiseMomentContent } from './moment-content.js'
import { initialiseMomentTags } from './moment-tags.js'
import { cancelMotion, captureSource, playClose, playOpen, reducedMotion } from './sheet-motion.js'

// 文章详情弹层：文章数据来自 Halo，交互沿用原静态站的 Sheet。
const root = () => document.getElementById('sheet-root')
const page = () => document.getElementById('page-root')
const backgroundNodes = () => [
  document.querySelector('aside'),
  document.querySelector('header'),
  document.querySelector('.mobile-app-dock'),
  document.getElementById('music-player-root'),
  page(),
].filter(Boolean)

let openUrl = null
let openKind = null
let triggerElement = null
let triggerFocusOrigin = 'programmatic'
let cleanupTimer = null
let loadingTimer = null
let requestToken = 0
let detailController = null
let heroSource = null
const detailCache = new Map()
const detailCacheLimit = 8
let historyBridge = {
  applyHead: () => {},
  restoreHead: () => {},
  push: () => {},
  back: () => {},
  canGoBack: () => false,
}

export function setSheetHistoryBridge(bridge) {
  historyBridge = bridge
}

export const sheetIsOpen = () => openUrl !== null
export const currentSheetUrl = () => openUrl
export const currentSheetKind = () => openKind

function setBackgroundInert(value) {
  backgroundNodes().forEach((node) => {
    node.inert = value
    if (value) node.setAttribute('aria-hidden', 'true')
    else node.removeAttribute('aria-hidden')
  })
}

function notify(message) {
  window.dispatchEvent(new CustomEvent('skyblog4:notice', { detail: { message, visible: true } }))
}

function cacheKey(kind, url) {
  return `${kind}:${new URL(url, window.location.href).href}`
}

function detailPayload(kind, html) {
  const documentFragment = new DOMParser().parseFromString(html, 'text/html')
  const selector = kind === 'moment' ? '[data-moment-detail]' : '[data-post-detail]'
  return {
    detail: documentFragment.querySelector(selector),
    documentFragment,
  }
}

function readCachedDetail(kind, url) {
  const key = cacheKey(kind, url)
  const cached = detailCache.get(key)
  if (!cached) return null
  detailCache.delete(key)
  detailCache.set(key, cached)
  return detailPayload(kind, cached)
}

function cacheDetail(kind, url, html) {
  const key = cacheKey(kind, url)
  detailCache.delete(key)
  detailCache.set(key, html)
  while (detailCache.size > detailCacheLimit) detailCache.delete(detailCache.keys().next().value)
}

async function fetchDetail(kind, url, signal) {
  const cached = readCachedDetail(kind, url)
  if (cached?.detail) return cached
  const response = await fetch(url, {
    signal,
    headers: {
      Accept: 'text/html',
      'X-Requested-With': 'XMLHttpRequest',
      'X-Pjax': 'true',
    },
  })
  if (!response.ok) throw new Error(`详情加载失败：${response.status}`)

  const html = await response.text()
  const payload = detailPayload(kind, html)
  if (!payload.detail) throw new Error('响应中没有找到详情内容')
  cacheDetail(kind, url, html)
  return payload
}

function renderSheetLoading(kind, token) {
  clearTimeout(loadingTimer)
  loadingTimer = setTimeout(() => {
    const sheetRoot = root()
    if (!sheetRoot || token !== requestToken || openUrl === null || sheetRoot.children.length) return
    const label = kind === 'moment'
      ? translate('momentLoading', '正在加载瞬间')
      : translate('postLoading', '正在加载文章')
    sheetRoot.innerHTML = `
      <div class="sheet-backdrop animate-fade-in" data-close-sheet></div>
      <div class="sheet-loading-positioner">
        <section class="sheet-loading-panel" role="dialog" aria-modal="true" aria-label="${label}" tabindex="-1">
          <span class="sheet-loading-indicator" aria-hidden="true"></span>
          <p>${label}…</p>
          <button type="button" class="sheet-toolbar-action" data-close-sheet>${escapeHtml(translate('sheetCancel', '取消'))}</button>
        </section>
      </div>`
    page()?.classList.add('page-behind')
    document.body.classList.add('no-scroll')
    setBackgroundInert(true)
    sheetRoot.querySelector('.sheet-loading-panel')?.focus()
  }, 140)
}

function articleParts(article) {
  const coverImage = article.querySelector('[data-sheet-cover] img')
  if (coverImage) coverImage.className = 'h-full w-full object-contain'

  // 标题、摘要
  const title = article.querySelector('[data-sheet-title]')?.textContent?.trim()
    || translate('postDetail', '文章详情')
  const excerpt = article.querySelector('[data-sheet-excerpt]')?.textContent?.trim() || ''

  const body = sanitiseSheetBody(article.querySelector('[data-sheet-body]'))

  return {
    title,
    author: article.querySelector('[data-sheet-author]')?.innerHTML || '',
    cover: coverImage?.outerHTML || '',
    excerpt,
    body: body.html || (body.hasInteractiveFallback ? '' : `<p>${escapeHtml(translate('postEmpty', '暂无正文'))}</p>`),
    hasInteractiveFallback: body.hasInteractiveFallback,
    tags: article.querySelector('[data-sheet-tags]')?.outerHTML || '',
    actions: article.querySelector('[data-sheet-actions]')?.outerHTML || '',
    comments: article.querySelector('[data-sheet-comments]')?.outerHTML || '',
  }
}

function sanitiseSheetBody(source) {
  if (!source) return { html: '', hasInteractiveFallback: false }

  const clone = source.cloneNode(true)
  // 阅读层不会触发 Swup 的换页事件，交由原文初始化音乐卡片。
  const cards = clone.querySelectorAll('[data-music-card], [data-ncm-card]')
  let hasInteractiveFallback = cards.length > 0
  cards.forEach(card => card.remove())

  // innerHTML 不会可靠执行脚本，但 style 会泄漏到整个页面；两者都不带入弹层。
  clone.querySelectorAll('script, style').forEach((node) => {
    // Shiki 等插件也会给普通文章注入纯样式，并不代表有交互丢失。
    if (node.localName === 'script') hasInteractiveFallback = true
    node.remove()
  })

  // 未显式适配的 Web Component 在窄弹层中容易失真。保留其可访问的子内容，
  // 空组件（投票、抽奖等）移除，并统一提示到普通文章页查看完整交互。
  clone.querySelectorAll('*').forEach((element) => {
    if (!element.localName.includes('-') || element.localName === 'shiki-code') return
    hasInteractiveFallback = true
    if (element.childNodes.length) element.replaceWith(...element.childNodes)
    else element.remove()
  })

  return { html: clone.innerHTML, hasInteractiveFallback }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function readingToolbar(url, kind, compact = false) {
  const label = kind === 'moment' ? translate('momentTitle', '瞬间') : translate('postDetail', '文章详情')
  const original = escapeHtml(translate('sheetOriginal', '打开原文'))
  const hide = compact ? ' sr-only' : ''
  return `<div class="sheet-toolbar">
    <button type="button" class="sheet-toolbar-action" data-close-sheet>
      <svg class="sheet-back-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M5 12l6 6m-6-6 6-6"/></svg>
      <svg class="sheet-close-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      <span class="sheet-back-label${hide}">${escapeHtml(translate('sheetBack', '返回'))}</span>
      <span class="sheet-close-label${hide}">${escapeHtml(translate('sheetClose', '关闭'))}</span>
    </button>
    <div class="sheet-toolbar-context">
      ${compact ? '' : `<span>${escapeHtml(label)}</span>`}
      ${kind === 'moment' ? '<span data-sheet-media-position hidden></span>' : ''}
    </div>
    <a class="sheet-toolbar-action" href="${escapeHtml(url)}" aria-label="${original}">
      ${compact ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><title>${original}</title><path d="M14 4h6v6M20 4l-9 9m-1-8H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/></svg>` : original}
    </a>
  </div>`
}

function renderSheet(url, article, source) {
  const parts = articleParts(article)
  const titleId = `sheet-title-${Date.now()}`
  const textOnlyClass = parts.cover ? '' : ' sheet-panel--text-only'

  root().innerHTML = `
    <div class="sheet-backdrop animate-fade-in" data-close-sheet></div>
    <div class="sheet-positioner">
      <section class="sheet-panel${textOnlyClass} shadow-sheet animate-sheet-up" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
        ${readingToolbar(url, 'post')}

        <div class="sheet-layout sheet-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain" tabindex="0">
          ${parts.cover ? `<div class="sheet-media relative h-[42dvh] min-h-[230px] max-h-[400px] shrink-0 overflow-hidden bg-black">${parts.cover}</div>` : ''}

          <div class="sheet-copy-pane flex min-w-0 flex-none flex-col">
            <div class="sheet-author flex shrink-0 items-center gap-3 px-4 py-3 sm:px-5 sm:py-4">
              ${parts.author}
            </div>

            <div class="sheet-content min-h-0 flex-1 px-4 pb-4 sm:px-5" tabindex="0">
              <h1 id="${titleId}" class="text-base font-semibold leading-snug text-ink sm:text-lg">${escapeHtml(parts.title)}</h1>
              ${parts.excerpt ? `<p class="post-excerpt-text">${escapeHtml(parts.excerpt)}</p>` : ''}
              ${parts.hasInteractiveFallback ? `<p class="sheet-plugin-note">${escapeHtml(translate('postInteractiveFallback', '部分交互内容请打开原文查看'))}</p>` : ''}
              <div class="prose-xhs mt-3 text-sm leading-relaxed sm:text-[15px]">${parts.body}</div>
              ${parts.tags}
              ${parts.actions}
              ${parts.comments}
            </div>

          </div>
        </div>
      </section>
    </div>
    <p class="sr-only" role="status" aria-live="polite" id="sheet-status"></p>`

  page()?.classList.add('page-behind')
  document.body.classList.add('no-scroll')
  setBackgroundInert(true)
  initialiseContentRuntime(root(), source)
  bindSheetEvents()
  const panel = root().querySelector('.sheet-panel')
  const entrance = playOpen({
    panel,
    backdrop: root().querySelector('.sheet-backdrop'),
    source: heroSource,
    target: root().querySelector('.sheet-media'),
  })
  if (entrance) panel?.classList.remove('animate-sheet-up')
  requestAnimationFrame(() => panel?.focus())
  return url
}

function renderMomentSheet(url, moment, source) {
  const owner = moment.querySelector('.moment-detail-author p')?.textContent?.trim()
    || translate('anonymous', '匿名')
  const label = escapeHtml(formatMessage(
    translate('momentDialog', '{0} 的瞬间详情'),
    { 0: owner },
  ))
  const textOnlyClass = moment.querySelector('.moment-detail-layout--text-only')
    ? ' moment-sheet-panel--text-only'
    : ''

  root().innerHTML = `
    <div class="sheet-backdrop animate-fade-in" data-close-sheet></div>
    <div class="moment-sheet-positioner">
      <section class="moment-sheet-panel${textOnlyClass} shadow-sheet animate-sheet-up" role="dialog" aria-modal="true" aria-label="${label}" tabindex="-1">
        ${readingToolbar(url, 'moment', !!moment.querySelector('[data-moment-gallery-image], [data-moment-gallery-video]'))}
        ${moment.outerHTML}
      </section>
    </div>
    <p class="sr-only" role="status" aria-live="polite" id="sheet-status"></p>`

  page()?.classList.add('page-behind')
  document.body.classList.add('no-scroll')
  setBackgroundInert(true)
  initialiseMomentGalleries(root())
  initialiseMomentContent(root())
  initialiseMomentTags(root())
  const panel = root().querySelector('.moment-sheet-panel')
  // 插件按可见性懒挂载，先确定本次手机阅读是否折起空表单。
  prepareCommentInvite(root().querySelector('.moment-sheet-panel'), url)
  initialiseContentRuntime(root(), source)
  bindSheetEvents()
  const entrance = playOpen({
    panel,
    backdrop: root().querySelector('.sheet-backdrop'),
    source: heroSource,
    target: root().querySelector('.moment-gallery'),
  })
  if (entrance) panel?.classList.remove('animate-sheet-up')
  requestAnimationFrame(() => panel?.focus())
  return url
}

// 两个容器各自保有旧 scrollTop，且换栏会重排文字。记住段落和段内进度。
const readingPositions = new WeakMap()
const layoutSelector = '.sheet-layout, .moment-detail-layout'
const sideSelector = '.sheet-content, .moment-detail-side'
const textOnlySelector = '.sheet-panel--text-only, .moment-sheet-panel--text-only'

function rememberReading(panel, region) {
  if (region.tabIndex !== 0 || panel.matches(textOnlySelector)) return
  // 部分浏览器先把旧栏的 scrollTop 归零，下一步才派发断点事件。
  if (region.matches(layoutSelector) !== matchMedia('(width < 900px)').matches) return
  // 不把浏览器取整后的还原位置再当作新的阅读进度，避免反复换栏逐行漂移。
  if (readingPositions.get(panel)?.restoredTop === region.scrollTop) return
  if (!region.scrollTop) return readingPositions.delete(panel)
  const top = region.getBoundingClientRect().top
  const prose = panel.querySelector('.prose-xhs')
  const blocks = prose?.children || []
  let low = 0
  let high = blocks.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (blocks[mid].getBoundingClientRect().bottom <= top + 1) low = mid + 1
    else high = mid
  }
  const candidates = [
    blocks[low],
    ...panel.querySelectorAll('.post-comments, .moment-comments'),
    prose,
    panel.querySelector(sideSelector),
  ]
  const block = candidates.find((node) => node && !node.hidden && node.getBoundingClientRect().height > 0)
  if (!block) return
  const rect = block.getBoundingClientRect()
  const offset = top - rect.top
  const end = region.scrollHeight - region.clientHeight - region.scrollTop < 2
  readingPositions.set(panel, { block, offset, height: rect.height, end })
}

// 切换分栏时只让可滚动的一层进入 Tab 顺序，保留读者在滚动区上的键盘焦点。
function syncSheetScrollRegion() {
  const panel = root()?.querySelector('.sheet-panel, .moment-sheet-panel')
  if (!panel) return
  const layout = panel.querySelector(layoutSelector)
  const side = panel.querySelector(sideSelector)
  const stacked = panel.matches(textOnlySelector)
    || window.matchMedia('(width < 900px)').matches
  const scrollRegion = stacked ? layout : side
  const other = stacked ? side : layout
  const changed = scrollRegion?.tabIndex === -1
  other?.setAttribute('tabindex', '-1')
  scrollRegion?.setAttribute('tabindex', '0')
  if (document.activeElement === other) scrollRegion?.focus({ preventScroll: true })
  if (!changed) return
  const saved = readingPositions.get(panel)
  if (!saved) scrollRegion.scrollTop = 0
  else if (saved.end) scrollRegion.scrollTop = scrollRegion.scrollHeight
  else {
    const rect = saved.block.getBoundingClientRect()
    const offset = saved.offset > 0 && saved.height ? saved.offset * rect.height / saved.height : saved.offset
    // 入场尚未结束时，屏幕坐标包含面板缩放，scrollTop 仍按布局像素计。
    const scale = panel.getBoundingClientRect().width / panel.offsetWidth || 1
    const delta = rect.top - scrollRegion.getBoundingClientRect().top + offset
    scrollRegion.scrollTop = Math.round(scrollRegion.scrollTop + delta / scale)
  }
  if (saved) saved.restoredTop = scrollRegion.scrollTop
  const focus = document.activeElement
  if (focus !== scrollRegion && scrollRegion.contains(focus)) focus.scrollIntoView({ block: 'nearest', behavior: 'instant' })
}

async function openDetail(kind, url, { focusOrigin = 'programmatic', pushHistory = true, trigger = document.activeElement } = {}) {
  const target = new URL(url, window.location.href)
  if (openUrl === target.href && openKind === kind) return

  if (openUrl !== null) closeSheet({ fromHistory: true, restoreFocus: false, restoreHead: false, immediate: true })
  clearTimeout(cleanupTimer)
  cancelMotion()
  const token = ++requestToken
  triggerElement = trigger instanceof HTMLElement ? trigger : null
  triggerFocusOrigin = focusOrigin
  heroSource = captureSource(trigger)
  detailController?.abort()
  detailController = new AbortController()
  openUrl = target.href
  openKind = kind
  renderSheetLoading(kind, token)

  try {
    const { detail, documentFragment } = await fetchDetail(kind, target.href, detailController.signal)
    if (token !== requestToken) return
    clearTimeout(loadingTimer)
    root().innerHTML = ''
    const render = kind === 'moment' ? renderMomentSheet : renderSheet
    render(target.href, detail, documentFragment)
    historyBridge.applyHead(documentFragment)
    if (pushHistory) historyBridge.push(target.href, kind)
  } catch (error) {
    if (token !== requestToken) return
    if (error.name !== 'AbortError') {
      console.error(error)
      closeSheet({ fromHistory: true, immediate: true, restoreFocus: true })
      notify(kind === 'moment' ? translate('momentError', '瞬间暂时无法打开，请稍后重试') : translate('postError', '文章暂时无法打开，请稍后重试'))
    }
  } finally {
    if (token === requestToken) detailController = null
  }
}

export const openSheet = (url, options) => openDetail('post', url, options)
export const openMomentSheet = (url, options) => openDetail('moment', url, options)

export function closeSheet({ fromHistory = false, restoreFocus = true, restoreHead = true, immediate = false } = {}) {
  if (openUrl === null) return
  if (!fromHistory && historyBridge.canGoBack()) {
    historyBridge.back()
    return
  }

  openUrl = null
  openKind = null
  requestToken += 1
  const closeToken = requestToken
  clearTimeout(loadingTimer)
  detailController?.abort()
  detailController = null
  const panel = root()?.querySelector('.sheet-panel, .moment-sheet-panel')
  const backdrop = root()?.querySelector('.sheet-backdrop')
  const target = root()?.querySelector('.sheet-media, .moment-gallery')
  const source = heroSource
  heroSource = null
  const instant = immediate || reducedMotion()
  // 下拉或翻页中途的画面已经离开原位置。保留当前帧淡出，其余同图关闭由 playClose 接续。
  const turning = target?.classList.contains('is-dragging')
  disposeMomentGalleries(root(), turning && !instant)
  const skipReturn = instant || turning || panel?.style.transform.includes('translateY(')
  if (skipReturn) cancelMotion()
  const motion = skipReturn ? null : playClose({ panel, backdrop, source, target })

  page()?.classList.remove('page-behind')
  document.body.classList.remove('no-scroll')
  setBackgroundInert(false)
  if (restoreHead) historyBridge.restoreHead()

  const finish = () => {
    // 关闭尚未收尾时若有新请求接管，旧回调绝不能清空新弹层或抢走焦点。
    if (closeToken !== requestToken) return
    clearTimeout(cleanupTimer)
    cancelMotion()
    if (root()) root().innerHTML = ''
    const focusTarget = triggerElement?.matches('[data-moment-card]')
      ? triggerElement.querySelector('[data-open-moment]')
      : triggerElement
    if (restoreFocus && focusTarget?.isConnected) {
      focusTarget.focus({ preventScroll: true })
      if (triggerFocusOrigin === 'pointer' && document.activeElement === focusTarget) {
        focusTarget.dataset.sheetFocusRestored = 'pointer'
        focusTarget.addEventListener('blur', () => {
          delete focusTarget.dataset.sheetFocusRestored
        }, { once: true })
      }
    }
    triggerElement = null
    triggerFocusOrigin = 'programmatic'
  }
  const finishOnce = () => {
    if (closeToken !== requestToken || finishOnce.done) return
    finishOnce.done = true
    finish()
  }
  if (instant) finish()
  else if (motion) {
    // 优先等动画真正结束（含 cancel rejection）；安全定时器只作兜底。
    if (typeof motion.finished?.then === 'function') {
      motion.finished.then(finishOnce, finishOnce)
    }
    cleanupTimer = setTimeout(finishOnce, motion.duration + 120)
  } else {
    // 保留 panel 当前（可能已被下拉的）位置，只淡出，避免再跳回原位。
    panel?.classList.add('sheet-closing')
    if (panel) {
      panel.classList.remove('animate-sheet-up')
      panel.style.opacity = '0'
    }
    if (backdrop) backdrop.style.opacity = '0'
    cleanupTimer = setTimeout(finishOnce, 220)
  }
}

function focusableElements(scope = root()) {
  const elements = []
  const visit = (scope) => {
    for (const element of scope.children) {
      if (element.inert || element.hidden) continue
      if (element.tabIndex >= 0 && !element.matches(':disabled')
        && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden') {
        elements.push(element)
      }
      visit(element.shadowRoot || element)
    }
  }
  visit(scope)
  return elements
}

// 评论宿主可能先于表单出现。只在读者已按 Tab 时短暂等待，焦点离开后不再接管。
function enterComments(section, fallback) {
  const observed = new Set()
  let timer = 0
  const observer = typeof MutationObserver === 'function' ? new MutationObserver(advance) : null
  const watchTree = (node) => {
    if (!observer || !node || observed.has(node)) return
    observed.add(node)
    observer.observe(node, { childList: true, subtree: true })
    node.querySelectorAll?.('*').forEach((el) => { if (el.shadowRoot) watchTree(el.shadowRoot) })
  }
  const stop = () => {
    clearTimeout(timer)
    observer?.disconnect()
    section.removeEventListener('blur', stop)
  }
  section.addEventListener('blur', stop)
  timer = setTimeout(() => {
    stop()
    if (document.activeElement === section && sheetIsOpen()) fallback.focus()
  }, 600)
  function advance() {
    if (document.activeElement !== section || !sheetIsOpen()) return stop()
    const field = focusableElements(section)[0]
    if (field) {
      stop()
      field.focus()
    } else watchTree(section)
  }
  advance()
}

function bindSheetEvents() {
  const panel = root().querySelector('.sheet-panel, .moment-sheet-panel')
  if (!panel) return
  syncSheetScrollRegion()
  const mobileScroll = panel.querySelector(layoutSelector)
  const desktopScroll = panel.querySelector(sideSelector)
  let startX = 0
  let startY = 0
  let dy = 0
  let dragging = false
  let axis = null

  const updateReadingMotion = (scroller) => {
    rememberReading(panel, scroller)
  }
  mobileScroll?.addEventListener('scroll', () => updateReadingMotion(mobileScroll), { passive: true })
  desktopScroll?.addEventListener('scroll', () => updateReadingMotion(desktopScroll), { passive: true })

  panel.addEventListener('touchstart', (event) => {
    if (window.matchMedia('(min-width: 768px)').matches) return
    // 多指不是下拉手势，取消任何跟踪，避免 second touch 篡改起点。
    if (event.touches.length !== 1) {
      finishDrag(true)
      return
    }
    if (event.target.closest('.comment-form, .moment-comments, .post-comments, comment-widget, button, a, input, textarea, select, summary, audio, video')) return
    // 移动瞬间由外层 layout 滚动；必须检查祖先，不能只读最近的正文容器。
    let container = event.target
    while (container && container !== panel) {
      if (container.scrollTop > 2) return
      container = container.parentElement
    }
    startX = event.touches[0].clientX
    startY = event.touches[0].clientY
    dy = 0
    axis = 'pending'
  }, { passive: true })

  // 图库和面板可能收到不同批次的移动点。先横拖就放弃下拉，先下拉就不再让图库起拖。
  const lockAxis = (point) => {
    const deltaY = point.clientY - startY
    axis = gestureAxis(point.clientX - startX, deltaY)
    if (axis === 'x' || (axis === 'y' && deltaY <= 0)) axis = null
  }
  panel.addEventListener('pointermove', (event) => {
    if (!axis || event.pointerType !== 'touch' || !event.target.closest('.moment-gallery')) return
    if (axis === 'pending') lockAxis(event)
    else if (dragging) event.stopPropagation()
  }, true)
  panel.addEventListener('pointercancel', (event) => {
    if (event.pointerType === 'touch') finishDrag(true)
  })

  panel.addEventListener('touchmove', (event) => {
    if (!axis) return
    if (event.touches.length !== 1) {
      finishDrag(true)
      return
    }
    const deltaY = event.touches[0].clientY - startY
    if (!dragging) {
      if (axis === 'pending') lockAxis(event.touches[0])
      if (axis !== 'y') return
      dragging = true
      panel.classList.add('dragging')
      root().querySelector('.sheet-backdrop')?.style.setProperty('transition', 'none')
    }
    dy = Math.max(0, deltaY)
    if (event.cancelable) event.preventDefault()
    panel.style.transform = `translateY(${dy}px)`
    root().querySelector('.sheet-backdrop')?.style.setProperty('opacity', String(Math.max(0, 1 - dy / 500)))
  }, { passive: false })

  const finishDrag = (cancelled = false) => {
    axis = null
    if (!dragging) return
    dragging = false
    panel.classList.remove('dragging')
    if (!cancelled && dy > Math.min(120, window.innerHeight * 0.16)) closeSheet()
    else {
      panel.style.transform = ''
      const backdrop = root().querySelector('.sheet-backdrop')
      if (backdrop) {
        backdrop.style.transition = ''
        backdrop.style.opacity = '1'
      }
    }
  }

  panel.addEventListener('touchend', () => finishDrag(false))
  panel.addEventListener('touchcancel', () => finishDrag(true))
}

export function initSheetGlobal() {
  const container = root()
  if (!container || container.dataset.bound === 'true') return
  container.dataset.bound = 'true'
  window.matchMedia('(width < 900px)').addEventListener('change', syncSheetScrollRegion)

  container.addEventListener('skyblog4:gallery-change', (event) => {
    const position = container.querySelector('[data-sheet-media-position]')
    if (!position) return
    position.textContent = `${event.detail.index + 1} / ${event.detail.total}`
    position.hidden = event.detail.total < 2
  })

  container.addEventListener('click', (event) => {
    const author = event.target.closest('a[data-author-link]')
    // 点到当前作者页本身时只关闭弹层，避免 Swup 抢先改地址后弹层仍锁住页面。
    if (
      author &&
      !event.defaultPrevented &&
      !event.button &&
      !(event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) &&
      history.state?.route?.replace(/(?:\/page\/\d+)?(?:[?#].*)?$/, '') === author.href
    ) {
      event.preventDefault()
      closeSheet()
      return
    }
    if (event.target.closest('[data-close-sheet]')) {
      closeSheet()
      return
    }
  })

  document.addEventListener('keydown', (event) => {
    if (!sheetIsOpen()) return
    if (event.key === 'Escape') {
      if (event.isComposing || event.defaultPrevented || event.keyCode === 229) return
      event.preventDefault()
      closeSheet()
      return
    }
    if (event.key !== 'Tab' || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
    const focusable = focusableElements()
    if (!focusable.length) return
    const first = focusable[0]
    const last = focusable.at(-1)
    const dialog = container.querySelector('[role="dialog"]')
    let active = document.activeElement
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
    if (!event.shiftKey && active?.matches('.moment-comments[data-comment-invite-eligible="true"]')) {
      event.preventDefault()
      enterComments(active, first)
    } else if (event.shiftKey && (active === first || active === dialog)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    } else if (document.activeElement?.matches('comment-widget')) {
      // WebKit 的默认 Tab 顺序可能略过编辑器后的所有工具按钮，直接离开弹层。
      const index = focusable.indexOf(active)
      if (index >= 0) {
        event.preventDefault()
        focusable[index + (event.shiftKey ? -1 : 1)].focus()
      }
    }
  })
}
