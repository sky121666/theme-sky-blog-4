/* @halo-contract plugin=plugin-ncm surface=js-api,script-injection,custom:swup-bridge contract=1.0.13 */
import Swup from 'swup'

// 导航脚本可以提前下载，点击前不接管链接、地址或历史记录。
export function createNavigation({ start, unmount, mount, finish, regions, isSamePage }) {
  const swup = new Swup({
    containers: ['#page-root'],
    linkSelector: 'a[data-pjax][href]:not([data-feed-load-more], [data-open-post], [data-open-moment])',
    ignoreVisit: (_, { el, event }) => event?.defaultPrevented || !!el?.closest('[data-plugin-page], [data-no-swup], [target], [download]'),
    skipPopStateHandling: ({ state }) => !!state?.sheet || isSamePage?.() || (!state?.route && state?.source !== 'swup'),
    cache: false,
    animationSelector: false,
    requestHeaders: { Accept: 'text/html', 'X-Requested-With': 'XMLHttpRequest', 'X-Pjax': 'true' },
  })
  const announceSwup = () => document.dispatchEvent(new CustomEvent('ncm:swup-ready', { detail: swup }))
  announceSwup()
  document.addEventListener('ncm:request-swup', announceSwup)
  swup.hooks.on('disable', () => document.removeEventListener('ncm:request-swup', announceSwup))
  history.scrollRestoration = 'manual'
  swup.hooks.on('visit:start', (visit) => {
    visit.animation.animate = false
    visit.animation.wait = true
    visit.meta.request = new AbortController()
    start(visit, regions.captureOrigin(visit))
  })
  swup.hooks.on('visit:abort', (visit) => {
    visit.meta.request.abort()
  })
  // 仅读取页面的 GET 请求在断网或网关错误时重试一次。取消的请求不重发。
  swup.hooks.replace('fetch:request', async (visit, args, request) => {
    const signal = visit.meta.request.signal
    args.options.signal = signal
    let response
    try {
      response = await request(visit, args)
    } catch (error) {
      if (signal.aborted || !(error instanceof TypeError)) throw error
    }
    if ((!args.options.method || args.options.method === 'GET') &&
        (!response || [500, 502, 503, 504].includes(response.status))) {
      await new Promise(resolve => setTimeout(resolve, 180))
      signal.throwIfAborted()
      response = await request(visit, args)
    }
    if (!response || response.status >= 500) throw new Error('页面暂时不可用')
    return response
  })
  swup.hooks.replace('page:load', async (visit, args, load) => {
    try {
      return await load(visit, args)
    } catch {
      // 被取消的访问由 Swup 终止。其他失败走下方缺少主区域的统一回退。
      // 此时地址已经更新，用 replace 留在目标记录，避免 ignore() 再后退一次。
      return { url: visit.to.url, html: '' }
    }
  })
  swup.hooks.replace('content:replace', async (visit, args, replace) => {
    if (visit.meta.ncmMusic === true) return
    const incoming = visit.to.document
    // Swup 4 在挂载完成后自动派发一次 swup:page:view，已加载的卡片脚本会重扫。
    const missingPlayer = typeof window.__haloMusicCard !== 'function' && incoming.querySelector('[data-music-card], [data-ncm-card]')
    if (missingPlayer || !incoming.querySelector('#page-root') || incoming.querySelector('[data-plugin-page]')) {
      throw new Error('目标页面需要完整导航')
    }
    regions.prepareVisit(visit, incoming)
    const selector = visit.containers[0]
    unmount(document.querySelector(selector))
    await replace(visit, args)
    const root = document.querySelector(selector)
    const pages = await mount(incoming, visit.history.popstate, root)
    if (!visit.meta.request.signal.aborted) regions.settleVisit(visit, root, pages)
  })
  swup.hooks.on('visit:end', visit => finish(visit))
  swup.hooks.replace('visit:fail', (visit) => {
    window.location.replace(visit.to.url + visit.to.hash)
  })
  return swup
}
