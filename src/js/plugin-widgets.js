/* @halo-contract plugin=PluginCommentWidget surface=template-tag contract=3.6.0 */
// PJAX 通过 innerHTML 注入的 module script 不会由浏览器自动执行。
// 3.6.0 直达页由原生模块注册 IntersectionObserver，容器为空也可能已经初始化。
// 仅重新执行 Halo 评论插件自身标记为 data-pjax 的初始化脚本，避免运行正文中的任意脚本。
let commentBootSequence = 0

export function initialiseCommentWidgets(scope = document, source = document) {
  scope.querySelectorAll?.('script[type="module"][data-pjax]').forEach((script) => {
    const call = script.textContent.trim().match(/^import\s*\{\s*init\s*\}\s*from\s*(['"])(\/plugins\/PluginCommentWidget\/assets\/static\/comment-widget\.js(?:\?version=[\w.-]+)?)\1\s*;\s*init\s*\(\s*(['"])(#[\w.:-]+)\3\s*,\s*\{([^{}]+)\}\s*\)\s*;?$/)
    if (!call) return
    const [, , runtimeUrl, , selector, fields] = call
    const attrs = Object.create(null)
    for (const field of fields.replace(/,\s*$/, '').split(',')) {
      const match = field.match(/^\s*(['"]?)(group|kind|name)\1\s*:\s*(['"])([\w.:/-]*)\3\s*$/)
      if (!match || match[2] in attrs) return
      attrs[match[2]] = match[4]
    }
    if (attrs.group == null || !attrs.kind || !attrs.name) return
    let target
    try {
      target = scope.querySelector?.(selector)
    }
    catch {
      return
    }
    if (!target || '#' + target.id !== selector) return
    // 只有真实的插件挂载点可用时，才把静态计数变为入口。避免写入 hash 破坏弹层后退。
    const body = target.closest('.moment-comments-body')
    const jump = body?.closest('.moment-detail-side')?.querySelector('.moment-comment-count')
    if (jump?.disabled) {
      jump.disabled = false
      jump.addEventListener('click', () => {
        body.focus({ preventScroll: true })
        body.scrollIntoView({ block: 'start', behavior: 'instant' })
      })
    }
    if (source === document) {
      // 保留原模块升级元素，插件滚动回调会跳过非空容器。
      if (!target.childElementCount && /^[1-9]\d*$/.test(new URLSearchParams(location.search).get('comment-page') || '')) {
        const widget = document.createElement('comment-widget')
        for (const key in attrs) widget.setAttribute(key, attrs[key])
        widget.setAttribute('version', 'v1alpha1')
        target.append(widget)
      }
      return
    }
    if (target.childElementCount > 0 || target.dataset.cwBoot === 'pending') {
      script.remove()
      return
    }

    target.dataset.cwBoot = 'pending'

    const bootId = `cw-${Date.now()}-${++commentBootSequence}`
    const runtimeScript = document.createElement('script')
    runtimeScript.type = 'module'
    runtimeScript.dataset.skyblog4CwRuntime = bootId
    const json = JSON.stringify
    const runtimeSelector = `script[data-skyblog4-cw-runtime="${bootId}"]`
    runtimeScript.textContent = `import{init}from${json(runtimeUrl)};try{init(${json(selector)},${json(attrs)});}catch{const t=document.querySelector(${json(selector)});if(t)delete t.dataset.cwBoot;}finally{document.querySelector(${json(runtimeSelector)})?.remove();}`
    let timer = 0
    const cleanup = () => {
      window.clearTimeout(timer)
      runtimeScript.remove()
    }
    const reset = () => {
      delete target.dataset.cwBoot
      cleanup()
    }
    timer = window.setTimeout(reset, 10000)
    runtimeScript.onload = cleanup
    runtimeScript.onerror = () => {
      if (jump) jump.disabled = true
      reset()
    }
    document.head.append(runtimeScript)
    script.remove()
  })
}
