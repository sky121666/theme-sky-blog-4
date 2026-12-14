export { initialiseArchiveChart } from './archive-chart.js'
import '../css/components/continuation.css'
import { cardKey, continuation, freshCards } from './feed-pages.js'

const nextSelector = '[data-feed-pagination] > a[data-feed-next]'
const listSelector = '[data-page-list], [data-home-feed], #life-feed'
const gridSelector = ':scope > [data-masonry], :scope > .profile-post-list'

// 年、月两层都沿用服务端的标题和空容器。只移动去重后的文章，分组跨页时保留原节点。
function archiveGroup(parent, source) {
  const key = source.dataset.archiveGroup
  let group = [...parent.children].find(node => node.dataset.archiveGroup === key)
  if (!group) {
    group = source.cloneNode(false)
    group.append(source.firstElementChild.cloneNode(true), source.lastElementChild.cloneNode(false))
    parent.append(group)
  }
  return group.lastElementChild
}

function appendArchive(grid, cards, page) {
  const rows = cards.map(card => {
    const year = card.closest('.archive-year')
    const month = card.closest('.archive-month')
    if (!year?.dataset.archiveGroup || !month?.dataset.archiveGroup || !card.id || !card.querySelector('time[data-archive-date]')) {
      throw new Error()
    }
    return { card, year, month }
  })
  for (const { card, year, month } of rows) {
    // 同一发文日跨页时，模板中的月内序号可能从头开始。
    if (document.getElementById(card.id)) card.id += '-' + page
    archiveGroup(archiveGroup(grid, year), month).append(card)
  }
}

async function readPage(url, signal) {
  const response = await fetch(url, {
    signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : signal,
    redirect: 'error',
    headers: { Accept: 'text/html', 'X-Requested-With': 'XMLHttpRequest', 'X-Pjax': 'true' },
  })
  if (!response.ok) throw new Error()
  return new DOMParser().parseFromString(await response.text(), 'text/html')
}

// 每次挂载独立拥有加载状态和取消信号。旧请求不能写入另一页或另一个筛选结果。
export function createFeed(next, route, { mount, persist, announce, translate, formatMessage }) {
  const list = next.closest(listSelector)
  const archive = list?.dataset.pageList === 'archives'
  const selector = archive ? ':scope > .archive-years' : gridSelector
  const grid = list?.querySelector(selector)
  if (!grid) return
  const home = list.id === 'life-feed'
  const key = home ? 'moments' : list.dataset.pageList
  const moments = key === 'moments'
  const base = new URL(home ? '/moments' : route, location.origin)
  const resolve = link => continuation(link?.getAttribute('href'), base, moments)
  let url = resolve(next)
  if (!url || url === route) return
  const items = root => archive ? root.querySelectorAll('.archive-list > a.archive-entry[data-open-post]') : root.children
  const known = new Set(Array.from(items(grid), cardKey))
  const pages = []
  const controller = new AbortController()
  const { signal } = controller
  const pager = next.parentElement
  const loadMore = translate('feedLoadMore', '加载更多')
  let busy = false
  let observer

  grid.id ||= 'feed-items'
  pager.querySelector('[data-feed-page-status]')?.remove()
  next.dataset.feedLoadMore = ''
  next.setAttribute('aria-controls', grid.id)
  next.href = url
  next.textContent = loadMore
  if (typeof IntersectionObserver !== 'undefined' && !navigator.connection?.saveData) {
    observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting) && next.offsetHeight) more()
    }, { rootMargin: '420px 0px' })
  }

  // 有的浏览器在 pagehide 之前已经复制了刷新用的历史记录。滑动停下再保存，不逐帧写入。
  window.addEventListener('scrollend', () => {
    if (!busy && pages.length && history.state?.route === route && history.state.scrollY !== scrollY) persist()
  }, { signal })

  function append(cards, source, restoring) {
    for (const card of cards) {
      card.classList.remove('animate-card-in')
      for (const image of card.querySelectorAll('img')) {
        image.loading = 'lazy'
        image.removeAttribute('fetchpriority')
      }
    }
    if (archive) appendArchive(grid, cards, pages.length + 1)
    else grid.append(...cards)
    for (const card of cards) known.add(cardKey(card))
    // 首批只有一个发文日时，续页才会出现图表。保持正在阅读的行留在原处。
    const before = archive && !restoring && grid.getBoundingClientRect().top
    mount(grid, cards, source, restoring)
    if (before < 0) {
      const delta = grid.getBoundingClientRect().top - before
      if (delta) window.scrollBy({ top: delta, behavior: 'instant' })
    }
    if (!restoring && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const card of cards) card.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' })
    }
    if (document.activeElement === next) {
      const first = cards.find(card => card.offsetHeight)
      const target = archive ? first : first?.querySelector('a[href]:not([inert])')
      target?.focus({ preventScroll: true })
    }
  }

  async function more(restore = []) {
    if (!url || busy || signal.aborted) return
    busy = true
    observer?.disconnect()
    const restoring = restore.length > 0
    next.setAttribute('aria-busy', 'true')
    next.setAttribute('aria-disabled', 'true')
    next.textContent = translate('feedLoading', '正在加载…')
    try {
      let overlap = 0
      do {
        const source = await readPage(url, signal)
        if (signal.aborted || !list.isConnected) return
        const remote = source.querySelector('#page-root')?.querySelector(listSelector)
        const batch = remote?.querySelector(selector)
        const entries = batch && items(batch)
        if (!entries?.length || remote.dataset.pageList !== key ||
            (!key && !remote.hasAttribute('data-home-feed')) || batch.tagName !== grid.tagName) {
          throw new Error()
        }

        const cards = freshCards(entries, known)
        const following = resolve(remote.querySelector(nextSelector))
        if (cards.length) append(cards, source, restoring)
        else overlap += entries.length
        pages.push(url)
        url = following && following !== route && !pages.includes(following) ? following : null
        if (url) next.href = url
        // 只重放仍与服务端一致的链接。普通续页遇到整页重复时继续找第一批新内容。
        if (restoring ? restore[pages.length] !== url : cards.length) break
        if (overlap > known.size) throw new Error()
      } while (url)

      if (!url) {
        if (document.activeElement === next) {
          grid.tabIndex = -1
          grid.focus({ preventScroll: true })
        }
        next.remove()
        if (!pager.querySelector('[data-feed-previous]')) pager.remove()
      } else {
        next.textContent = loadMore
        observer?.observe(next)
      }
      if (!restoring) {
        persist()
        const count = formatMessage(translate('feedLoaded', '已加载，共 {0} 条'), { 0: known.size })
        announce(url ? count : count + ' · ' + translate('feedEnd', '已全部加载'))
      } else announce(translate('feedRestored', '已恢复列表'))
    } catch {
      if (signal.aborted) return
      // 停止观察，保留真实链接，等用户主动重试，避免断网时循环请求。
      next.textContent = translate('feedRetry', '重试加载')
      announce(translate('feedError', '暂时无法加载，请重试'))
    } finally {
      next.removeAttribute('aria-busy')
      next.removeAttribute('aria-disabled')
      busy = false
    }
  }

  return {
    pages,
    more,
    start(saved) {
      if (saved?.[0] === url) return more(saved)
      observer?.observe(next)
    },
    stop() {
      observer?.disconnect()
      controller.abort()
    },
  }
}
