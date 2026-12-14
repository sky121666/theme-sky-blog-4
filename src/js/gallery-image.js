import { translate } from './messages.js'

// 慢载图：只有当前活动图位等待超过约 300ms 才给一处安静提示；
// 失败留在原位重试，不重开弹层、不改请求参数、不阻塞翻页与键盘。
const LOAD_DELAY = 300

/**
 * 给图库里的图片绑定慢载与失败反馈。
 * 每个图位的状态、定时器和提示层都收在同一个 entry 里；signal 由调用方（图库生命周期）持有，
 * abort 时一次性清掉全部定时器、提示层与焦点残留。
 */
export function bindGalleryImages(gallery, signal) {
  if (!gallery || !signal || signal.aborted) return

  const entries = [...gallery.querySelectorAll('.moment-gallery-slide > img[data-moment-gallery-image]')]
    .map(createEntry)
    .filter(Boolean)

  // 当前活动图位：切换时以它为边界，先把旧的彻底收起，再布置新的。
  let active = null

  function createEntry(image) {
    const slide = image.closest('.moment-gallery-slide')
    if (!slide) return null

    // 初值从 DOM 现状推断：同时覆盖缓存命中，以及监听挂上之前就完成的 load/error。
    const status = image.complete ? (image.naturalWidth > 0 ? 'loaded' : 'failed') : 'loading'
    const entry = {
      image,
      slide,
      status,
      timer: 0,
      overlay: null,
    }

    image.addEventListener('load', () => onLoaded(entry), { signal })
    image.addEventListener('error', () => onFailed(entry), { signal })
    return entry
  }

  const isActive = (entry) => entry.slide.classList.contains('is-active')

  function clearTimer(entry) {
    if (!entry.timer) return
    clearTimeout(entry.timer)
    entry.timer = 0
  }

  // 移除提示层；若焦点在层内（例如正要点重试），先交还图库。
  function removeOverlay(entry) {
    const overlay = entry.overlay
    if (!overlay) return
    if (overlay.contains(document.activeElement)) gallery.focus({ preventScroll: true })
    overlay.remove()
    entry.overlay = null
  }

  // 完全收起一个图位，回到未提示的初始态。
  function reset(entry) {
    clearTimer(entry)
    removeOverlay(entry)
    entry.image.style.visibility = ''
    entry.slide.removeAttribute('aria-busy')
  }

  // 先建空 live region 再填文字，读屏更容易播报状态变化。
  function ensureOverlay(entry) {
    if (entry.overlay) return entry.overlay
    const overlay = document.createElement('div')
    overlay.className = 'gi-state'
    overlay.setAttribute('role', 'status')
    overlay.setAttribute('aria-live', 'polite')
    entry.slide.append(overlay)
    entry.overlay = overlay
    return overlay
  }

  function showLoading(entry) {
    const overlay = ensureOverlay(entry)
    overlay.classList.remove('is-failed')
    overlay.innerHTML = '<span class="gi-hint"></span>'
    overlay.firstElementChild.textContent = translate('imageLoading', '图片加载中…')
    entry.slide.setAttribute('aria-busy', 'true')
  }

  function showFailed(entry) {
    clearTimer(entry)
    const overlay = ensureOverlay(entry)
    overlay.classList.add('is-failed')
    overlay.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<rect x="3" y="4" width="18" height="16"></rect>' +
      '<path d="m4 17 5-5 4 4"></path>' +
      '</svg><span></span><button type="button" class="gi-retry"></button>'
    overlay.querySelector('span').textContent = translate('imageFailed', '图片加载失败')
    const button = overlay.querySelector('button')
    button.textContent = translate('imageRetry', '重试')
    button.addEventListener('click', () => retry(entry), { signal })
    entry.slide.removeAttribute('aria-busy')
    entry.image.style.visibility = 'hidden'
  }

  // 300ms 后才提示；每次布置都重新计时，离开图位时由 reset 清掉。
  function arm(entry) {
    if (signal.aborted || !isActive(entry) || entry.status !== 'loading') return
    clearTimer(entry)
    entry.timer = setTimeout(() => {
      entry.timer = 0
      if (signal.aborted || !isActive(entry) || entry.status !== 'loading') return
      showLoading(entry)
    }, LOAD_DELAY)
  }

  function activate(entry) {
    if (!entry) return
    if (entry.status === 'loaded') {
      // 缓存命中：不显示任何提示，避免闪烁。
      reset(entry)
    } else if (entry.status === 'failed') {
      showFailed(entry)
    } else {
      arm(entry)
    }
  }

  function onLoaded(entry) {
    if (signal.aborted || entry.status === 'loaded') return
    entry.status = 'loaded'
    reset(entry)
  }

  function onFailed(entry) {
    if (signal.aborted || entry.status === 'loaded') return
    entry.status = 'failed'
    // 只在活动图位插提示；离开该图后的 error 不再改动界面。
    if (isActive(entry)) showFailed(entry)
    else reset(entry)
  }

  // 原位重试同一 URL：不重开弹层、不改参数、不预取邻图。
  function retry(entry) {
    if (signal.aborted) return
    reset(entry)
    entry.status = 'loading'
    const url = entry.image.src
    entry.image.src = url
    arm(entry)
  }

  function onGalleryChange() {
    const next = entries.find(isActive) || null
    if (next === active) return
    if (active) reset(active)
    active = next
    activate(active)
  }

  gallery.addEventListener('skyblog4:gallery-change', onGalleryChange, { signal })
  signal.addEventListener('abort', () => {
    entries.forEach(reset)
    active = null
  }, { once: true })

  onGalleryChange()
}
