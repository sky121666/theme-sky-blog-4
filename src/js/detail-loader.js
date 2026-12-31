/**
 * 详情弹层与主文档历史/SEO 头部同步之间的桥接契约。
 * @typedef {object} SheetHistoryBridge
 * @property {(documentFragment: Document) => void} applyHead 打开弹层时同步详情页 SEO 头部
 * @property {() => void} restoreHead 关闭弹层时恢复底层列表页 SEO 头部
 * @property {(url: string, sheetType: 'post' | 'moment') => void} push 写入弹层历史记录
 * @property {() => void} back 通过浏览器后退关闭弹层
 * @property {() => boolean} canGoBack 当前历史条目是否对应弹层态
 */

/**
 * 打开文章或瞬间详情弹层的选项。
 * @typedef {object} OpenSheetOptions
 * @property {'keyboard' | 'pointer' | 'programmatic'} [focusOrigin] 触发焦点来源
 * @property {Element | null} [trigger] 触发弹层的源元素（用于封面连续动效与关闭后焦点回归）
 * @property {boolean} [pushHistory] 是否压入新的历史条目（默认 true）
 */

let runtime
/** @type {SheetHistoryBridge | undefined} */
let historyBridge
let pending

/**
 * @param {SheetHistoryBridge} bridge
 */
export function setSheetHistoryBridge(bridge) {
  historyBridge = bridge
  if (runtime && bridge) runtime.setSheetHistoryBridge(bridge)
}

async function loadDetail() {
  const module = await import('./detail.js')
  if (!runtime) {
    if (historyBridge) module.setSheetHistoryBridge(historyBridge)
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
