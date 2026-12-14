let runtime
let historyBridge
let pending

export function setSheetHistoryBridge(bridge) {
  historyBridge = bridge
}

async function loadDetail() {
  const module = await import('./detail.js')
  if (!runtime) {
    module.setSheetHistoryBridge(historyBridge)
    module.initSheetGlobal()
    runtime = module
  }
  return runtime
}

export async function initialiseMomentGalleries(scope = document) {
  const gallery = scope.querySelector('[data-moment-gallery]')
  if (!gallery) return
  let module
  try {
    module = await loadDetail()
  } catch {
    // 直达页仍可读服务端渲染的正文和封面。
    return
  }
  if (gallery.isConnected) module.initialiseMomentGalleries(scope)
}

export function disposeMomentGalleries(scope) {
  runtime?.disposeMomentGalleries(scope)
}

export const sheetIsOpen = () => Boolean(pending || runtime?.sheetIsOpen())
export const currentSheetUrl = () => pending?.url ?? runtime?.currentSheetUrl()
export const currentSheetKind = () => pending?.kind ?? runtime?.currentSheetKind()

function onEscape(event) {
  if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented && event.keyCode !== 229) cancelPendingDetail()
}

export function cancelPendingDetail() {
  if (!pending) return
  pending.trigger?.removeAttribute('aria-busy')
  document.documentElement.classList.remove('is-detail-loading')
  document.removeEventListener('keydown', onEscape)
  pending = null
}

export function closeSheet(options) {
  cancelPendingDetail()
  runtime?.closeSheet(options)
}

async function open(kind, url, options) {
  if (!runtime) {
    // 先下载再写历史。后续点击、返回或切页可撤销本次意图。
    cancelPendingDetail()
    const intent = { kind, url, trigger: options.trigger }
    pending = intent
    intent.trigger?.setAttribute('aria-busy', 'true')
    document.documentElement.classList.add('is-detail-loading')
    document.addEventListener('keydown', onEscape)
    try {
      await loadDetail()
    } catch {
      if (pending === intent) {
        cancelPendingDetail()
        if (options.pushHistory === false) location.replace(url)
        else location.assign(url)
      }
      return
    }
    if (pending !== intent) return
    cancelPendingDetail()
    if (intent.trigger && !intent.trigger.isConnected) return
  }
  return kind === 'moment' ? runtime.openMomentSheet(url, options) : runtime.openSheet(url, options)
}

export const openMomentSheet = (url, options = {}) => open('moment', url, options)
export const openSheet = (url, options = {}) => open('post', url, options)
