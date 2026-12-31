/* @halo-contract plugin=shiki surface=code-dom,script-injection contract=1.5.2 */
const shikiRuntime = '/plugins/shiki/assets/static/shiki-code.js'
const batchAttribute = 'data-skyblog4-shiki-batch'
const runtimeAttribute = 'data-skyblog4-shiki-runtime'
const str = "(['\"])((?:\\\\.|(?!\\1)[^\\\\])*)\\1"

let replaySequence = 0

function extractObjectLiteral(text, start) {
  let depth = 0, quote = null, esc = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) return text.slice(start, i + 1)
  }
  return null
}

function decodeStr(quote, body) {
  try {
    return JSON.parse(`"${quote === "'" ? body.replace(/\\'/g, "'").replace(/"/g, '\\"') : body}"`)
  } catch {
    return null
  }
}

function parseShikiConfig(src) {
  const config = {}
  for (const key of ['lightTheme', 'darkTheme', 'variant', 'fontSize']) {
    const m = src.match(new RegExp(`(?:^|[{,\\s])['"]?${key}['"]?\\s*:\\s*${str}`))
    const v = m && decodeStr(m[1], m[2])
    if (v != null) config[key] = v
  }
  const ex = src.match(/(?:^|[{,\s])['"]?excludedLanguages['"]?\s*:\s*\[([\s\S]*?)\]/)
  if (ex) {
    config.excludedLanguages = [...ex[1].matchAll(new RegExp(str, 'g'))]
      .map((m) => decodeStr(m[1], m[2]))
      .filter((v) => v != null)
  }
  return config
}

function readDescriptor(source = document) {
  const script = [...(source.querySelectorAll?.('script[type="module"][data-pjax]') || [])]
    .find((s) => s.textContent.includes(shikiRuntime) && s.textContent.includes('renderCodeBlock'))
  if (!script) return null

  const importPath = script.textContent.match(/import\s*\{\s*renderCodeBlock\s*\}\s*from\s*(['"])([^'"]+)\1/)?.[2]
  const callMatch = script.textContent.match(/renderCodeBlock\s*\(\s*\{/)
  const configSource = importPath && callMatch && extractObjectLiteral(script.textContent, callMatch.index + callMatch[0].length - 1)
  if (!configSource) return null

  try {
    const runtimeUrl = new URL(importPath, window.location.href)
    if (runtimeUrl.origin !== window.location.origin || runtimeUrl.pathname !== shikiRuntime || !/^https?:$/.test(runtimeUrl.protocol)) {
      return null
    }
    return { importPath: runtimeUrl.href, config: parseShikiConfig(configSource) }
  } catch {
    return null
  }
}

function rawCodeBlocks(scope) {
  return [...(scope.querySelectorAll?.('pre > code') || [])]
    .filter((code) => !code.closest('shiki-code') && !code.closest('.moment-card-copy') && !code.hasAttribute(batchAttribute))
}

// 1.5.2 在文章中直接输出组件，瞬间脚本监听 DOMContentLoaded 和 pjax:complete。
// Swup 不派发全局重扫事件，否则插件会再次包装已有组件。
// 这里复用插件自身注册的 Web Component 和白名单配置，按批次包装新增代码块，避免竞态与脚本注入。
export function initialiseShikiCode(scope = document, source = document) {
  if (source === document) return
  const activeDescriptor = readDescriptor(source)
  if (!activeDescriptor) return

  const codeBlocks = rawCodeBlocks(scope)
  if (!codeBlocks.length) return

  const replayId = `shiki-${Date.now()}-${++replaySequence}`
  codeBlocks.forEach((code) => code.setAttribute(batchAttribute, replayId))

  const runtimeScript = document.createElement('script')
  runtimeScript.type = 'module'
  runtimeScript.setAttribute(runtimeAttribute, replayId)
  runtimeScript.textContent = `import ${JSON.stringify(activeDescriptor.importPath)};`
    + `const config = ${JSON.stringify(activeDescriptor.config)};`
    + `const ex=(config.excludedLanguages||[]).map(v=>String(v).toLowerCase());`
    + `try{document.querySelectorAll('pre>code[${batchAttribute}="${replayId}"]').forEach(d=>{`
    + `d.removeAttribute('${batchAttribute}');if(d.closest('shiki-code'))return;`
    + `const l=([...d.classList].find(n=>n.startsWith('language-')||n.startsWith('lang-'))||'').replace(/^(?:language-|lang-)/,'').toLowerCase();`
    + `if(l&&ex.includes(l))return;const p=d.parentElement;if(!p||p.tagName!=='PRE'||!p.parentElement)return;`
    + `const w=document.createElement('shiki-code');`
    + `for(const[k,a]of[['lightTheme','light-theme'],['darkTheme','dark-theme'],['variant','variant'],['fontSize','font-size']])if(config[k])w.setAttribute(a,String(config[k]));`
    + `p.before(w);w.append(p);});}finally{document.querySelector('script[${runtimeAttribute}="${replayId}"]')?.remove();}`

  let timer = 0
  const clearPending = () => {
    window.clearTimeout(timer)
    codeBlocks.forEach((code) => {
      if (code.getAttribute(batchAttribute) === replayId) code.removeAttribute(batchAttribute)
    })
    runtimeScript.remove()
  }
  runtimeScript.addEventListener('load', clearPending, { once: true })
  runtimeScript.addEventListener('error', clearPending, { once: true })
  document.head.append(runtimeScript)
  timer = window.setTimeout(clearPending, 10000)
}
