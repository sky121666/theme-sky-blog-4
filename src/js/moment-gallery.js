/* @halo-contract plugin=PluginMoments surface=template contract=1.19.0 */
import { translate, formatMessage } from './messages.js'
import { bindGalleryImages } from './gallery-image.js'
import { visibleGalleryIndexes } from './gallery-pagination.js'
import { reducedMotion } from './sheet-motion.js'

const galleryStates = new WeakMap()

const SETTLE_MS = 260
const SETTLE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const AXIS_THRESHOLD = 8
const DISTANCE_RATIO = 0.22
const FLICK_SPEED = 0.5
const RESISTANCE = 0.35
const SAMPLE_WINDOW = 120

function clampIndex(index, total) {
  return Math.max(0, Math.min(index, total - 1))
}

export function gestureAxis(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_THRESHOLD) return 'pending'
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
}

function pauseMedia(slide) {
  slide.querySelectorAll('video, audio').forEach((media) => media.pause?.())
}

function warmSlide(state, index) {
  const slide = state.slides[index]
  const image = slide?.querySelector('[data-moment-gallery-image]')
  if (image) {
    image.loading = 'eager'
    image.decode?.().catch(() => {})
  }
  const video = slide?.querySelector('[data-moment-gallery-video]')
  if (video && video.preload === 'none') video.preload = 'metadata'
}

// 多图共用 CSS 预留的画框。只有单图或单个视频需要在解码后按原始比例展示。
function syncGalleryAspect({ gallery, slides, abort }) {
  if (slides.length !== 1) return
  const media = slides[0].querySelector('[data-moment-gallery-image], [data-moment-gallery-video]')
  if (!media) return
  const sync = () => {
    const width = media.naturalWidth || media.videoWidth
    const height = media.naturalHeight || media.videoHeight
    if (width && height) gallery.style.setProperty('--moment-gallery-aspect', `${width} / ${height}`)
  }
  sync()
  media.addEventListener(media.matches('video') ? 'loadedmetadata' : 'load', sync, { signal: abort.signal })
}

function pageIndexes(state, index) {
  return visibleGalleryIndexes(state.slides.length, index, state.limit)
}

function syncPagination(state, index) {
  const visibleIndexes = pageIndexes(state, index)
  const condensed = state.slides.length > visibleIndexes.length

  state.pagination?.classList.toggle('is-condensed', condensed)
  state.buttons.forEach((button, i) => {
    button.hidden = !visibleIndexes.includes(i)
  })
  if (state.position) {
    state.position.hidden = !condensed
    state.position.textContent = `${index + 1} / ${state.slides.length}`
  }
}

// 首尾按钮跟随最后一次意图，而不是还在播的旧页码：反向途中也能立即按上一张。
function syncControls(state, index) {
  state.controls.forEach((control) => {
    const disabled = control.dataset.momentGalleryStep === 'previous'
      ? index === 0
      : index === state.slides.length - 1
    if (disabled && document.activeElement === control) state.gallery.focus({ preventScroll: true })
    control.disabled = disabled
  })
}

function setActiveSlide(state, requestedIndex) {
  const index = clampIndex(requestedIndex, state.slides.length)
  // 在压缩分页隐藏旧点之前判断。若用户已按 Tab 离开，动画结束时不要抢回焦点。
  const followDot = state.pagination?.contains(document.activeElement)

  state.slides.forEach((slide, slideIndex) => {
    const active = slideIndex === index
    slide.classList.toggle('is-active', active)
    slide.setAttribute('aria-hidden', String(!active))
    slide.inert = !active
    if (!active) pauseMedia(slide)
  })

  state.buttons.forEach((button, i) => {
    const active = i === index
    button.classList.toggle('is-active', active)
    button.setAttribute('aria-selected', String(active))
    button.setAttribute('tabindex', active ? '0' : '-1')
  })
  syncPagination(state, index)
  syncControls(state, index)

  state.status.textContent = formatMessage(
    translate('galleryPosition', '第 {0} 个，共 {1} 个媒体'),
    { 0: index + 1, 1: state.slides.length },
  )
  state.index = index
  state.gallery.dispatchEvent(new CustomEvent('skyblog4:gallery-change', {
    bubbles: true,
    detail: { index, total: state.slides.length },
  }))
  warmSlide(state, index)
  warmSlide(state, index - 1)
  warmSlide(state, index + 1)
  if (followDot) state.buttons[index]?.focus({ preventScroll: true })
}

// 透明箭头区允许起手滑动（点按仍走 click 翻页）；原生媒体、链接、表单和其它按钮继续排除。
function isInteractiveTarget(target) {
  if (!(target instanceof Element)) return false
  if (target.closest('button[data-moment-gallery-step]')) return false
  return Boolean(target.closest('audio, video, a, input, select, textarea, button'))
}

/* ── 跟手切换：所有位移动画走 WAAPI（合成层），移帧只写 transform，不读布局 ── */

function cancelAnimations(state) {
  state.animations.forEach((animation) => animation.cancel())
  state.animations = []
}

function clearSlideStyles(state) {
  state.slides.forEach((slide) => {
    slide.style.transform = ''
    slide.style.opacity = ''
    slide.style.visibility = ''
    slide.style.willChange = ''
  })
}

// 保持到页点交接，避免短条在落点重复缩放。
function releaseDragging(state) {
  const release = () => {
    if (!state.dragging && !state.animations.length) {
      state.gallery.classList.remove('is-dragging')
    }
  }
  // WAAPI 的 finished 可能在本帧绘制前到达。拖动时先画一帧完整的选中点。
  if (state.ghost) requestAnimationFrame(() => requestAnimationFrame(release))
  else requestAnimationFrame(release)
}

// 动画收尾：把状态切到目标页并清掉内联位移动画。is-dragging 仍在，切换瞬时完成。
function commit(state, index) {
  if (state.disposed) return
  cancelAnimations(state)
  if (index !== state.index) setActiveSlide(state, index)
  clearSlideStyles(state)
  state.pendingTarget = undefined
  releaseDragging(state)
  clearDragDot(state)
}

// 只有新的横拖需要先确认手指按住的是哪一页。点按与键盘改向由 transitionTo 接管。
function settleNow(state) {
  if (state.animations.length) commit(state, state.pendingTarget ?? state.index)
}

function resetDrag(state) {
  if (state.pointerId !== null) {
    try { state.gallery.releasePointerCapture?.(state.pointerId) } catch { /* 捕获可能已释放 */ }
  }
  state.pointerId = null
  state.dragging = false
  state.axis = null
  state.samples = []
  state.dragNeighbor = null
  state.dragStep = 0
  state.dragOffset = 0
  clearSlideStyles(state)
  releaseDragging(state)
  clearDragDot(state)
}

function abortDrag(state, event) {
  if (state.pointerId === null) return
  if (event && event.pointerId !== undefined && state.pointerId !== event.pointerId) return
  if (state.dragging) resetDrag(state)
  else state.pointerId = null
}

function slideX(slide, x) {
  slide.style.transform = `translate3d(${x}px, 0, 0)`
}

// 拖动时只移动白色短条：44px 热区不动。槽位按真实点位与压缩后的可见点计算，同一槽位不额外滑动。
function syncDragDot(state) {
  if (state.ghost === undefined) {
    if (reducedMotion()) {
      state.ghost = null
      return
    }
    const dot = state.buttons[state.index]
    if (!dot || !state.pagination) {
      state.ghost = null
      return
    }
    const center = (button) => {
      const rect = button.getBoundingClientRect()
      return rect.left + rect.width / 2
    }
    const visible = state.buttons.filter((button) => !button.hidden)
    const pitch = visible.length > 1 ? center(visible[1]) - center(visible[0]) : 0
    const slot = visible.indexOf(dot)
    const shift = (index) => index < 0 || index >= state.slides.length || !pitch ? 0
      : (pageIndexes(state, index).indexOf(index) - slot) * pitch
    const left = center(dot) - state.pagination.getBoundingClientRect().left
    const ghost = document.createElement('span')
    ghost.className = 'moment-gallery-dot-ghost'
    ghost.setAttribute('aria-hidden', 'true')
    ghost.style.left = `${left}px`
    state.pagination.append(ghost)
    state.ghost = ghost
    state.shifts = [shift(state.index - 1), shift(state.index + 1)]
  }
  if (!state.ghost) return
  const shift = state.shifts[state.dragStep > 0 ? 1 : 0]
  const fraction = state.width ? Math.min(1, Math.abs(state.dragOffset) / state.width) : 0
  state.ghost.style.transform = `translate(${shift * fraction}px, -50%)`
}

// 松手后短条接续到回位点或落点，页码仍在动画结束后统一提交。
function settleDragDot(state, target) {
  if (!state.ghost || !state.dragOffset) return
  const shift = target === state.index ? 0 : state.shifts[target > state.index ? 1 : 0]
  state.animations.push(state.ghost.animate(
    [{ transform: state.ghost.style.transform }, { transform: `translate(${shift}px, -50%)` }],
    { duration: SETTLE_MS, easing: SETTLE_EASE, fill: 'forwards' },
  ))
}

function clearDragDot(state) {
  state.ghost?.remove()
  state.ghost = undefined
}

// 每帧只碰当前页与相邻页，不清空、不遍历全部图层；will-change 也只提升这两个图层。
function applyDrag(state, deltaX) {
  const width = state.width || state.gallery.clientWidth
  const direction = deltaX < 0 ? 1 : -1
  const neighborIndex = state.index + direction
  const hasNeighbor = neighborIndex >= 0 && neighborIndex < state.slides.length
  const offset = hasNeighbor ? deltaX : deltaX * RESISTANCE
  const current = state.slides[state.index]

  slideX(current, offset)
  current.style.willChange = 'transform, opacity'

  if (state.dragNeighbor !== null && state.dragNeighbor !== neighborIndex) {
    const previousNeighbor = state.slides[state.dragNeighbor]
    previousNeighbor.style.opacity = ''
    previousNeighbor.style.visibility = ''
    previousNeighbor.style.transform = ''
    previousNeighbor.style.willChange = ''
  }

  if (hasNeighbor) {
    const neighbor = state.slides[neighborIndex]
    neighbor.style.opacity = '1'
    neighbor.style.visibility = 'visible'
    neighbor.style.willChange = 'transform, opacity'
    slideX(neighbor, direction * width + offset)
  }

  state.dragNeighbor = hasNeighbor ? neighborIndex : null
  state.dragStep = direction
  state.dragOffset = offset
  syncDragDot(state)
}

function flickSpeed(samples, event) {
  // pointerup 通常与最后一次 move 同坐标。跳过重复点，但不能跳过停顿。
  for (let i = samples.length - 1; i >= 0; i--) {
    const elapsed = event.timeStamp - samples[i].timestamp
    if (elapsed > SAMPLE_WINDOW) break
    const distance = event.clientX - samples[i].clientX
    if (elapsed > 0 && Math.abs(distance) > 2) return distance / elapsed
  }
  return 0
}

function animateSlide(state, slide, from, to) {
  if (!slide || from === to) return
  const animation = slide.animate(
    [{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${to}px, 0, 0)` }],
    { duration: SETTLE_MS, easing: SETTLE_EASE, fill: 'forwards' },
  )
  state.animations.push(animation)
}

// 旧动画被取消时 finished 会 reject，这里吞掉；只有仍存活的这一段才会提交目标页。
function finishAnimations(state, target) {
  const animations = state.animations
  Promise.all(animations.map((animation) => animation.finished)).then(
    () => { if (!state.disposed && state.animations === animations) commit(state, target) },
    () => {},
  )
}

function settleDrag(state, target) {
  if (reducedMotion() || typeof state.gallery.animate !== 'function') {
    commit(state, target)
    return
  }
  const width = state.width || state.gallery.clientWidth
  const offset = state.dragOffset
  const current = state.slides[state.index]
  state.pendingTarget = target
  syncControls(state, target)

  if (target === state.index) {
    animateSlide(state, current, offset, 0)
    if (state.dragNeighbor !== null) {
      const neighbor = state.slides[state.dragNeighbor]
      animateSlide(state, neighbor, state.dragStep * width + offset, state.dragStep * width)
    }
  } else {
    const direction = target > state.index ? 1 : -1
    const incoming = state.slides[target]
    animateSlide(state, current, offset, -direction * width)
    animateSlide(state, incoming, direction * width + offset, 0)
  }
  settleDragDot(state, target)
  finishAnimations(state, target)
}

// 仅在改向时读正在移动的照片。跳到很远的页点也只带入目标图，避免掠过所有中间页。
function transitionTo(state, requestedIndex) {
  const target = clampIndex(requestedIndex, state.slides.length)
  const base = state.pendingTarget ?? state.index
  if (target === base) return
  syncControls(state, target)
  if (reducedMotion() || typeof state.gallery.animate !== 'function') {
    commit(state, target)
    return
  }

  const { gallery, slides } = state
  const width = gallery.clientWidth
  const offsets = new Map()
  if (state.animations.length || state.dragging) {
    const left = gallery.getBoundingClientRect().left
    for (const slide of slides) {
      if (slide.style.visibility !== 'visible' && !slide.style.transform) continue
      const x = slide.getBoundingClientRect().left - left
      if (Math.abs(x) < width) offsets.set(slide, x)
    }
  }
  if (!offsets.size) offsets.set(slides[state.index], 0)
  const incoming = slides[target]
  if (!offsets.has(incoming)) {
    const edge = target > base ? Math.max(...offsets.values()) + width : Math.min(...offsets.values()) - width
    offsets.set(incoming, edge)
  }
  cancelAnimations(state)
  resetDrag(state)
  const distance = offsets.get(incoming)
  if (Math.abs(distance) < 0.5) return commit(state, target)

  state.pendingTarget = target
  gallery.classList.add('is-dragging')
  warmSlide(state, target)
  if (!offsets.has(slides[state.index])) slides[state.index].style.visibility = 'hidden'
  for (const [slide, x] of offsets) {
    slide.style.opacity = '1'
    slide.style.visibility = 'visible'
    slide.style.willChange = 'transform'
    animateSlide(state, slide, x, x - distance)
  }
  finishAnimations(state, target)
}

function galleriesIn(scope) {
  const selector = '[data-moment-gallery]'
  return [...(scope.matches?.(selector) ? [scope] : []), ...(scope.querySelectorAll?.(selector) || [])]
}

export function initialiseMomentGalleries(scope = document) {
  galleriesIn(scope).forEach((gallery) => {
    if (galleryStates.has(gallery)) return

    const slides = [...gallery.querySelectorAll('[data-moment-gallery-slide]')]
    if (!slides.length) return

    const initialIndex = slides.findIndex((slide) => slide.classList.contains('is-active'))
    const abort = new AbortController()
    const state = {
      abort,
      animations: [],
      axis: null,
      buttons: [...gallery.querySelectorAll('[data-moment-gallery-go]')],
      controls: [...gallery.querySelectorAll('[data-moment-gallery-step]')],
      disposed: false,
      dragNeighbor: null,
      dragOffset: 0,
      dragStep: 0,
      dragging: false,
      gallery,
      index: initialIndex < 0 ? 0 : initialIndex,
      pagination: gallery.querySelector('.moment-gallery-pagination'),
      pointerId: null,
      position: gallery.querySelector('[data-moment-gallery-position]'),
      samples: [],
      slides,
      startX: 0,
      startY: 0,
      status: gallery.querySelector('[data-moment-gallery-status]'),
      suppressClickUntil: 0,
      width: 0,
    }
    const signal = abort.signal

    bindGalleryImages(gallery, signal)
    syncGalleryAspect(state)
    galleryStates.set(gallery, state)
    if (state.pagination) {
      // 混合图集底栏两端各留一个翻页按钮，所有页共用同一组槽位。
      const reserved = gallery.querySelector('video, audio') ? 88 : 0
      const capacity = width => Math.max(3, Math.min(7, Math.floor((width - reserved) / 44)))
      let width = gallery.clientWidth
      state.limit = capacity(width)
      const observer = new ResizeObserver(() => {
        if (width === gallery.clientWidth) return
        width = gallery.clientWidth
        settleNow(state)
        abortDrag(state)
        state.limit = capacity(width)
        syncPagination(state, state.index)
      })
      observer.observe(gallery)
      signal.addEventListener('abort', () => observer.disconnect())
    }
    setActiveSlide(state, state.index)

    gallery.addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) return
      // 只拦拖拽自己产生的那一次 click：500ms 兜底窗内一次性消费，第二次独立点击与键盘触发不受影响。
      if (event.detail && Date.now() < state.suppressClickUntil) {
        state.suppressClickUntil = 0
        event.preventDefault()
        return
      }

      const pageButton = event.target.closest('button[data-moment-gallery-go]')
      if (pageButton && gallery.contains(pageButton)) {
        transitionTo(state, Number(pageButton.dataset.momentGalleryGo))
        return
      }

      const control = event.target.closest('button[data-moment-gallery-step]')
      if (control && gallery.contains(control) && !control.disabled) {
        const base = state.pendingTarget ?? state.index
        transitionTo(state, base + (control.dataset.momentGalleryStep === 'next' ? 1 : -1))
      }
    }, { signal })

    const panel = gallery.closest('.moment-sheet-panel')
    if (slides.length > 1) (panel || gallery).addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229
        || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const { target, key } = event
      if (target === panel) {
        if (document.activeElement !== panel || (key !== 'ArrowLeft' && key !== 'ArrowRight')) return
      } else if (target !== gallery && !state.buttons.includes(target) && !state.controls.includes(target)) return
      const base = state.pendingTarget ?? state.index
      const next = { ArrowLeft: base - 1, ArrowRight: base + 1, Home: 0, End: slides.length - 1 }[key]
      if (typeof next !== 'number') return
      event.preventDefault()
      transitionTo(state, next)
    }, { signal })

    gallery.addEventListener('pointerdown', (event) => {
      state.suppressClickUntil = 0
      if (state.pointerId !== null) {
        abortDrag(state)
        return
      }
      if (event.pointerType === 'mouse' || !event.isPrimary || isInteractiveTarget(event.target) || state.slides.length < 2) return
      state.pointerId = event.pointerId
      state.startX = event.clientX
      state.startY = event.clientY
      state.axis = 'pending'
      state.dragging = false
      state.samples = [{ clientX: event.clientX, timestamp: event.timeStamp }]
      state.width = gallery.clientWidth
      // 不在 pointerdown 捕获：轻点箭头必须照常产生 click 翻页。
    }, { signal })

    gallery.addEventListener('pointermove', (event) => {
      if (state.pointerId !== event.pointerId) return
      const deltaX = event.clientX - state.startX
      const deltaY = event.clientY - state.startY
      if (state.axis === 'pending') {
        state.axis = gestureAxis(deltaX, deltaY)
        if (state.axis === 'pending') return
        if (state.axis === 'y') {
          abortDrag(state, event)
          return
        }
        // 轻点箭头可以中途反向。只有真的开始横拖才提交上一段。
        settleNow(state)
        state.dragging = true
        gallery.classList.add('is-dragging')
        // 量一次页点槽位（在写位移之前），之后每帧只写短条 transform。
        syncDragDot(state)
        // 只有确认水平拖拽后才捕获，避免影响原生媒体与按钮点按。
        try { gallery.setPointerCapture?.(event.pointerId) } catch { /* 指针可能已释放 */ }
      }
      if (state.axis !== 'x') return
      state.samples.push({ clientX: event.clientX, timestamp: event.timeStamp })
      if (state.samples.length > 6) state.samples.shift()
      applyDrag(state, deltaX)
    }, { signal })

    gallery.addEventListener('pointerup', (event) => {
      if (state.pointerId !== event.pointerId) return
      const pointerId = state.pointerId
      state.pointerId = null
      try { gallery.releasePointerCapture?.(pointerId) } catch { /* 已释放 */ }

      if (!state.dragging) return

      const deltaX = event.clientX - state.startX
      applyDrag(state, deltaX)
      const width = state.width
      const speed = flickSpeed(state.samples, event)
      const deltaSign = Math.abs(deltaX) > 4 ? Math.sign(deltaX) : 0
      const speedSign = Math.abs(speed) > 0.01 ? Math.sign(speed) : 0
      const flick = Math.abs(speed) > FLICK_SPEED && Math.abs(deltaX) > 12
      // 快速拖回：速度与位移方向相反时优先取消，绝不误翻。
      const conflicting = Math.abs(speed) > 0.22 && deltaSign !== 0 && deltaSign !== speedSign

      let direction = 0
      if (!conflicting) {
        const chosen = deltaSign || speedSign
        direction = chosen < 0 ? 1 : -1
      }

      const neighborIndex = state.index + direction
      const hasNeighbor = direction !== 0 && neighborIndex >= 0 && neighborIndex < state.slides.length
      const distancePassed = Math.abs(deltaX) > width * DISTANCE_RATIO
      const shouldAdvance = hasNeighbor && (distancePassed || flick) && !conflicting

      state.suppressClickUntil = Date.now() + 500
      state.dragging = false
      state.axis = null
      state.samples = []

      settleDrag(state, shouldAdvance ? neighborIndex : state.index)
    }, { signal })

    gallery.addEventListener('pointercancel', (event) => abortDrag(state, event), { signal })
    gallery.addEventListener('lostpointercapture', (event) => {
      // 手指先由子图或按钮隐式捕获。转交给图库时，子节点也会冒泡一次 lost。
      if (event.target === gallery) abortDrag(state, event)
    }, { signal })
  })
}

export function disposeMomentGalleries(scope = document, freeze = false) {
  galleriesIn(scope).forEach((gallery) => {
    const state = galleryStates.get(gallery)
    if (state) {
      state.disposed = true
      state.abort.abort()
      pauseMedia(gallery)
      // 弹层正在淡出时保留此刻的画面，随面板一起移除，避免突然闪回首图。
      if (freeze) {
        state.animations.forEach(animation => animation.pause())
      } else {
        cancelAnimations(state)
        clearSlideStyles(state)
        clearDragDot(state)
        gallery.classList.remove('is-dragging')
      }
      galleryStates.delete(gallery)
    }
  })
}
