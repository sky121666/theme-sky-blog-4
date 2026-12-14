/* @halo-contract plugin=PluginMoments surface=rest-api contract=1.16.1 */
import { momentHref } from './moment-tags.js'

// 公开接口默认按创建时间排序，普通 owner 参数不筛选。沿用作者页的发布时间顺序。
export function albumUrl(owner, page, size) {
  const query = new URLSearchParams({ fieldSelector: 'spec.owner=' + owner, sort: 'spec.releaseTime,desc', page, size })
  return '/apis/api.moment.halo.run/v1alpha1/moments?' + query
}

export function albumItems(result, owner, page, known, origin = location.origin) {
  if (result?.page !== page || !Array.isArray(result.items) || typeof result.hasNext !== 'boolean'
    || (result.hasNext && !result.items.length)) throw new Error('影集分页不完整')
  const fresh = new Map()
  for (const item of result.items) {
    const spec = item?.spec
    const name = item?.metadata?.name
    const media = spec?.content?.medium
    const first = media?.[0]
    if (spec?.owner !== owner || spec.visible !== 'PUBLIC' || spec.approved !== true ||
      !name || !first?.url || !['PHOTO', 'VIDEO'].includes(first.type)) continue
    const href = '/moments/' + encodeURIComponent(name)
    if (known.has(href) || fresh.has(href)) continue
    let url
    try {
      url = new URL(first.url, origin)
    } catch {
      continue
    }
    if (!['http:', 'https:'].includes(url.protocol)) continue
    fresh.set(href, { name, href, src: url.href, type: first.type, count: media.length })
  }
  return [...fresh.values()]
}

function tileFor(template, item, index) {
  const tile = template.content.firstElementChild.cloneNode(true)
  const video = item.type === 'VIDEO'
  tile.href = momentHref(item.href)
  tile.dataset.mediaType = item.type
  tile.setAttribute('aria-label', tile.getAttribute('aria-label').replace('@index', index).replace('@count', item.count))
  tile.querySelector(video ? 'img' : 'video').remove()
  const cover = tile.firstElementChild
  const badge = tile.querySelector('.profile-tile-badge--video')
  if (video) {
    badge.id = 'video-info-' + item.name
    tile.setAttribute('aria-describedby', badge.id)
  } else {
    badge.remove()
    cover.alt = cover.alt.replace('@index', index)
  }
  if (item.count > 1) tile.querySelector('.profile-tile-count span').textContent = item.count
  else tile.querySelectorAll('.profile-tile-count, .profile-tile-badge--album').forEach(node => node.remove())
  cover.src = item.src
  return tile
}

// 影集与文章各有独立的分页游标。只保存已加载的页数，回到作者页时重新核对公开内容。
export function initialiseAlbum(body, signal, { initialiseMomentVideos, announce, translate, formatMessage }) {
  const button = body?.querySelector('[data-album-more]')
  if (!button) return
  const grid = body.querySelector('[data-profile-grid]')
  const template = body.querySelector('[data-album-tile]')
  const empty = body.querySelector('[data-album-empty]')
  const { owner, size } = button.dataset
  const known = new Set(Array.from(grid.children, tile => tile.pathname))
  let photos = grid.querySelectorAll('[data-media-type="PHOTO"]').length
  let page = Number(button.dataset.page)
  let busy = false
  let observer
  const saved = history.state
  const restore = saved?.route === location.href ? saved.albumPage : 0
  const more = button.textContent

  function append(items) {
    const cards = items.map((item, i) => tileFor(template, item, known.size + i + 1))
    if (!cards.length) return false
    const top = body.hasAttribute('data-single-medium') && grid.getBoundingClientRect().top
    grid.append(...cards)
    for (const card of cards) {
      known.add(card.getAttribute('href'))
      if (card.dataset.mediaType === 'PHOTO') photos++
      else initialiseMomentVideos(card)
    }
    const counts = [known.size, photos, known.size - photos]
    body.querySelectorAll('.profile-media-count').forEach((el, i) => { el.textContent = counts[i] })
    body.querySelector('.profile-media-ring').style.setProperty('--pf-photo-deg', photos / known.size * 360 + 'deg')
    if (photos && photos < known.size) body.removeAttribute('data-single-medium')
    if (top < 0) {
      const diff = grid.getBoundingClientRect().top - top
      if (diff) window.scrollBy({ top: diff, behavior: 'instant' })
    }
    const first = cards.find(card => card.offsetHeight)
    if (first && document.activeElement === button) first.focus({ preventScroll: true })
    return !!first
  }

  async function load(until = 0) {
    if (busy || signal.aborted || !button.offsetHeight) return
    busy = true
    observer?.disconnect()
    button.setAttribute('aria-busy', 'true')
    button.setAttribute('aria-disabled', 'true')
    button.textContent = translate('feedLoading', '正在加载…')
    try {
      let visible
      let skipped = 0
      do {
        const response = await fetch(albumUrl(owner, page, size), {
          credentials: 'omit', redirect: 'error', headers: { Accept: 'application/json' },
          signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : signal,
        })
        if (!response.ok) throw new Error('影集请求失败')
        const result = await response.json()
        if (signal.aborted || !button.isConnected) return
        visible = append(albumItems(result, owner, page, known))
        if (!history.state?.sheet && history.state?.route === location.href && !until) {
          history.replaceState({ ...history.state, albumPage: page, scrollY }, '')
        }
        page++
        if (!result.hasNext) {
          if (document.activeElement === button) {
            grid.tabIndex = -1
            grid.focus({ preventScroll: true })
          }
          button.hidden = true
          empty.hidden = known.size > 0
          break
        }
        // 连续没有当前筛选的媒体时，保留手动入口，避免后台扫完整个作者历史。
      } while (button.offsetHeight && (until ? page <= until : !visible && ++skipped < 2))
      button.textContent = more
      if (!button.hidden && (visible || until || !button.offsetHeight)) observer?.observe(button)
      if (!until && body.querySelector('#profile-tab-album').checked) {
        announce(button.hidden ? translate('feedEnd', '已全部加载') :
          formatMessage(translate('feedLoaded', '已加载，共 {0} 条'), { 0: known.size }))
      }
    } catch {
      if (signal.aborted) return
      button.textContent = translate('feedRetry', '重试加载')
      if (button.offsetHeight) announce(translate('feedError', '暂时无法加载，请重试'))
    } finally {
      button.removeAttribute('aria-busy')
      button.removeAttribute('aria-disabled')
      busy = false
    }
  }

  empty.hidden = true
  button.hidden = false
  // 部分浏览器在 pagehide 之前已复制刷新用的历史条目。等滚动结束再保存，恢复过程中不覆盖目标位置。
  window.addEventListener('scrollend', () => {
    const state = history.state
    if (!busy && state?.albumPage && !state.sheet && state.route === location.href && state.scrollY !== scrollY) {
      history.replaceState({ ...state, scrollY }, '')
    }
  }, { signal })
  button.addEventListener('click', () => load(), { signal })
  if ('IntersectionObserver' in window && !navigator.connection?.saveData) {
    observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) load()
    }, { rootMargin: '420px 0px' })
    signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  }
  if (restore >= page) {
    if (button.offsetHeight) return load(restore)
    body.querySelector('#profile-tab-album').addEventListener('change', () => load(restore), { once: true, signal })
  }
  observer?.observe(button)
}
