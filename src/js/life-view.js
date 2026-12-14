import { photoFrame, photoLayer } from './photo-motion.js'
import { disposeStableMasonry, initialiseStableMasonry } from './masonry.js'

// 日常与影集共用同一个封面入口：照片和视频都必须能被识别，视频独占首页时也能切换。
const COVER_SELECTOR = '.moment-cover > img, .moment-cover > video'
const DAILY_RADIUS = 12
const ALBUM_RADIUS = 3
const MAX_FLIPPING_COVERS = 3
const MAX_FADING_COVERS = 24
const MOTION = { duration: 320, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'both' }
const FADE_MOTION = { duration: 200, easing: 'ease-out', fill: 'backwards' }
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function geometryFromRect(element, radius) {
  const rect = element.getBoundingClientRect()
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
    radius,
    naturalWidth: element.naturalWidth || element.videoWidth || 0,
    naturalHeight: element.naturalHeight || element.videoHeight || 0,
  }
}

function isInView(geometry, viewportHeight) {
  return Boolean(geometry)
    && geometry.width > 0
    && geometry.height > 0
    && geometry.bottom > -160
    && geometry.top < viewportHeight + 160
}

function travelBetween(from, to) {
  return Math.hypot(
    to.left - from.left + (to.width - from.width) / 2,
    to.top - from.top + (to.height - from.height) / 2,
  )
}

// 从动画自身保存的起止几何插值，不回读被 CSS 压缩过的 computed clip-path。
function interpolateGeometry(start, end, progress) {
  return {
    left: start.left + (end.left - start.left) * progress,
    top: start.top + (end.top - start.top) * progress,
    right: start.right + (end.right - start.right) * progress,
    bottom: start.bottom + (end.bottom - start.bottom) * progress,
    width: start.width + (end.width - start.width) * progress,
    height: start.height + (end.height - start.height) * progress,
    radius: start.radius + (end.radius - start.radius) * progress,
    naturalWidth: start.naturalWidth,
    naturalHeight: start.naturalHeight,
  }
}

// 键盘聚焦优先。没有合适的同屏参照时只淡入，长距离不搬动照片。
function selectMotion(covers, startFrames, endFrames, viewportHeight) {
  const visible = covers.filter((cover) => isInView(endFrames.get(cover), viewportHeight))
  const candidates = visible.filter((cover) => {
    const from = startFrames.get(cover)
    return cover.tagName === 'IMG' && from.naturalWidth && from.naturalHeight
      && from.top >= 0 && from.bottom <= viewportHeight
      && travelBetween(from, endFrames.get(cover)) < Math.max(from.width, from.height) * 1.5
  })
  const focused = document.activeElement?.closest('.moment-cover')?.querySelector('img')
  const reference = candidates.includes(focused) ? focused : candidates[0]
  if (!reference) return { flights: [], fades: visible }

  const origin = startFrames.get(reference)
  const distance = (cover) => travelBetween(startFrames.get(cover), endFrames.get(cover))
  const neighbours = candidates.filter((cover) => {
    const from = startFrames.get(cover)
    return cover !== reference && Math.abs(from.top - origin.top) < origin.height * 0.7
  })
  neighbours.sort((first, second) => distance(first) - distance(second))
  const flights = [reference, ...neighbours.slice(0, MAX_FLIPPING_COVERS - 1)]
  return { flights, fades: visible.filter((cover) => !flights.includes(cover)) }
}

export function initialiseLifeView(scope, view) {
  const controls = scope.querySelector('[data-life-views]')
  const grid = scope.querySelector('#life-feed .moment-masonry')
  if (!controls || !grid || !grid.querySelector(COVER_SELECTOR)) return
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && !CSS.supports('selector(:has(*))')) return

  const feed = grid.parentElement || controls.parentElement
  const buttons = Array.from(controls.querySelectorAll('[data-view]'))
  const canAnimate = typeof Element !== 'undefined'
    && typeof Element.prototype.animate === 'function'
    && typeof window.matchMedia === 'function'

  let layer = null
  let flightAnimations = []
  let ghostRecords = []
  let hiddenCovers = []
  let listeners
  let generation = 0
  let safetyTimer = 0

  // 清场只撤销动画与临时层，布局状态（日常/影集）由本次切换保留。
  function stopFlight() {
    generation += 1
    clearTimeout(safetyTimer)
    for (const animation of flightAnimations) {
      animation.onfinish = null
      animation.cancel()
    }
    for (const cover of hiddenCovers) cover.style.removeProperty('visibility')
    layer?.remove()
    flightAnimations = []
    ghostRecords = []
    hiddenCovers = []
    layer = null
    listeners?.abort()
  }

  function applyView(album) {
    // 切回日常必须先脱离方图状态，再让瀑布流测量卡片高度。
    grid.classList.toggle('album', album)
    if (album) disposeStableMasonry(grid)
    else initialiseStableMasonry(grid)
    controls.dataset.viewActive = album ? 'album' : 'daily'
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String((button.dataset.view === 'album') === album))
    }
  }

  function captureInFlightGeometry() {
    const frames = new Map()
    for (const record of ghostRecords) {
      frames.set(record.cover, interpolateGeometry(
        record.fromGeometry,
        record.toGeometry,
        record.animation.effect.getComputedTiming().progress ?? 0,
      ))
    }
    return frames
  }

  function reducedMotion() {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches
  }

  function startFlight(covers, startFrames, endFrames, mine) {
    const viewportHeight = window.innerHeight
    const { flights, fades } = selectMotion(covers, startFrames, endFrames, viewportHeight)

    // 远处卡片不做占位：只让真实封面的新位置就地淡入，避免闪烁。
    const fadingCovers = fades.slice(0, MAX_FADING_COVERS)

    if (!flights.length && !fadingCovers.length) return

    // 临时层挂在网格外（#life-feed 下），fixed 定位，不参与瀑布流测量或影集网格计数。
    layer = document.createElement('div')
    layer.className = 'life-flip-layer'
    layer.setAttribute('aria-hidden', 'true')
    feed.appendChild(layer)

    let remaining = 0
    const finished = () => {
      remaining -= 1
      if (remaining === 0 && generation === mine) stopFlight()
    }
    const track = (animation) => {
      flightAnimations.push(animation)
      remaining += 1
      animation.onfinish = finished
    }

    for (const cover of flights) {
      const source = cover.currentSrc || cover.src
      const from = startFrames.get(cover)
      const to = endFrames.get(cover)
      const ghost = photoLayer('life-flip-ghost', source, from)
      layer.appendChild(ghost)
      cover.style.visibility = 'hidden'
      hiddenCovers.push(cover)

      const animation = ghost.animate([photoFrame(from, from), photoFrame(to, from)], MOTION)
      ghostRecords.push({ cover, animation, fromGeometry: from, toGeometry: to })
      track(animation)
    }

    for (const cover of fadingCovers) {
      track(cover.animate([{ opacity: 0 }, { opacity: 1 }], FADE_MOTION))
    }

    if (remaining === 0) {
      stopFlight()
      return
    }
    listeners = new AbortController()
    const { signal } = listeners
    window.addEventListener('scroll', stopFlight, { capture: true, passive: true, signal })
    window.addEventListener('resize', stopFlight, { signal })
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') stopFlight()
    }, { signal })
    controls.addEventListener('focusout', (event) => {
      if (!event.relatedTarget || !controls.contains(event.relatedTarget)) stopFlight()
    }, { signal })
    grid.addEventListener('pointerdown', stopFlight, { capture: true, passive: true, signal })
    safetyTimer = setTimeout(() => {
      if (generation === mine) stopFlight()
    }, 500)
  }

  function switchView(album) {
    if (!canAnimate || reducedMotion() || navigator.connection?.saveData) {
      stopFlight()
      applyView(album)
      return
    }
    const previousFrames = captureInFlightGeometry()
    const covers = Array.from(grid.querySelectorAll(COVER_SELECTOR))
    const fromRadius = album ? DAILY_RADIUS : ALBUM_RADIUS
    const toRadius = album ? ALBUM_RADIUS : DAILY_RADIUS
    const startFrames = new Map()

    // 读阶段：先拿到旧布局几何与正在飞行的当前几何，再动 DOM。
    for (const cover of covers) {
      startFrames.set(cover, previousFrames.get(cover) || geometryFromRect(cover, fromRadius))
    }

    stopFlight()
    const mine = generation
    applyView(album)
    try {
      // 写布局之后统一读一次最终几何，供本轮飞行使用。
      const endFrames = new Map()
      for (const cover of covers) endFrames.set(cover, geometryFromRect(cover, toRadius))
      startFlight(covers, startFrames, endFrames, mine)
    } catch {
      stopFlight()
    }
  }

  // 数字只表示这次切换能看到多少条，不把当前页误当成全站总数。
  for (const button of buttons) {
    const selector = button.dataset.view === 'album' ? COVER_SELECTOR : '[data-moment-card]'
    button.querySelector('[data-view-count]').textContent = grid.querySelectorAll(selector).length
  }
  // 新批次也可能带来第一张封面。已有切换器仅同步数量，保留用户正在看的视图。
  if (controls.dataset.viewActive) return
  controls.hidden = false
  scope.querySelector('.home-feed-heading h2')?.setAttribute('hidden', '')
  applyView(view === 'album')

  controls.addEventListener('click', (event) => {
    const button = event.target.closest('[data-view]')
    if (!button || button.getAttribute('aria-pressed') === 'true') return
    const album = button.dataset.view === 'album'
    switchView(album)
    history.replaceState({ ...(history.state || {}), lifeView: button.dataset.view }, '')
  })
}
