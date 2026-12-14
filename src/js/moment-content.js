const openingFencePattern = /^(`{3,}|~{3,})\s*([\p{L}\p{N}_+#.-]{0,32})\s*$/u
const closingFencePattern = /^(`{3,}|~{3,})\s*$/

function normaliseCodeLine(value) {
  return String(value ?? '').replaceAll('\u00a0', ' ')
}

function openingFence(value) {
  const match = normaliseCodeLine(value).trim().match(openingFencePattern)
  if (!match) return null
  return {
    character: match[1][0],
    language: match[2].toLowerCase(),
    length: match[1].length,
  }
}

function isClosingFence(value, opening) {
  const match = normaliseCodeLine(value).trim().match(closingFencePattern)
  return Boolean(match
    && match[1][0] === opening.character
    && match[1].length >= opening.length)
}

export function findLooseCodeFences(lines) {
  const fences = []

  for (let index = 0; index < lines.length; index += 1) {
    const opening = openingFence(lines[index])
    if (!opening) continue

    let closingIndex = index + 1
    while (closingIndex < lines.length && !isClosingFence(lines[closingIndex], opening)) {
      closingIndex += 1
    }
    if (closingIndex >= lines.length) continue

    fences.push({
      code: lines.slice(index + 1, closingIndex).map(normaliseCodeLine).join('\n'),
      end: closingIndex,
      language: opening.language,
      start: index,
    })
    index = closingIndex
  }

  return fences
}

function transformLooseCodeFences(source) {
  const blocks = [...source.children]
  const fences = findLooseCodeFences(blocks.map((block) => block.textContent || ''))

  fences.reverse().forEach((fence) => {
    const opening = blocks[fence.start]
    if (!opening?.isConnected) return

    const pre = document.createElement('pre')
    pre.dataset.momentLooseCode = 'true'
    const code = document.createElement('code')
    if (fence.language) code.classList.add(`language-${fence.language}`)
    code.textContent = fence.code
    pre.append(code)
    opening.before(pre)

    blocks.slice(fence.start, fence.end + 1).forEach((block) => block.remove())
  })

}

export function initialiseMomentContent(scope = document) {
  const sources = [
    ...(scope.matches?.('[data-moment-content-source]') ? [scope] : []),
    ...(scope.querySelectorAll?.('[data-moment-content-source]') || []),
  ]

  sources.forEach((source) => {
    if (source.dataset.momentContentReady === 'true') return
    transformLooseCodeFences(source)
    if (source.matches('.moment-card-copy')) {
      const hasCode = Boolean(source.querySelector('pre, shiki-code'))
      source.classList.toggle('moment-card-copy--code', hasCode)
      const label = source.closest('[data-moment-card]')?.querySelector('[data-card-code-label]')
      if (label) label.hidden = !hasCode
      const readMore = source.closest('[data-moment-card]')?.querySelector('.card-read-more')
      if (readMore) readMore.hidden = !source.textContent.trim()
    }
    source.dataset.momentContentReady = 'true'
  })
}
