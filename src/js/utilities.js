const copyTimers = new WeakMap()
let searchTriggerElement = null
let searchLifecycleObserver = null
let searchShadowObserver = null
let searchModalElement = null
let searchLifecycleTimer = null

function clearSearchLifecycle({ restoreFocus = false } = {}) {
  const trigger = searchTriggerElement
  searchTriggerElement = null
  searchLifecycleObserver?.disconnect()
  searchLifecycleObserver = null
  searchShadowObserver?.disconnect()
  searchShadowObserver = null
  clearTimeout(searchLifecycleTimer)
  searchLifecycleTimer = null
  if (searchModalElement && !searchModalIsVisible(searchModalElement)) {
    searchModalElement.removeAttribute('role')
    searchModalElement.removeAttribute('aria-modal')
    searchModalElement.removeAttribute('aria-label')
  }
  searchModalElement = null
  if (restoreFocus && trigger?.isConnected) {
    requestAnimationFrame(() => trigger.focus())
  }
}

function searchModalIsVisible(modal) {
  const wrapper = modal?.shadowRoot?.querySelector('.modal__wrapper')
  return Boolean(wrapper && getComputedStyle(wrapper).display !== 'none' && wrapper.getClientRects().length)
}

function installShadowStyle(root, marker, css) {
  if (!root || root.querySelector(`style[${marker}]`)) return
  const style = document.createElement('style')
  style.setAttribute(marker, '')
  style.textContent = css
  root.append(style)
}

/* @halo-contract plugin=PluginSearchWidget surface=js-api,custom:shadow-dom contract=1.8.0 */
function adaptSearchWidget(modal) {
  const modalRoot = modal?.shadowRoot
  if (!modalRoot) return

  installShadowStyle(modalRoot, 'data-skyblog4-search-modal', `
    .modal__content {
      overflow: hidden;
      border: 1px solid var(--halo-search-widget-divider-color);
      border-radius: 16px !important;
      box-shadow: 0 24px 80px rgb(0 0 0 / 0.28) !important;
    }
    @media (max-width: 639px) {
      .modal__wrapper {
        align-items: flex-start !important;
        padding: calc(8px + var(--app-safe-top)) 8px calc(8px + env(safe-area-inset-bottom)) !important;
      }
      .modal__content {
        width: 100% !important;
        max-width: none !important;
        max-height: calc(100dvh - 16px - var(--app-safe-top) - env(safe-area-inset-bottom)) !important;
      }
    }
  `)

  const formRoot = modalRoot.querySelector('search-form')?.shadowRoot
  installShadowStyle(formRoot, 'data-skyblog4-search-form', `
    form {
      box-shadow: 0 0 0 1px var(--halo-search-widget-divider-color) !important;
      transition: box-shadow 180ms ease, background-color 180ms ease;
    }
    form:focus-within {
      box-shadow: 0 0 0 2px var(--halo-search-widget-primary-color) !important;
    }
    @media (max-width: 639px) {
      :host > div:first-of-type {
        padding: 10px !important;
        border-bottom: 0 !important;
      }
      :host > div:nth-of-type(2) { padding: 0 10px 10px !important; }
      :host > div:last-of-type { display: none !important; }
      form { height: 46px !important; }
    }
  `)
}

function watchSearchLifecycle(trigger, translate) {
  clearSearchLifecycle()
  searchTriggerElement = trigger instanceof HTMLElement ? trigger : null
  let modalWasPresent = false

  const inspect = () => {
    const modal = document.querySelector('search-modal')
    if (modal) {
      searchModalElement = modal
      adaptSearchWidget(modal)
      if (!searchShadowObserver && modal.shadowRoot) {
        searchShadowObserver = new MutationObserver(inspect)
        searchShadowObserver.observe(modal.shadowRoot, {
          attributes: true,
          attributeFilter: ['class', 'hidden', 'style'],
          childList: true,
          subtree: true,
        })
      }
      if (!searchModalIsVisible(modal)) {
        if (modalWasPresent) clearSearchLifecycle({ restoreFocus: true })
        return
      }
      modalWasPresent = true
      modal.setAttribute('role', 'dialog')
      modal.setAttribute('aria-modal', 'true')
      modal.setAttribute('aria-label', translate('searchDialog', '站内搜索'))
      return
    }
    if (modalWasPresent) clearSearchLifecycle({ restoreFocus: true })
  }

  searchLifecycleObserver = new MutationObserver(inspect)
  searchLifecycleObserver.observe(document.body, { childList: true, subtree: true })
  inspect()
  searchLifecycleTimer = window.setTimeout(() => {
    searchLifecycleTimer = null
    const modal = document.querySelector('search-modal')
    if (!modalWasPresent) clearSearchLifecycle()
    else if (!searchModalIsVisible(modal)) clearSearchLifecycle({ restoreFocus: true })
  }, 30000)
}

export function openSearchWidget(trigger, { announce, translate }) {
  if (typeof window.SearchWidget?.open === 'function') {
    window.SearchWidget.open()
    watchSearchLifecycle(trigger, translate)
    return true
  }
  announce(translate('searchError', '搜索组件暂时不可用，请稍后重试'), { visible: true })
  return false
}

async function copyText(value) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(value)
    return
  }

  const field = document.createElement('textarea')
  field.value = value
  field.setAttribute('readonly', '')
  field.style.cssText = 'position:fixed;inset:auto auto 0 -9999px;opacity:0'
  document.body.append(field)
  field.select()
  field.setSelectionRange(0, field.value.length)
  const copied = document.execCommand('copy')
  field.remove()
  if (!copied) throw new Error('Clipboard copy was rejected')
}

export async function shareContent(trigger, { announce, translate }) {
  if (trigger.hasAttribute('aria-busy')) return
  const url = new URL(trigger.dataset.shareUrl || window.location.href, window.location.href).href
  const title = trigger.dataset.shareTitle || document.title
  trigger.setAttribute('aria-busy', 'true')
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, url })
      announce(translate('shareOpened', '已打开系统分享'))
      return
    }
    await copyText(url)
    if (!trigger.isConnected) return
    // 确认使用原按钮的图标位，避免更换文字时把内容推开。
    clearTimeout(copyTimers.get(trigger))
    trigger.classList.add('is-copied')
    copyTimers.set(trigger, setTimeout(() => {
      trigger.classList.remove('is-copied')
      copyTimers.delete(trigger)
    }, 1800))
    announce(translate('shareCopied', '链接已复制'), { visible: !trigger.querySelector('.share-done'), clearAfter: 2200 })
  } catch (error) {
    if (error.name === 'AbortError') return
    console.error(error)
    announce(translate('shareError', '暂时无法分享，请复制浏览器地址'), { visible: true })
  } finally {
    trigger.removeAttribute('aria-busy')
  }
}
