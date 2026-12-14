import { photoFrame, photoLayer } from './photo-motion.js'

const easing = 'cubic-bezier(0.22, 1, 0.36, 1)'
let active

export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function visible(rect) {
  return rect.width >= 44 && rect.height >= 44 && rect.bottom > 0 && rect.right > 0
    && rect.top < window.innerHeight && rect.left < window.innerWidth
}

// 只连接已解码的封面。不把作者头像、其它卡片或视频当成照片。
export function captureSource(trigger) {
  if (!trigger?.querySelector || reducedMotion() || navigator.connection?.saveData) return null
  const image = trigger.querySelector('img')
  const frame = image?.closest('.moment-cover, .profile-tile, .profile-post-cover, .cover')
  if (!frame || !image.complete || !image.naturalWidth || !visible(frame.getBoundingClientRect())) return null
  return { frame, image, src: image.currentSrc || image.src }
}

export function cancelMotion() {
  active?.cancel()
}

// 同一次展开沿用已解码的临时图。收回走的是已经展开的那段距离。
function resumeState() {
  if (!active) return null
  const { layer, panel, backdrop, hero } = active
  const style = getComputedStyle(layer)
  return {
    layer,
    frame: { transform: style.transform, clipPath: style.clipPath },
    panel: getComputedStyle(panel).opacity,
    backdrop: getComputedStyle(backdrop).opacity,
    progress: hero.effect?.getComputedTiming().progress ?? 1,
  }
}

function run({ panel, backdrop, source, target }, closing) {
  const resume = closing ? resumeState() : null
  cancelMotion()
  if (!source?.frame.isConnected || !target || !panel?.animate || !backdrop?.animate || reducedMotion()) return null
  const photo = target.matches('.moment-gallery')
    ? target.querySelector('.moment-gallery-slide.is-active [data-moment-gallery-image]')
    : target.querySelector('img')
  if (!photo || (photo.src !== source.image.src && photo.currentSrc !== source.src)) return null
  const thumb = source.frame.getBoundingClientRect()
  if (!visible(thumb)) return null

  const animations = []
  const listeners = new AbortController()
  const { signal } = listeners
  let layer, timer
  const cleanup = () => {
    if (signal.aborted) return
    listeners.abort()
    clearTimeout(timer)
    if (active?.cancel === cleanup) active = null
    for (const animation of animations) animation.cancel()
    layer?.remove()
    panel.classList.remove('sheet-motion')
  }

  try {
    // 先去掉默认上移动画，再量媒体框，避免算进祖先的位移。
    panel.classList.add('sheet-motion')
    panel.classList.remove('animate-sheet-up')
    const box = target.getBoundingClientRect()
    if (!visible(box) || (closing && box.top < panel.getBoundingClientRect().top - 1)) {
      cleanup()
      return null
    }

    const radius = parseFloat(getComputedStyle(source.frame).borderRadius) || 0
    const cover = photoFrame({ ...thumb.toJSON(), radius }, source.image)
    const full = photoFrame(box, source.image, 'contain')
    const enter = window.matchMedia('(min-width: 768px)').matches ? 300 : 360
    const duration = closing ? Math.max(140, Math.round(enter * 0.7 * (resume?.progress ?? 1))) : enter
    layer = resume?.layer || photoLayer('sheet-hero', source.src, source.image)
    document.body.appendChild(layer)
    const animate = (node, frames, options) => {
      animations.push(node.animate(frames, { duration, easing, fill: 'both', ...options }))
    }
    animate(layer, closing ? [resume?.frame || full, cover] : [cover, full])
    // 真实照片在交接时才显示，否则运动中能看到两份画面。
    animate(photo, [{ opacity: 0 }, { opacity: 0 }])
    animate(panel, closing ? [{ opacity: resume?.panel || 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], {
      duration: duration * 0.74, delay: closing ? 0 : duration * 0.2,
    })
    if (closing) animate(backdrop, [{ opacity: resume?.backdrop || 1 }, { opacity: 0 }])
    else {
      // Esc 和关闭控件交给 playClose 续接，其它操作仍然直接取消交接。
      const skip = (event) => {
        if (event.key === 'Escape' || event.target.closest?.('[data-close-sheet]')) return
        cleanup()
      }
      for (const type of ['pointerdown', 'keydown', 'scroll']) {
        panel.addEventListener(type, skip, { capture: true, passive: true, signal })
      }
    }
    window.addEventListener('resize', cleanup, { signal })
    timer = setTimeout(cleanup, duration + 180)
    const finished = Promise.allSettled(animations.map((animation) => animation.finished)).then(cleanup)
    active = { cancel: cleanup, duration, finished, layer, panel, backdrop, hero: animations[0] }
    return active
  } catch {
    cleanup()
    return null
  }
}

export const playOpen = (options) => run(options, false)
export const playClose = (options) => run(options, true)
