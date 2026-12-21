/* @halo-contract plugin=shiki surface=code-dom,script-injection contract=1.5.2 */
const shikiRuntime = '/plugins/shiki/assets/static/shiki-code.js'
const pendingAttribute = 'data-skyblog4-shiki-pending'
const scopeAttribute = 'data-skyblog4-shiki-scope'

let replaySequence = 0

function readDescriptor(source = document) {
  const script = [...(source.querySelectorAll?.('script[type="module"][data-pjax]') || [])]
    .find((candidate) => candidate.textContent.includes(shikiRuntime)
      && candidate.textContent.includes('renderCodeBlock'))
  if (!script) return null

  const importPath = script.textContent
    .match(/import\s*\{\s*renderCodeBlock\s*\}\s*from\s*(['"])([^'"]+)\1/)?.[2]
  const configSource = script.textContent
    .match(/renderCodeBlock\s*\(\s*(\{[\s\S]*?\})\s*\)/)?.[1]
  if (!importPath || !configSource) return null

  try {
    const runtimeUrl = new URL(importPath, window.location.href)
    if (runtimeUrl.origin !== window.location.origin || runtimeUrl.pathname !== shikiRuntime || !['http:', 'https:'].includes(runtimeUrl.protocol)) {
      return null
    }
    return { importPath: runtimeUrl.href, configSource }
  }
  catch {
    return null
  }
}

function rawCodeBlocks(scope) {
  return [...(scope.querySelectorAll?.('pre > code') || [])]
    .filter((code) => !code.closest('shiki-code')
      && !code.closest('.moment-card-copy')
      && !code.hasAttribute(pendingAttribute))
}

// 1.5.2 在文章中直接输出组件，瞬间脚本监听 DOMContentLoaded 和 pjax:complete。
// Swup 不派发全局重扫事件，否则插件会再次包装已有组件。
// 这里复用插件自身注册的 Web Component 和配置，只包装本次新增的代码块，避免全页重复包装。
export function initialiseShikiCode(scope = document, source = document) {
  if (source === document) return
  const activeDescriptor = readDescriptor(source)
  if (!activeDescriptor) return

  const codeBlocks = rawCodeBlocks(scope)
  if (!codeBlocks.length) return

  const scopeElement = scope === document ? document.documentElement : scope
  if (!(scopeElement instanceof Element)) return

  const replayId = `shiki-${Date.now()}-${++replaySequence}`
  scopeElement.setAttribute(scopeAttribute, replayId)
  codeBlocks.forEach((code) => code.setAttribute(pendingAttribute, 'true'))

  const runtimeScript = document.createElement('script')
  runtimeScript.type = 'module'
  runtimeScript.dataset.skyblog4ShikiReplay = replayId
  runtimeScript.textContent = `
    import ${JSON.stringify(activeDescriptor.importPath)};
    const scope = document.querySelector('[${scopeAttribute}="${replayId}"]');
    const config = ${activeDescriptor.configSource};
    const excluded = Array.isArray(config.excludedLanguages)
      ? config.excludedLanguages.map((value) => String(value).toLowerCase())
      : [];
    scope?.querySelectorAll('pre > code[${pendingAttribute}="true"]').forEach((code) => {
      code.removeAttribute('${pendingAttribute}');
      if (code.closest('shiki-code')) return;
      const languageClass = [...code.classList]
        .find((name) => name.startsWith('language-') || name.startsWith('lang-'));
      const language = languageClass
        ? languageClass.replace(/^(?:language-|lang-)/, '').toLowerCase()
        : '';
      if (language && excluded.includes(language)) return;
      const pre = code.parentElement;
      if (!pre || pre.tagName !== 'PRE' || !pre.parentElement) return;
      const wrapper = document.createElement('shiki-code');
      if (config.lightTheme) wrapper.setAttribute('light-theme', String(config.lightTheme));
      if (config.darkTheme) wrapper.setAttribute('dark-theme', String(config.darkTheme));
      if (config.variant) wrapper.setAttribute('variant', String(config.variant));
      if (config.fontSize) wrapper.setAttribute('font-size', String(config.fontSize));
      pre.before(wrapper);
      wrapper.append(pre);
    });
    scope?.removeAttribute('${scopeAttribute}');
  `

  const clearPending = () => {
    codeBlocks.forEach((code) => code.removeAttribute(pendingAttribute))
    if (scopeElement.getAttribute(scopeAttribute) === replayId) scopeElement.removeAttribute(scopeAttribute)
    runtimeScript.remove()
  }
  runtimeScript.addEventListener('load', clearPending, { once: true })
  runtimeScript.addEventListener('error', clearPending, { once: true })
  document.head.append(runtimeScript)
  window.setTimeout(clearPending, 10000)
}
