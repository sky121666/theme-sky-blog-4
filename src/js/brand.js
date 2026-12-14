const allowedSvgElements = new Set([
  'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon',
  'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'title',
  'desc', 'use',
])

const allowedSvgAttributes = new Set([
  'aria-hidden', 'clip-path', 'clip-rule', 'cx', 'cy', 'd', 'fill', 'fill-opacity',
  'fill-rule', 'focusable', 'height', 'href', 'id', 'mask', 'offset', 'opacity',
  'points', 'preserveaspectratio', 'r', 'role', 'rx', 'ry', 'stop-color',
  'stop-opacity', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'transform',
  'viewbox', 'width', 'x', 'x1', 'x2', 'xlink:href', 'xmlns', 'y', 'y1', 'y2',
])

function safeFragmentReference(value) {
  return !value || value.startsWith('#') || /^url\(#[A-Za-z_][\w:.-]*\)$/.test(value)
}

export function sanitiseBrandSvg(markup) {
  if (typeof markup !== 'string' || !markup.trim() || typeof DOMParser === 'undefined') return null

  markup = markup.trim()
  if (!/^<svg[\s>]/i.test(markup)) return null
  if (!/^<svg[^>]*\sxmlns\s*=/i.test(markup)) markup = markup.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"')
  const source = new DOMParser().parseFromString(markup, 'image/svg+xml')
  if (source.querySelector('parsererror') || source.documentElement.localName.toLowerCase() !== 'svg') return null

  const elements = [source.documentElement, ...source.documentElement.querySelectorAll('*')]
  for (const element of elements) {
    const tagName = element.localName.toLowerCase()
    if (element.namespaceURI !== 'http://www.w3.org/2000/svg' || !allowedSvgElements.has(tagName)) {
      element.remove()
      continue
    }

    for (const attribute of [...element.attributes]) {
      const attributeName = attribute.name.toLowerCase()
      const value = attribute.value.trim()
      const isReference = ['href', 'xlink:href', 'clip-path', 'mask'].includes(attributeName)
      if (!allowedSvgAttributes.has(attributeName)
        || attributeName.startsWith('on')
        || (['fill', 'stroke'].includes(attributeName) && /url\s*\(/i.test(value) && !safeFragmentReference(value))
        || (isReference && !safeFragmentReference(value))) {
        element.removeAttribute(attribute.name)
      }
    }
  }

  const svg = source.documentElement
  if (!svg.querySelector('path, circle, ellipse, rect, line, polyline, polygon, use')) return null
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  if (!svg.getAttribute('viewBox') && !svg.getAttribute('viewbox')) {
    const width = Number.parseFloat(svg.getAttribute('width'))
    const height = Number.parseFloat(svg.getAttribute('height'))
    if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
    }
  }
  svg.removeAttribute('width')
  svg.removeAttribute('height')
  return document.importNode(svg, true)
}

// 品牌与菜单复用同一套 SVG 白名单，切页时导航留在页面外壳中。
export function initialiseBrandIcons(scope = document) {
  for (const container of scope.querySelectorAll('[data-brand-svg]')) {
    const svg = sanitiseBrandSvg(container.dataset.brandSvg)
    delete container.dataset.brandSvg
    if (svg) container.replaceChildren(svg)
  }
}
