import { prepareCardCover } from './card-cover.js'
import { syncCardTags } from './moment-tags.js'

const masonryEngines = new WeakMap()
const preparedImages = new WeakSet()

function masonryContainers(scope = document) {
  return [
    ...(scope.matches?.('[data-masonry]') ? [scope] : []),
    ...(scope.querySelectorAll?.('[data-masonry]') || []),
  ]
}

function directCards(container) {
  return [...container.children].filter((child) => child.matches('.xhs-card'))
}

function shortestColumn(heights) {
  return heights.reduce(
    (shortest, height, index) => (height < heights[shortest] ? index : shortest),
    0,
  )
}

function layoutMasonry(engine) {
  const { container, cards, boxes } = engine
  if (!container.isConnected || !cards.length) return

  const width = container.clientWidth
  if (!width) return
  const style = getComputedStyle(container)
  const columnCount = Number(style.getPropertyValue('--masonry-columns')) || 2
  const gap = Number.parseFloat(style.getPropertyValue('--masonry-gap')) || 12
  const cardWidth = Math.max(0, (width - gap * (columnCount - 1)) / columnCount)

  // 首排、换宽、换间距或换列数时才重新分列并取真实比例；平时沿用已定列，同屏卡片不换列、不移动。
  if (engine.width !== width || engine.columnCount !== columnCount || engine.gap !== gap) {
    engine.gap = gap
    boxes.clear()
    engine.width = width
    engine.columnCount = columnCount
    cards.forEach((card) => {
      delete card.dataset.masonryColumn
      card.querySelectorAll('.cover img, .moment-cover img, .moment-cover video').forEach((media) => prepareCardCover(media))
    })
  }

  // 同一布局内只会向末尾追加，换宽或换列时缓存已清空。
  const added = cards.slice(boxes.size)
  added.forEach((card) => {
    boxes.set(card, {})
    card.style.position = 'absolute'
    card.style.width = `${cardWidth}px`
    card.removeAttribute('data-masonry-featured')
  })

  added.forEach(syncCardTags)
  // 先集中读取高度，再集中写入位置，避免在每张卡片之间反复触发布局计算。
  const cardHeights = cards.map((card) => {
    const box = boxes.get(card)
    if (box.height == null || !engine.cardResizeObserver) box.height = card.offsetHeight
    return box.height
  })
  const heights = new Array(columnCount).fill(0)
  cards.forEach((card, index) => {
    const box = boxes.get(card)
    if (box.column == null) {
      box.column = shortestColumn(heights)
      card.dataset.masonryColumn = String(box.column)
    }
    const column = box.column
    const left = column * (cardWidth + gap)
    const top = heights[column]
    if (box.left !== left) card.style.left = `${left}px`
    if (box.top !== top) card.style.top = `${top}px`
    box.left = left
    box.top = top
    heights[column] += cardHeights[index] + gap
  })

  const height = `${Math.max(0, Math.max(...heights) - gap)}px`
  if (container.style.height !== height) container.style.height = height
  container.dataset.masonryLaidOut ??= 'true'
}

function scheduleMasonryLayout(container, card) {
  const engine = container ? masonryEngines.get(container) : null
  if (!engine) return
  const box = engine.boxes.get(card)
  if (box) box.height = null
  if (engine.layoutFrame) return
  engine.layoutFrame = requestAnimationFrame(() => {
    engine.layoutFrame = 0
    layoutMasonry(engine)
  })
}

export function prepareImages(scope = document) {
  scope.querySelectorAll('.xhs-card .cover img, .xhs-card .moment-cover img, .post-hero img').forEach((image) => {
    // 翻页时传入的是整张照片墙。不要重复测量、绑定之前的图片。
    if (preparedImages.has(image)) return
    preparedImages.add(image)
    const cover = image.closest('.cover, .moment-cover')
    const reveal = () => {
      prepareCardCover(image)
      image.classList.remove('is-loading')
      image.classList.add('is-loaded')
      if (cover?.classList.contains('is-error')) {
        cover.classList.remove('is-error')
        cover.querySelector('.cover-error')?.remove()
      }
      cover?.classList.add('is-ready')
      scheduleMasonryLayout(image.closest('.masonry[data-masonry-ready]'), image.closest('.xhs-card'))
    }
    // 失败不改槽位尺寸：在占位里画静态照片图标，链接和可读名称仍来自原锚点。
    const fail = () => {
      image.classList.remove('is-loading', 'is-loaded')
      if (!cover || cover.querySelector('.cover-error')) return
      cover.insertAdjacentHTML('beforeend', '<svg class="cover-error" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 8h.01M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6Z"/><path d="m3 16 5-5c.928-.893 2.072-.893 3 0l5 5"/><path d="m14 14 1-1c.928-.893 2.072-.893 3 0l3 3"/></svg>')
      cover.classList.add('is-ready', 'is-error')
    }
    image.addEventListener('load', reveal)
    image.addEventListener('error', fail)
    if (!image.complete) image.classList.add('is-loading')
    else if (image.naturalWidth) reveal()
    else fail()
  })
}

export function initialiseStableMasonry(scope = document) {
  masonryContainers(scope).forEach((container) => {
    if (masonryEngines.has(container)) return
    const cards = directCards(container)
    if (!cards.length) return

    const engine = {
      container,
      cards,
      boxes: new Map(),
      cardResizeObserver: null,
      containerResizeObserver: null,
      layoutFrame: 0,
    }
    masonryEngines.set(container, engine)
    container.dataset.masonryReady = 'true'

    if ('ResizeObserver' in window) {
      engine.cardResizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) scheduleMasonryLayout(container, entry.target)
      })
      cards.forEach((card) => engine.cardResizeObserver.observe(card))

      // 侧栏随视口连续变化，整数 clientWidth 可能漏掉跨容器断点的零点几像素。
      let previousWidth
      engine.containerResizeObserver = new ResizeObserver(([entry]) => {
        const width = entry.contentRect.width
        if (previousWidth !== width) scheduleMasonryLayout(container)
        previousWidth = width
      })
      engine.containerResizeObserver.observe(container)
    }

    layoutMasonry(engine)
  })
}

// 新卡片已挂载并完成文本、标签和媒体初始化，恢复滚动前同步算出整列高度。
export function layoutAppendedCards(container, cards) {
  const engine = masonryEngines.get(container)
  if (!engine) return
  cards.forEach((card) => {
    engine.cards.push(card)
    engine.cardResizeObserver?.observe(card)
  })
  layoutMasonry(engine)
}

const identity = card => card.dataset.momentUrl || card.dataset.postName
const coverOf = card => card.querySelector('.moment-cover, .cover')

// 同一张图首次入屏可能只有横图占位，后退时却已命中缓存。只记列位和裁切，不保存正文或图片。
export function captureMasonry(scope) {
  const engine = masonryEngines.get(scope.querySelector('[data-masonry]'))
  if (!engine) return
  return {
    width: engine.width,
    columns: engine.columnCount,
    cards: engine.cards.map(card => [identity(card), card.dataset.masonryColumn, coverOf(card)?.dataset.coverShape]),
  }
}

export function restoreMasonry(scope, saved) {
  const engine = masonryEngines.get(scope.querySelector('[data-masonry]'))
  if (!saved || !engine || saved.width !== engine.container.clientWidth || saved.columns !== engine.columnCount) return
  const { cards } = saved
  if (cards.length !== engine.cards.length || cards.some(([id, col], i) =>
    id !== identity(engine.cards[i]) || !(col >= 0 && col < saved.columns))) return
  engine.cards.forEach((card, index) => {
    const box = engine.boxes.get(card)
    if (box) {
      box.column = Number(cards[index][1])
      box.height = null
    }
    card.dataset.masonryColumn = cards[index][1]
    const cover = coverOf(card)
    if (cover) cover.dataset.coverShape = cards[index][2] || 'landscape'
  })
  layoutMasonry(engine)
}

export function disposeStableMasonry(scope = document) {
  masonryContainers(scope).forEach((container) => {
    const engine = masonryEngines.get(container)
    if (!engine) return
    engine.cardResizeObserver?.disconnect()
    engine.containerResizeObserver?.disconnect()
    if (engine.layoutFrame) cancelAnimationFrame(engine.layoutFrame)
    engine.cards.forEach((card) => {
      card.style.removeProperty('position')
      card.style.removeProperty('width')
      card.style.removeProperty('left')
      card.style.removeProperty('top')
      card.removeAttribute('data-masonry-featured')
      delete card.dataset.masonryColumn
    })
    container.style.removeProperty('height')
    delete container.dataset.masonryReady
    delete container.dataset.masonryLaidOut
    masonryEngines.delete(container)
  })
}
