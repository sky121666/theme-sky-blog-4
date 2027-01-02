// 固定导航在 Swup 替换范围外。收起时只留胶囊可触摸可聚焦，链接 inert，透明项不再接住焦点。
const threshold = 8
const nearTop = 48
const holdTime = 320
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const desktopQuery = matchMedia('(min-width: 1024px)')
let dock
let current
let expand
let folded = false
let lastY = 0
let travel = 0
let holdUntil = 0
let maxScroll = 0
let timer
let hitTimer
let restoringY

function syncBounds() {
  maxScroll = Math.max(0, document.documentElement.scrollHeight - innerHeight)
}

function resetScroll() {
  clearTimeout(timer)
  travel = 0
  lastY = scrollY
}

function fold(next) {
  if (folded === next) return
  folded = next
  dock.classList.toggle('is-folded', folded)
  // 触屏会把边缘的点按吸附到近处的按钮。淡出和淡入交接时，整块托盘接住触摸。
  clearTimeout(hitTimer)
  dock.classList.toggle('switching', !reduced.matches)
  if (!reduced.matches) hitTimer = setTimeout(() => dock.classList.remove('switching'), 160)
  expand.tabIndex = folded ? 0 : -1
  expand.setAttribute('aria-expanded', String(!folded))
  // 焦点在即将藏起的链接上时先交给胶囊，避免落到 body。
  if (folded && dock.contains(document.activeElement) && document.activeElement !== expand) {
    expand.focus({ preventScroll: true })
  }
  dock.querySelectorAll('a').forEach(item => item.inert = folded)
  resetScroll()
  holdUntil = performance.now() + (reduced.matches ? 0 : holdTime)
}

function align() {
  syncBounds()
  if (!current || desktopQuery.matches || !dock.offsetWidth) return
  const left = current.offsetLeft
  const width = current.offsetWidth
  const compact = expand.offsetWidth
  dock.style.setProperty('--dock-x', left + 'px')
  dock.style.setProperty('--dock-width', width + 'px')
  dock.style.setProperty('--compact-width', compact + 'px')
}

export function syncMobileDock() {
  if (!dock) return
  current = dock.querySelector('[aria-current="page"]')
  dock.classList.toggle('has-active', !!current)
  fold(false)
  expand.setAttribute('aria-expanded', String(!folded))
  resetScroll()
  // 浏览器会在 DOMContentLoaded 之后才还原滚动位置，不把还原当成用户下滑。
  restoringY = history.state?.scrollY
  if (current) {
    expand.replaceChildren(...Array.from(current.children, node => node.cloneNode(true)))
    align()
  }
}

function applyDirection() {
  if (!current || document.body.classList.contains('no-scroll') || dock.querySelector(':focus-visible')) return
  if (lastY <= nearTop || travel <= -threshold) fold(false)
  else if (travel >= threshold) fold(true)
}

function onScroll() {
  const y = scrollY
  const delta = y - lastY
  lastY = y
  if (!current || !delta || desktopQuery.matches || document.body.classList.contains('no-scroll')) return
  // 重载时图片尺寸和浏览器取整会让落点差几像素，沿用手势阈值。
  const restored = restoringY > 0 && Math.abs(y - restoringY) < threshold
  restoringY = undefined
  if (restored) return
  if (y < 0 || y > maxScroll + 1 || Math.abs(delta) > innerHeight) {
    travel = 0
    if (y <= nearTop) fold(false)
    return
  }
  travel = (travel * delta < 0 ? 0 : travel) + delta
  // 转向发生在收展途中时只执行最后一个方向，避免视觉层和触点分离。
  clearTimeout(timer)
  const remaining = holdUntil - performance.now()
  if (remaining > 0) timer = setTimeout(applyDirection, remaining)
  else applyDirection()
}

export function initialiseMobileDock() {
  if (dock) return
  dock = document.querySelector('.mobile-app-dock')
  if (!dock) return
  expand = dock.querySelector('.mobile-dock-expand')
  expand.addEventListener('click', (event) => {
    // 键盘 click 无 detail：展开后焦点归当前栏目；触摸展开不留焦点在链接上。
    const keyboard = !event.detail
    fold(false)
    if (keyboard) current?.focus({ preventScroll: true })
  })
  syncBounds()
  if (window.ResizeObserver) new ResizeObserver(syncBounds).observe(document.documentElement)
  addEventListener('pageshow', resetScroll)
  desktopQuery.addEventListener('change', syncMobileDock)
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', align)
}
