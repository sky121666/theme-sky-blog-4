/* @halo-contract plugin=PluginCommentWidget surface=permalink,custom:shadow-dom contract=3.6.0 */
// 插件在进入视口时才挂载。只控制外层，展开后始终保留原表单。
const storageKey = 'sky4-comment-invite'
const opened = new Set()
let nextId = 0

function wasOpened(path) {
  if (opened.has(path)) return true
  try {
    return JSON.parse(sessionStorage.getItem(storageKey) || '[]').includes(path)
  } catch {
    return false
  }
}

function remember(path) {
  opened.add(path)
  try {
    const previous = JSON.parse(sessionStorage.getItem(storageKey) || '[]')
    sessionStorage.setItem(storageKey, JSON.stringify([...previous.slice(-49), path]))
  } catch {
    // 存储不可用时，本页中的再次打开依旧保留展开状态。
  }
}

// Tab 交给 sheet.js。只在这次点击仍持有焦点时，短暂等候可写的正文框。
function focusEditor(section, mount) {
  const controller = new AbortController()
  const { signal } = controller
  const seen = new Set()
  const obs = window.MutationObserver && new MutationObserver(attempt)
  const watch = n => obs && n && !seen.has(n) && (seen.add(n), obs.observe(n, { childList: true, subtree: true, attributes: true }))
  const cancel = () => { clearTimeout(timer); obs?.disconnect(); controller.abort() }
  section.addEventListener('blur', cancel, { signal })
  section.addEventListener('keydown', cancel, { signal })
  document.addEventListener('pointerdown', cancel, { signal, capture: true })
  const timer = setTimeout(cancel, 600)
  function attempt() {
    if (signal.aborted || document.activeElement !== section || !document.hasFocus()
      || !document.body.classList.contains('no-scroll')) return cancel()
    watch(mount)
    let root = mount.querySelector('comment-widget')?.shadowRoot
    watch(root)
    for (const name of ['comment-form', 'base-form', 'comment-editor']) {
      root = root?.querySelector(name)?.shadowRoot || root
      watch(root)
    }
    const editor = root?.querySelector('textarea:read-write, [contenteditable="true"], [contenteditable="plaintext-only"]')
    if (editor?.getClientRects().length && !editor.closest('[inert], [aria-disabled="true"], [aria-readonly="true"], [aria-hidden="true"]')
      && getComputedStyle(editor).visibility === 'visible') {
      cancel()
      mount.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      editor.focus()
    }
  }
  attempt()
}

// 即使宿主已定义，断网也可能令其高度为零。迟到的组件渲染后撤下原文入口。
function offerOriginal(panel, mount) {
  const original = panel.querySelector('.sheet-toolbar a')
  if (!original || !window.ResizeObserver) return
  const link = document.createElement('a')
  link.href = original.href
  link.textContent = original.getAttribute('aria-label')
  link.className = 'moment-comment-invite'
  let timer
  const observer = new ResizeObserver(() => {
    clearTimeout(timer)
    if (!mount.isConnected) observer.disconnect()
    else if (mount.offsetHeight > 1) {
      observer.disconnect()
      if (document.activeElement === link) link.addEventListener('blur', () => link.remove(), { once: true })
      else link.remove()
    } else if (mount.getClientRects().length && !link.isConnected) {
      timer = setTimeout(() => {
        if (mount.isConnected && mount.offsetHeight === 1) mount.after(link)
      }, 2500)
    }
  })
  observer.observe(mount)
}

export function prepareCommentInvite(panel, url) {
  if (!window.matchMedia?.('(max-width: 639px)').matches || !panel?.querySelector('[data-moment-gallery]')) return
  const section = panel.querySelector('.moment-comments[data-comment-invite-eligible="true"]')
  const button = section?.querySelector('[data-comment-invite]')
  const body = section?.querySelector('[data-comment-invite-body]')
  const actions = panel.querySelector('.moment-detail-actions')
  const layout = panel.querySelector('.moment-detail-layout')
  const mount = body?.querySelector('div[id]')
  if (!button || !mount || !actions || !layout) return
  const script = body.querySelector('script[type="module"][data-pjax]')
  if (!script?.textContent.includes('/plugins/PluginCommentWidget/assets/static/comment-widget.js')) return
  const address = new URL(url, location.href)
  address.searchParams.delete('preview-theme')
  offerOriginal(panel, mount)
  if (address.hash || address.search) return
  if (wasOpened(address.pathname)) return

  section.id = `comment-invite-${++nextId}`
  section.tabIndex = -1
  section.hidden = true
  layout.classList.add('moment-detail-layout--invite')
  actions.prepend(button)
  button.hidden = false
  button.setAttribute('aria-expanded', 'false')
  button.setAttribute('aria-controls', section.id)
  button.addEventListener('click', (event) => {
    button.hidden = true
    button.setAttribute('aria-expanded', 'true')
    section.hidden = false
    layout.classList.remove('moment-detail-layout--invite')
    mount.scrollIntoView({ block: 'center', behavior: 'instant' })
    section.focus({ preventScroll: true })
    if (event.isTrusted) focusEditor(section, mount)
    remember(address.pathname)
  }, { once: true })
}
