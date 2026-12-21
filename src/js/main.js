import { formatMessage, translate } from './messages.js'
import {
  closeSheet,
  currentSheetKind,
  currentSheetUrl,
  cancelPendingDetail,
  disposeMomentGalleries,
  initialiseMomentGalleries,
  openMomentSheet,
  openSheet,
  setSheetHistoryBridge,
  sheetIsOpen,
} from './detail-loader.js'
import { initialiseContentRuntime } from './content-runtime.js'
import { initialiseMomentContent } from './moment-content.js'
import { initialiseMomentTags } from './moment-tags.js'
import { disposeMomentVideos, initialiseMomentVideos } from './moment-video.js'
import {
  captureMasonry,
  disposeStableMasonry,
  initialiseStableMasonry,
  layoutAppendedCards,
  prepareImages,
  restoreMasonry,
} from './masonry.js'
import { initialiseMobileDock, syncMobileDock } from './mobile-dock.js'
import { initialiseLifeView } from './life-view.js'
import { activeNav } from './active-nav.js'
import { initialiseBrandIcons } from './brand.js'

const pageRoot = () => document.getElementById('page-root')

let currentPageUrl = window.location.href
let navigation = null
let pendingLink = null
let busyLink
let changingPage = false
let feed
let profile
let feedGeneration = 0
let appStatusTimer = null
const copyTimers = new WeakMap()
let currentPageHeadSnapshot = null
let searchTriggerElement = null
let searchLifecycleObserver = null
let searchShadowObserver = null
let searchModalElement = null
let searchLifecycleTimer = null

const pjaxHeadSelectors = [
  'meta[name="description"]',
  'meta[name="keywords"]',
  'meta[name="robots"]',
  'meta[property^="og:"]',
  'meta[name^="twitter:"]',
  'link[rel="canonical"]',
  'link[rel="alternate"][hreflang]',
].join(',')

function announceAppStatus(message, { visible = false, clearAfter = visible ? 4200 : 1200 } = {}) {
  const status = document.getElementById('app-status')
  if (!status) return
  clearTimeout(appStatusTimer)
  status.textContent = message
  status.classList.toggle('is-visible', visible)
  if (clearAfter > 0) {
    appStatusTimer = setTimeout(() => {
      status.classList.remove('is-visible')
      appStatusTimer = setTimeout(() => { status.textContent = '' }, 190)
    }, clearAfter)
  }
}

function setPjaxLoading(loading, link) {
  busyLink?.removeAttribute('aria-busy')
  busyLink = link
  busyLink?.setAttribute('aria-busy', 'true')
  pageRoot().ariaBusy = String(loading)
  document.documentElement.classList.toggle('is-pjax-loading', loading)
  if (loading) announceAppStatus(translate('pageLoading'), { clearAfter: 0 })
}

/* @halo-contract plugin=PluginCommentWidget surface=permalink contract=3.6.0 */
function pageKey(href) {
  const url = new URL(href, location.href)
  url.searchParams.delete('comment-page')
  url.hash = ''
  return url.href
}

export function syncSamePage() {
  if (sheetIsOpen() || pageKey(location.href) !== pageKey(currentPageUrl)) return false
  currentPageUrl = location.href
  return true
}

function saveCurrentPageState(origin) {
  if (changingPage || history.state?.sheet) return
  syncSamePage()
  const state = history.state || {}
  history.replaceState({
    ...state,
    route: currentPageUrl,
    sheet: null,
    ...origin,
    scrollY: window.scrollY,
    feedPages: feed?.pages,
    feedLayout: feed?.pages.length ? captureMasonry(pageRoot()) : undefined,
  }, '', currentPageUrl)
}

async function startProfile(root) {
  if (!root.querySelector('[data-author-profile]') && !root.matches('[data-profile-posts]')) return
  const generation = feedGeneration
  const module = await import('./profile.js').catch(() => null)
  if (!module || generation !== feedGeneration || !root.isConnected) return
  profile = module
  if (root.matches('[data-profile-posts]') && profile.restoreProfile(pageRoot(), history.state || {})) return
  return profile.initialiseProfile(pageRoot(), { initialiseMomentVideos, announce: announceAppStatus, translate, formatMessage })
}

async function startFeed(root, saved) {
  const next = root.querySelector('[data-feed-pagination] > a[data-feed-next]')
  const chart = root.querySelector('[data-archive-chart]')
  if (!next && !chart) return
  const generation = feedGeneration
  const module = await import('./feed.js').catch(() => null)
  // 下载失败时，保留服务端的普通分页链接。慢分包到达时页面也可能已经切换。
  if (!module || generation !== feedGeneration || !root.isConnected) return
  if (chart) {
    const track = module.initialiseArchiveChart(root)
    if (track) syncTrack(track, track.querySelector('[aria-current]'))
  }
  if (!next?.isConnected) return
  feed = module.createFeed(next, currentPageUrl, {
    translate, formatMessage,
    persist: saveCurrentPageState,
    announce: announceAppStatus,
    mount(grid, cards, source, restoring) {
      if (grid.classList.contains('archive-years')) {
        const track = module.initialiseArchiveChart(grid.parentElement)
        if (track) syncTrack(track, restoring && track.querySelector('[aria-current]'))
        return
      }
      for (const card of cards) preparePjaxContent(card, source)
      layoutAppendedCards(grid, cards)
      if (grid.parentElement.id === 'life-feed') initialiseLifeView(document, saved?.lifeView)
    },
  })
  await feed?.start(saved?.feedPages)
  if (generation !== feedGeneration) return
  if (feed?.pages.length) restoreMasonry(root, saved?.feedLayout)
  return feed?.pages
}

function preparePjaxContent(scope, source = document) {
  // 页面切换已有整体落位动效，避免数十张卡片同时重播入场动画造成掉帧。
  if (source !== document) scope.querySelectorAll('.animate-card-in').forEach((card) => card.classList.remove('animate-card-in'))
  prepareImages(scope)
  initialiseMomentGalleries(scope)
  initialiseMomentContent(scope)
  initialiseMomentTags(scope)
  initialiseMomentVideos(scope)
  initialiseContentRuntime(scope, source)
}

function syncTrack(track, current) {
  // 只移动横向轨道。标签和归档日期都要避开两侧渐隐，不能带动整页滚动。
  if (current && track.scrollWidth > track.clientWidth) {
    const view = track.getBoundingClientRect()
    const item = current.getBoundingClientRect()
    if (item.left < view.left + 36) track.scrollLeft += item.left - view.left - 36
    else if (item.right > view.right - 36) track.scrollLeft += item.right - view.right + 36
  }
  track.classList.toggle('has-before', track.scrollLeft > 1)
  track.classList.toggle('has-more', track.scrollWidth - track.clientWidth - track.scrollLeft > 1)
}

/* @halo-contract plugin=PluginMoments surface=route contract=1.19.0 */
function syncChannelCurrent(track) {
  const current = new URL(currentPageUrl)
  // 翻页只改变列表页码。详情路径、其他栏目及带标签的筛选仍各自独立。
  const currentPath = current.pathname.replace(/\/$/, '').replace(/^\/moments\/page\/[1-9]\d*$/, '/moments') || '/'
  const currentTags = current.searchParams.getAll('tag').sort().join('\u0000')
  // 直达末页时没有续页模块，仍需让上一页带回当前筛选。
  if (currentPath === '/moments' && currentTags) {
    const previous = pageRoot().querySelector('[data-feed-previous]')
    if (previous?.origin === current.origin) {
      const url = new URL(previous.href)
      if (!url.searchParams.has('tag')) {
        for (const tag of current.searchParams.getAll('tag')) url.searchParams.append('tag', tag)
        previous.href = url.href
      }
    }
  }

  track.querySelectorAll('a.channel-tab[href]').forEach((link) => {
    const target = new URL(link.href)
    const targetPath = target.pathname.replace(/\/$/, '') || '/'
    const targetTags = target.searchParams.getAll('tag').sort().join('\u0000')
    const compareTags = currentPath === '/moments' && targetPath === '/moments'
    const active = currentPath === targetPath && (!compareTags || currentTags === targetTags)
    link.classList.toggle('channel-tab--active', active)
    if (active) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  })
}

const tracks = '.channel-track, .ac-scroll'

function initialiseChannelScrolls(scope = document, channelX) {
  scope.querySelectorAll(tracks).forEach((track) => {
    if (track.matches('.channel-track')) {
      syncChannelCurrent(track)
      if (channelX != null) {
        track.scrollLeft = channelX
        return syncTrack(track)
      }
    }
    syncTrack(track, track.querySelector('[aria-current]'))
  })
}

function updateActiveNav() {
  const page = new URL(currentPageUrl)
  const post = pageRoot()?.querySelector('[data-post-detail]')
  for (const nav of document.querySelectorAll('.xhs-side-nav, .mobile-app-dock')) {
    const links = nav.querySelectorAll('[data-nav]')
    const selected = activeNav(links, page, post)
    for (const link of links) {
      const active = link === selected
      link.classList.toggle('active', active)
      if (link.classList.contains('mobile-dock-item')) link.classList.toggle('dui-dock-active', active)
      else link.classList.toggle('is-current-page', active && link.href === page.href)
      if (active) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    }
  }
  syncMobileDock()
}

function syncHeaderElevation() {
  const header = document.querySelector('.app-header')
  header?.classList.toggle('is-scrolled', window.scrollY > 8)
}

function captureDocumentHead(documentFragment = document) {
  return {
    lang: documentFragment.documentElement.lang,
    nodes: Array.from(documentFragment.head.querySelectorAll(pjaxHeadSelectors), node => document.importNode(node, true)),
    title: documentFragment.querySelector('title')?.textContent?.trim() || document.title,
  }
}

function applyHeadSnapshot(snapshot) {
  if (!snapshot) return
  if (snapshot.title) document.title = snapshot.title
  document.head.querySelectorAll(pjaxHeadSelectors).forEach(node => node.remove())
  snapshot.nodes.forEach((source) => {
    const node = source.cloneNode(true)
    node.dataset.pjaxHead = 'true'
    document.head.append(node)
  })
  if (snapshot.lang) document.documentElement.lang = snapshot.lang
}

function syncDocumentHead(documentFragment, { remember = true } = {}) {
  const snapshot = captureDocumentHead(documentFragment)
  applyHeadSnapshot(snapshot)
  if (remember) currentPageHeadSnapshot = snapshot
}

function startPageVisit(visit, origin) {
  if (!visit.history.popstate) {
    // Swup 提前写入目标地址。连续点击或从弹层跳转时，替换中间记录。
    if (changingPage || history.state?.sheet) visit.history.action = 'replace'
    else saveCurrentPageState(origin)
  }
  if (sheetIsOpen()) closeSheet({ fromHistory: true, immediate: true, restoreFocus: false })
  changingPage = true
  setPjaxLoading(true, visit.trigger.el)
}

function unmountPage(root) {
  feedGeneration++
  feed?.stop()
  feed = null
  if (root === pageRoot()) profile?.disposeProfile(root)
  disposeStableMasonry(root)
  disposeMomentGalleries(root)
  disposeMomentVideos(root)
}

async function mountPage(source, restoring, root) {
  const state = history.state || {}
  currentPageUrl = window.location.href
  syncDocumentHead(source)
  initialiseBrandIcons(root)
  preparePjaxContent(root, source)
  initialiseStableMasonry(root)
  initialiseChannelScrolls(pageRoot(), restoring ? state.channelX : null)
  if (root === pageRoot()) initialiseLifeView(root, restoring ? state.lifeView : null)
  // 普通切页不等续页分包。仅在需要恢复后续批次时等到内容足够高再定位。
  const ready = startFeed(root, restoring ? state : null)
  await startProfile(root)
  if (restoring && (state.feedPages?.length || root.querySelector('[data-archive-chart]'))) return ready
}

let stopWarmup
function loadNavigation() {
  stopWarmup?.()
  return Promise.all([import('./navigation.js'), import('./regions.js')])
}

function pageLink(target) {
  const link = target.closest('a[data-pjax][href]')
  if (link?.origin === location.origin && !link.closest('[data-no-swup], [target], [download]')) return link
}

// 只预热代码，绝不提前抓取目标页或用户内容。
function prepareNavigation() {
  if (navigator.connection?.saveData || document.querySelector('[data-plugin-page]')) return
  const controller = new AbortController()
  let observer
  stopWarmup = () => {
    controller.abort()
    observer?.disconnect()
    stopWarmup = null
  }
  const warm = () => loadNavigation().catch(() => {})
  function intent(event) {
    const link = pageLink(event.target)
    if (link && !link.hasAttribute('data-feed-next') && link.href !== location.href && (event.pointerType === 'mouse' || link.matches(':focus-visible'))) warm()
  }
  for (const event of ['pointerover', 'focusin']) document.addEventListener(event, intent, { signal: controller.signal })
  const pager = document.querySelector('[data-page-list] nav a[data-pjax]:not([data-feed-next])')
  if (pager && matchMedia('(pointer: coarse)').matches && 'IntersectionObserver' in window) {
    observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) warm()
    }, { rootMargin: '320px' })
    observer.observe(pager)
  }
}

async function startNavigation(link) {
  pendingLink = link
  setPjaxLoading(true, link)
  try {
    const [{ createNavigation }, regions] = await loadNavigation()
    if (pendingLink !== link || !link.isConnected) return
    navigation = createNavigation({
      regions,
      start: startPageVisit,
      unmount: unmountPage,
      mount: mountPage,
      isSamePage: syncSamePage,
      finish: (visit) => {
        changingPage = false
        setPjaxLoading(false)
        if (visit?.meta?.ncmMusic) return
        updateActiveNav()
        announceAppStatus(translate('pageLoaded'))
      },
    })
    navigation.navigate(link.href, {}, { el: link })
  } catch {
    if (pendingLink === link) window.location.assign(link.href)
  } finally {
    if (pendingLink === link) pendingLink = null
  }
}

function clearSearchLifecycle({ restoreFocus = false } = {}) {
  const trigger = searchTriggerElement
  searchTriggerElement = null
  searchLifecycleObserver?.disconnect()
  searchLifecycleObserver = null
  searchShadowObserver?.disconnect()
  searchShadowObserver = null
  clearTimeout(searchLifecycleTimer)
  searchLifecycleTimer = null
  if (searchModalElement && !searchModalIsVisible(searchModalElement)) {
    searchModalElement.removeAttribute('role')
    searchModalElement.removeAttribute('aria-modal')
    searchModalElement.removeAttribute('aria-label')
  }
  searchModalElement = null
  if (restoreFocus && trigger?.isConnected) {
    requestAnimationFrame(() => trigger.focus())
  }
}

function searchModalIsVisible(modal) {
  const wrapper = modal?.shadowRoot?.querySelector('.modal__wrapper')
  return Boolean(wrapper && getComputedStyle(wrapper).display !== 'none' && wrapper.getClientRects().length)
}

function installShadowStyle(root, marker, css) {
  if (!root || root.querySelector(`style[${marker}]`)) return
  const style = document.createElement('style')
  style.setAttribute(marker, '')
  style.textContent = css
  root.append(style)
}

/* @halo-contract plugin=PluginSearchWidget surface=js-api,custom:shadow-dom contract=1.8.0 */
function adaptSearchWidget(modal) {
  const modalRoot = modal?.shadowRoot
  if (!modalRoot) return

  installShadowStyle(modalRoot, 'data-skyblog4-search-modal', `
    .modal__content {
      overflow: hidden;
      border: 1px solid var(--halo-search-widget-divider-color);
      border-radius: 16px !important;
      box-shadow: 0 24px 80px rgb(0 0 0 / 0.28) !important;
    }
    @media (max-width: 639px) {
      .modal__wrapper {
        align-items: flex-start !important;
        padding: calc(8px + var(--app-safe-top)) 8px calc(8px + env(safe-area-inset-bottom)) !important;
      }
      .modal__content {
        width: 100% !important;
        max-width: none !important;
        max-height: calc(100dvh - 16px - var(--app-safe-top) - env(safe-area-inset-bottom)) !important;
      }
    }
  `)

  const formRoot = modalRoot.querySelector('search-form')?.shadowRoot
  installShadowStyle(formRoot, 'data-skyblog4-search-form', `
    form {
      box-shadow: 0 0 0 1px var(--halo-search-widget-divider-color) !important;
      transition: box-shadow 180ms ease, background-color 180ms ease;
    }
    form:focus-within {
      box-shadow: 0 0 0 2px var(--halo-search-widget-primary-color) !important;
    }
    @media (max-width: 639px) {
      :host > div:first-of-type {
        padding: 10px !important;
        border-bottom: 0 !important;
      }
      :host > div:nth-of-type(2) { padding: 0 10px 10px !important; }
      :host > div:last-of-type { display: none !important; }
      form { height: 46px !important; }
    }
  `)
}

function watchSearchLifecycle(trigger) {
  clearSearchLifecycle()
  searchTriggerElement = trigger instanceof HTMLElement ? trigger : null
  let modalWasPresent = false

  const inspect = () => {
    const modal = document.querySelector('search-modal')
    if (modal) {
      searchModalElement = modal
      adaptSearchWidget(modal)
      if (!searchShadowObserver && modal.shadowRoot) {
        searchShadowObserver = new MutationObserver(inspect)
        searchShadowObserver.observe(modal.shadowRoot, {
          attributes: true,
          attributeFilter: ['class', 'hidden', 'style'],
          childList: true,
          subtree: true,
        })
      }
      if (!searchModalIsVisible(modal)) {
        if (modalWasPresent) clearSearchLifecycle({ restoreFocus: true })
        return
      }
      modalWasPresent = true
      modal.setAttribute('role', 'dialog')
      modal.setAttribute('aria-modal', 'true')
      modal.setAttribute('aria-label', translate('searchDialog'))
      return
    }
    if (modalWasPresent) clearSearchLifecycle({ restoreFocus: true })
  }

  searchLifecycleObserver = new MutationObserver(inspect)
  searchLifecycleObserver.observe(document.body, { childList: true, subtree: true })
  inspect()
  searchLifecycleTimer = window.setTimeout(() => {
    searchLifecycleTimer = null
    const modal = document.querySelector('search-modal')
    if (!modalWasPresent) clearSearchLifecycle()
    else if (!searchModalIsVisible(modal)) clearSearchLifecycle({ restoreFocus: true })
  }, 30000)
}

function openSearchWidget(trigger) {
  if (typeof window.SearchWidget?.open === 'function') {
    window.SearchWidget.open()
    watchSearchLifecycle(trigger)
    return true
  }
  announceAppStatus(translate('searchError'), { visible: true })
  return false
}

function syncThemeToggleButtons() {
  const isDark = document.documentElement.classList.contains('dark')
  document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
    const targetLabel = isDark
      ? translate('themeLight')
      : translate('themeDark')
    button.setAttribute('aria-label', targetLabel)
    button.title = targetLabel
    button.setAttribute('aria-pressed', String(isDark))
    button.querySelector('[data-theme-icon="moon"]')?.classList.toggle('hidden', isDark)
    button.querySelector('[data-theme-icon="sun"]')?.classList.toggle('hidden', !isDark)
  })
}

function toggleThemeColorScheme(trigger) {
  const bounds = trigger.getBoundingClientRect()
  window.skyblog4Theme?.toggleColorScheme?.({
    x: bounds.left + bounds.width / 2,
    y: bounds.top + bounds.height / 2,
  })
}

async function shareContent(trigger) {
  if (trigger.hasAttribute('aria-busy')) return
  const url = new URL(trigger.dataset.shareUrl || window.location.href, window.location.href).href
  const title = trigger.dataset.shareTitle || document.title
  trigger.setAttribute('aria-busy', 'true')
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, url })
      announceAppStatus(translate('shareOpened'))
      return
    }
    await copyText(url)
    if (!trigger.isConnected) return
    // 确认使用原按钮的图标位，避免更换文字时把内容推开。
    clearTimeout(copyTimers.get(trigger))
    trigger.classList.add('is-copied')
    copyTimers.set(trigger, setTimeout(() => {
      trigger.classList.remove('is-copied')
      copyTimers.delete(trigger)
    }, 1800))
    announceAppStatus(translate('shareCopied'), { visible: !trigger.querySelector('.share-done'), clearAfter: 2200 })
  } catch (error) {
    if (error.name === 'AbortError') return
    console.error(error)
    announceAppStatus(translate('shareError'), { visible: true })
  } finally {
    trigger.removeAttribute('aria-busy')
  }
}

async function copyText(value) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(value)
    return
  }

  const field = document.createElement('textarea')
  field.value = value
  field.setAttribute('readonly', '')
  field.style.cssText = 'position:fixed;inset:auto auto 0 -9999px;opacity:0'
  document.body.append(field)
  field.select()
  field.setSelectionRange(0, field.value.length)
  const copied = document.execCommand('copy')
  field.remove()
  if (!copied) throw new Error('Clipboard copy was rejected')
}

function installInteractions() {
  document.addEventListener('click', (event) => {
    const target = event.target
    if (event.defaultPrevented || !(target instanceof Element)) return

    cancelPendingDetail()
    const searchTrigger = target.closest('[data-open-search]')
    if (searchTrigger) {
      event.preventDefault()
      openSearchWidget(searchTrigger)
      return
    }

    const themeToggle = target.closest('[data-theme-toggle]')
    if (themeToggle) {
      event.preventDefault()
      toggleThemeColorScheme(themeToggle)
      return
    }

    const shareTrigger = target.closest('[data-share]')
    if (shareTrigger) {
      event.preventDefault()
      shareContent(shareTrigger)
      return
    }

    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    // 插件专页也支持再点当前栏目回顶。离开专页仍用完整导航。
    if (document.querySelector('[data-plugin-page]') && target.closest('a[data-nav]')?.href !== location.href) return

    const postLink = target.closest('a[data-open-post]')
    const detailLink = postLink || target.closest('a[data-open-moment]')
    const momentCard = target.closest('[data-moment-card]')
    const loadMoreLink = target.closest('a[data-feed-load-more]')
    if ((changingPage || pendingLink) && (detailLink || loadMoreLink || momentCard)) {
      if (changingPage) {
        if (detailLink || loadMoreLink) event.preventDefault()
        return
      }
      cancelPendingLink()
    }
    const focusOrigin = event.detail === 0 ? 'keyboard' : 'pointer'
    if (detailLink) {
      event.preventDefault()
      const open = postLink ? openSheet : openMomentSheet
      open(detailLink.href, { focusOrigin, trigger: detailLink })
      return
    }

    if (momentCard && !target.closest('a, button, input, textarea, select, summary')) {
      const momentUrl = momentCard.dataset.momentUrl
      if (momentUrl) {
        event.preventDefault()
        openMomentSheet(momentUrl, { focusOrigin, trigger: momentCard })
        return
      }
    }

    if (loadMoreLink) {
      event.preventDefault()
      feed?.more()
      return
    }

    // 同址入口在首次点击和 Swup 接管后行为一致。片段链接交给原有锚点逻辑。
    const link = pageLink(target)
    if (!link) return
    if (link.href === location.href && !link.hash) {
      event.preventDefault()
      cancelPendingLink()
      if (!changingPage) window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    } else if (!navigation && link.href !== location.href) {
      event.preventDefault()
      startNavigation(link)
    }
  })

  document.addEventListener('scroll', (event) => {
    if (event.target.matches?.(tracks)) syncTrack(event.target)
  }, { capture: true, passive: true })

  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(entries => {
      for (const { target: label } of entries) {
        const link = label.parentElement
        if (label.scrollWidth > label.clientWidth + 1) link.title = label.textContent.trim()
        else link.removeAttribute('title')
      }
    })
    document.querySelectorAll('.side-legal-records .legal-record-label').forEach(label => observer.observe(label))
  }

  window.addEventListener('resize', () => initialiseChannelScrolls())

  window.addEventListener('scroll', syncHeaderElevation, { passive: true })
  window.addEventListener('skyblog4:color-scheme-change', syncThemeToggleButtons)
  window.addEventListener('skyblog4:notice', (event) => {
    announceAppStatus(
      event.detail?.message || translate('actionError'),
      { visible: event.detail?.visible !== false },
    )
  })
}

function cancelPendingLink() {
  if (pendingLink) {
    pendingLink = null
    setPjaxLoading(false)
  }
}

function applyHistoryState() {
  cancelPendingLink()
  const state = history.state || {}
  if (!state.sheet && syncSamePage()) return
  // 刷新过详情后，后退可能只改变 URL，当前文档还没有加载 Swup。
  if (!navigation && state.route && state.route !== currentPageUrl) return location.reload()
  if (state.sheet) {
    const sheetType = state.sheetType || 'post'
    const openSheetByType = sheetType === 'moment' ? openMomentSheet : openSheet
    if (!sheetIsOpen() || currentSheetUrl() !== state.sheet || currentSheetKind() !== sheetType) {
      openSheetByType(state.sheet, { pushHistory: false })
    }
    return
  }

  // 页面间后退由 Swup 处理，只有当前页面上的弹层需要在此关闭。
  if (sheetIsOpen()) {
    closeSheet({ fromHistory: true })
    if (state.route === currentPageUrl) window.scrollTo({ top: Number(state.scrollY) || 0, behavior: 'instant' })
  }
}

function initialiseHistory() {
  const state = history.state || {}
  if (!state.route || state.sheet) {
    history.replaceState({ ...state, route: currentPageUrl, sheet: null, scrollY: window.scrollY }, '', currentPageUrl)
  }

  setSheetHistoryBridge({
    applyHead: (documentFragment) => syncDocumentHead(documentFragment, { remember: false }),
    restoreHead: () => applyHeadSnapshot(currentPageHeadSnapshot),
    push: (url, sheetType) => {
      saveCurrentPageState()
      history.pushState({ route: currentPageUrl, sheet: url, sheetType, scrollY: window.scrollY }, '', url)
    },
    back: () => history.back(),
    canGoBack: () => Boolean(history.state?.sheet),
  })
  window.addEventListener('popstate', applyHistoryState)
  window.addEventListener('pagehide', () => {
    if ((feed?.pages.length || history.state?.albumPage) && history.state?.route === currentPageUrl) saveCurrentPageState()
  })
}

document.addEventListener('DOMContentLoaded', () => {
  currentPageUrl = window.location.href
  currentPageHeadSnapshot = captureDocumentHead(document)
  initialiseBrandIcons()
  initialiseHistory()
  initialiseMobileDock()
  installInteractions()
  prepareNavigation()
  preparePjaxContent(pageRoot())
  initialiseStableMasonry()
  initialiseLifeView(document, history.state?.lifeView)
  initialiseChannelScrolls(document, history.state?.channelX)
  const saved = history.state
  Promise.all([startFeed(pageRoot(), saved), startProfile(pageRoot())]).then(([pages]) => {
    if (!changingPage && !history.state?.sheet && saved?.route === currentPageUrl && saved.scrollY
        && (pages?.length || saved.albumPage || history.scrollRestoration === 'manual')) {
      window.scrollTo({ top: saved.scrollY, behavior: 'instant' })
    }
  })
  updateActiveNav()
  syncHeaderElevation()
  syncThemeToggleButtons()
})
