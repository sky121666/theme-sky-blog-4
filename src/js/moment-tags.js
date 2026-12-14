/* @halo-contract plugin=PluginMoments surface=route,template contract=1.16.1 */
const tagPattern = /(^|[\s，。！？、；：,.!?;:])#([\p{L}\p{N}_-]{1,48})/gu

function createTagLink(tag) {
  const link = document.createElement('a')
  link.setAttribute('href', canonicalMomentTagHref(tag))
  link.textContent = `#${tag}`
  return link
}

function parseTextNode(node) {
  const source = node.nodeValue || ''
  const fragment = document.createDocumentFragment()
  let cursor = 0

  source.replace(tagPattern, (match, prefix, tag, offset) => {
    const tagStart = offset + prefix.length
    fragment.append(source.slice(cursor, tagStart))
    fragment.append(createTagLink(tag))
    cursor = tagStart + tag.length + 1
    return match
  })

  if (!cursor) return
  fragment.append(source.slice(cursor))
  node.replaceWith(fragment)
}

function shouldSkipTextNode(node) {
  const parent = node.parentElement
  return !parent || Boolean(parent.closest('a, code, pre, script, style, textarea, [data-moment-tags-ready]'))
}

function normalizeTag(value) {
  if (value == null) return ''

  let normalized = String(value)
  try {
    normalized = decodeURIComponent(normalized)
  } catch {
    // Keep the original value when a malformed URL encoding is encountered.
  }

  return normalized.replace(/^#+/, '').trim()
}

// Halo 为服务端链接附带预览主题。浏览器生成的瞬间链接只继承这一个参数。
export function momentHref(path, search = location.search) {
  const preview = new URLSearchParams(search).get('preview-theme')
  return preview ? path + (path.includes('?') ? '&' : '?') + 'preview-theme=' + encodeURIComponent(preview) : path
}

export function canonicalMomentTagHref(value, search) {
  const tag = normalizeTag(value)
  return momentHref(tag ? `/moments?tag=${encodeURIComponent(tag)}` : '/moments', search)
}

export function getTagFromLink(link, base = document.baseURI, origin = location.origin) {
  const href = link.getAttribute('href')
  // 仅有片段的链接会继承当前页的查询参数，不能据此把它当成标签。
  if (!href?.includes('?') || href.trimStart().startsWith('#')) return
  try {
    const url = new URL(href, base)
    if (url.origin === origin && /^\/moments\/?$/.test(url.pathname)) {
      return normalizeTag(url.searchParams.get('tag'))
    }
  } catch {
    // Leave malformed links alone.
  }
}

function normaliseSourceTagLinks(source) {
  const inline = new Map()
  source.querySelectorAll('a[href]').forEach((link) => {
    const tag = getTagFromLink(link)
    if (!tag) return
    inline.set(link, tag)
    link.classList.add('moment-inline-tag')
    link.setAttribute('href', canonicalMomentTagHref(tag))
    link.dataset.pjax = ''
    if (normalizeTag(link.textContent) === tag) link.textContent = `#${tag}`
  })
  return inline
}

// 用空文本节点保留原位置，换栏时只恢复需要显示的入口。
function tagSlot(link) {
  const slot = document.createTextNode('')
  return hidden => hidden ? link.replaceWith(slot) : slot.replaceWith(link)
}

const tagUpdates = new WeakMap()

// 卡片的宽度由瀑布流分配，在算高度前同步可见标签，避免二次排版和观察器回环。
export function syncCardTags(card) {
  tagUpdates.get(card)?.()
}

function removeDuplicateCardTags(source, inline) {
  const card = source.closest('.moment-card')
  const list = (card || source.closest('.moment-detail'))?.querySelector('.moment-card-tags')
  const hideList = list && tagSlot(list)
  const tags = [...(list?.querySelectorAll('a') || [])].map(link => ({
    tag: getTagFromLink(link), hide: tagSlot(link),
  }))

  function update() {
    const visible = new Set()
    const box = card && inline.size && source.getBoundingClientRect()
    for (const [link, tag] of inline) {
      if (box) {
        const rect = link.getBoundingClientRect()
        link.inert = !rect.width || !rect.height || rect.top < box.top || rect.bottom > box.bottom
          || rect.left < box.left || rect.right > box.right || getComputedStyle(link).visibility !== 'visible'
        if (link.inert) continue
      }
      visible.add(tag)
    }
    for (const { tag, hide } of tags) {
      if (!tag) continue
      hide(visible.has(tag))
      visible.add(tag)
    }
    hideList?.(!list.querySelector('a'))
  }

  if (card && inline.size && card.closest('[data-masonry]')) {
    tagUpdates.set(card, update)
    if (card.dataset.masonryColumn == null) return
  }
  update()
}

export function initialiseMomentTags(scope = document) {
  const sources = [
    ...(scope.matches?.('[data-moment-tag-source]') ? [scope] : []),
    ...(scope.querySelectorAll?.('[data-moment-tag-source]') || []),
  ]

  sources.forEach((source) => {
    if (source.dataset.momentTagsReady === 'true') return

    const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue?.includes('#') || shouldSkipTextNode(node)) return NodeFilter.FILTER_REJECT
        return NodeFilter.FILTER_ACCEPT
      },
    })
    const textNodes = []
    while (walker.nextNode()) textNodes.push(walker.currentNode)
    textNodes.forEach(parseTextNode)
    removeDuplicateCardTags(source, normaliseSourceTagLinks(source))
    source.dataset.momentTagsReady = 'true'
  })
}
