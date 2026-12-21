/* @halo-contract plugin=PluginCommentWidget surface=template-tag contract=3.6.0 */
const commentWidgetRuntime = '/plugins/PluginCommentWidget/assets/static/comment-widget.js'

function commentTarget(script) {
  const selector = script.textContent.match(/\binit\(\s*(['"`])([^'"`]+)\1/)?.[2]
  if (!selector) return null

  try {
    return document.querySelector(selector)
  }
  catch {
    return null
  }
}

// PJAX 通过 innerHTML 注入的 module script 不会由浏览器自动执行。
// 3.6.0 直达页由原生模块注册 IntersectionObserver，容器为空也可能已经初始化。
// 仅重新执行 Halo 评论插件自身标记为 data-pjax 的初始化脚本，避免运行正文中的任意脚本。
export function initialiseCommentWidgets(scope = document, source = document) {
  scope.querySelectorAll?.('script[type="module"][data-pjax]').forEach((script) => {
    if (!script.textContent.includes(commentWidgetRuntime)) return

    const target = commentTarget(script)
    // 只有真实的插件挂载点可用时，才把静态计数变为入口。避免写入 hash 破坏弹层后退。
    const body = target?.closest('.moment-comments-body')
    const jump = body?.closest('.moment-detail-side')?.querySelector('.moment-comment-count')
    if (jump?.disabled) {
      jump.disabled = false
      jump.addEventListener('click', () => {
        body.focus({ preventScroll: true })
        body.scrollIntoView({ block: 'start', behavior: 'instant' })
      })
    }
    if (!target || source === document) return
    if (target.childElementCount > 0 || target?.dataset.skyblog4CommentBootstrap === 'pending') {
      script.remove()
      return
    }

    target.dataset.skyblog4CommentBootstrap = 'pending'

    const runtimeScript = document.createElement('script')
    runtimeScript.type = 'module'
    runtimeScript.textContent = script.textContent
    runtimeScript.dataset.skyblog4CommentBootstrap = 'true'
    const cleanup = () => runtimeScript.remove()
    const resetPending = () => {
      if (target?.dataset.skyblog4CommentBootstrap === 'pending') {
        delete target.dataset.skyblog4CommentBootstrap
      }
    }
    runtimeScript.addEventListener('load', cleanup, { once: true })
    runtimeScript.addEventListener('error', () => {
      if (jump) jump.disabled = true
      resetPending()
      cleanup()
    }, { once: true })
    document.head.append(runtimeScript)
    window.setTimeout(() => {
      resetPending()
      cleanup()
    }, 10000)
    script.remove()
  })
}
