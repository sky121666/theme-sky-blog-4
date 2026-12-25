// 只有新旧页面明确声明同一列表、保留区仍一致时才缩小 Swup 的替换范围。
const listSelector = '#page-root [data-page-list]'
const channel = '.channel-track'
const totals = '.archive-heading .archive-total'

function sameProfile(current, incoming) {
  // 忽略视频时长、简介开关等运行状态。作者资料、媒体顺序或可见范围变化时用新页面。
  const summary = (root) => [
    root.querySelector('.profile-heading')?.textContent,
    root.querySelector('.profile-avatar')?.innerHTML,
    root.querySelector('.profile-bio')?.textContent,
    ...Array.from(root.querySelectorAll('.profile-tile'), (tile) => [
      tile.getAttribute('href'), tile.dataset.mediaType, tile.firstElementChild?.getAttribute('src'),
      tile.querySelector('.profile-tile-count')?.textContent,
    ]),
  ]
  return JSON.stringify(summary(current)) === JSON.stringify(summary(incoming))
}

function sameChannels(current, incoming) {
  // 当前项的类名和 aria-current 由浏览器添加，只核对服务端的标签及其顺序。
  const links = (root) => Array.from(root.querySelectorAll('.channel-tab'), link => [link.getAttribute('href'), link.textContent])
  return current && incoming && JSON.stringify(links(current)) === JSON.stringify(links(incoming))
}

export function containersFor(current, incoming) {
  const list = current.querySelector(listSelector)
  const next = incoming.querySelector(listSelector)
  const key = list?.dataset.pageList
  if (!key || next?.dataset.pageList !== key || current.documentElement.lang !== incoming.documentElement.lang) return
  if (key === 'archives') {
    if (current.querySelector(totals) && incoming.querySelector(totals)) return [listSelector, totals]
    return
  }
  if (key === 'moments') {
    if (!sameChannels(current.querySelector(channel), incoming.querySelector(channel))) return
  } else if (key.startsWith('author:')) {
    if (!sameProfile(current, incoming)) return
  } else if (!/^(tag|category):/.test(key) || !list.previousElementSibling?.isEqualNode(next.previousElementSibling)) {
    return
  }
  return [listSelector]
}

// 同一作者入口可能对应多张卡片。保存卡片地址，而非卡片在列表中的序号。
function readingKey(link) {
  const card = link.closest('.xhs-card')?.dataset
  return [card?.momentUrl || card?.postName, link.getAttribute('href')].join(' ')
}

function profileState() {
  if (!document.querySelector('[data-profile-posts]')) return
  return {
    authorTab: document.querySelector('.profile-radio[name=profile-tab]:checked')?.id,
    profileMedia: document.querySelector('.profile-media-radio:checked')?.id,
    profileBio: document.querySelector('.profile-bio-toggle')?.getAttribute('aria-expanded') === 'true',
  }
}

/**
 * 离开当前页面时捕获并合并至 `history.state` 的位置与作者页快照。
 * @typedef {object} PageOriginSnapshot
 * @property {string | null} readingLink 触发跳转的列表卡片锚点键
 * @property {number | null} readingTop 锚点相对视口顶部的偏移
 * @property {number | undefined} channelX 频道栏横向滚动偏移
 * @property {string} [authorTab] 作者页页签单选框 ID
 * @property {string} [profileMedia] 作者页媒体筛选单选框 ID
 * @property {boolean} [profileBio] 作者页简介是否展开
 */

// popstate 发生时浏览器已切换条目。仅保存离开时的位置，返回对应记录即取走，不缓存页面。
const positions = new Map()
let renderedId
/**
 * @param {import('swup').Visit} visit
 * @returns {PageOriginSnapshot}
 */
export function captureOrigin(visit) {
  const trigger = visit.trigger.el
  const channelX = document.querySelector(channel)?.scrollLeft
  if (visit.history.popstate && renderedId != null && renderedId !== history.state?.random) {
    positions.set(renderedId, { channelX, scrollY, readingTop: null })
    if (positions.size > 32) positions.delete(positions.keys().next().value)
  }
  return {
    readingLink: trigger?.closest('#page-root') ? readingKey(trigger) : null,
    readingTop: trigger?.closest('.xhs-card') ? trigger.getBoundingClientRect().top : null,
    channelX,
    ...profileState(),
  }
}

export function prepareVisit(visit, incoming) {
  const id = history.state?.random
  if (visit.history.popstate && positions.has(id)) {
    history.replaceState({ ...history.state, ...positions.get(id) }, '')
    positions.delete(id)
  }
  const containers = containersFor(document, incoming)
  if (!containers) return
  visit.containers = containers
  visit.scroll.reset = false
  if (!visit.history.popstate && document.querySelector('[data-profile-posts]')) {
    // 仅同作者翻页时沿用资料头状态。记录在目标条目，之后两个条目可以独立变化。
    history.replaceState({ ...history.state, ...profileState(), route: location.href }, '')
  }
}

export function settleVisit(visit, root, feedPages) {
  const restoring = visit.history.popstate
  const state = history.state || {}
  renderedId = state.random
  const local = root.id !== 'page-root'
  const entry = restoring && state.readingLink && [...document.querySelectorAll('#page-root a[data-pjax]')]
    .find(link => readingKey(link) === state.readingLink && link.offsetWidth && !link.inert)
  // 慢请求期间可能已切到影集，文章结果在后台就绪即可，不打断影集滚动或焦点。
  const album = local && root.matches('[data-profile-posts]') && !root.offsetWidth
  let top = restoring ? Number(state.scrollY) || 0 : album ? scrollY : 0
  if (entry && top && state.readingTop != null && state.readingTop >= 0 && state.readingTop < innerHeight) {
    top = Math.max(0, scrollY + entry.getBoundingClientRect().top - state.readingTop)
  } else if (local && !restoring && !album && !['moments', 'archives'].includes(root.dataset.pageList)) {
    // 瞬间的筛选栏原本就在顶部。其他列表保留一小段标题或页签作为上下文。
    const anchor = root.matches('[data-profile-posts]') ? document.querySelector('.profile-tabs') || root : root
    top = Math.max(0, scrollY + anchor.getBoundingClientRect().top - document.querySelector('.app-header').offsetHeight - 12)
  }

  history.replaceState({
    ...state, ...profileState(), route: location.href, sheet: null, scrollY: top, feedPages,
    channelX: document.querySelector(channel)?.scrollLeft,
  }, '')
  if (album && !restoring) return
  if (restoring || local) window.scrollTo({ top, behavior: 'instant' })

  const tab = visit.trigger.el
  const target = entry || (album && document.querySelector('#profile-tab-album')) || (tab?.isConnected && tab.matches('.channel-tab') ? tab : root)
  if (target === root && local) root.tabIndex = -1
  target.focus({ preventScroll: true })
  if (!restoring) root.classList.add('page-enter')
}
