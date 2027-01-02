/* @halo-contract plugin=PluginMoments surface=route,template contract=1.20.1 */
import { queryScope } from './messages.js'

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

function normalizeTag(value, decode = true) {
  if (value == null) return ''

  let normalized = String(value)
  if (decode) {
    try {
      normalized = decodeURIComponent(normalized)
    } catch {
      // Keep the original value when a malformed URL encoding is encountered.
    }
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
      return normalizeTag(url.searchParams.get('tag'), false)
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

const tagEntries = new WeakMap()

function measureTags(entry) {
  const { card, source, inline } = entry
  const visible = new Set()
  const box = card && inline.size && source.getBoundingClientRect()
  const states = []
  for (const [link, tag] of inline) {
    let inert = false
    if (box) {
      const r = link.getBoundingClientRect()
      inert = !r.width || !r.height || r.top < box.top || r.bottom > box.bottom
        || r.left < box.left || r.right > box.right || getComputedStyle(link).visibility !== 'visible'
    }
    states.push([link, inert])
    if (!inert) visible.add(tag)
  }
  return [entry, states, visible]
}

function applyTags([entry, states, visible]) {
  for (const [link, inert] of states) link.inert = inert
  for (const { tag, hide } of entry.tags) {
    if (!tag) continue
    hide(visible.has(tag))
    visible.add(tag)
  }
  entry.hideList?.(!entry.list.querySelector('a'))
}

// 两阶段先读后写同步可见标签，避免瀑布流对每张卡片触发强制回流。
export function batchSyncCardTags(cards) {
  const measured = []
  for (const card of cards) {
    const entry = tagEntries.get(card)
    if (entry) measured.push(measureTags(entry))
  }
  for (const item of measured) applyTags(item)
}

function removeDuplicateCardTags(source, inline) {
  const card = source.closest('.moment-card')
  const list = (card || source.closest('.moment-detail'))?.querySelector('.moment-card-tags')
  const entry = {
    card, source, inline, list,
    hideList: list && tagSlot(list),
    tags: [...(list?.querySelectorAll('a') || [])].map(link => ({
      tag: getTagFromLink(link), hide: tagSlot(link),
    })),
  }

  if (card && inline.size && card.closest('[data-masonry]')) {
    tagEntries.set(card, entry)
    if (card.dataset.masonryColumn == null) return
  }
  applyTags(measureTags(entry))
}

export function initialiseMomentTags(scope = document) {
  queryScope(scope, '[data-moment-tag-source]').forEach((source) => {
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
