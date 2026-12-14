// 只统计已经加载的文章。续页会补齐同一天的篇数，也可能改变所有柱子的峰值。
export function initialiseArchiveChart(scope = document) {
  const chart = scope.querySelector('[data-archive-chart]')
  if (!chart) return
  const entries = scope.querySelectorAll('a.archive-entry[id][href]')
  const size = (scope.closest?.('.archive-page') || scope).querySelector('[data-archive-size]')
  if (size) {
    size.querySelector('b').textContent = entries.length
    const loaded = entries.length / size.dataset.archiveSize
    size.hidden = !(loaded > 0 && loaded < 1)
    size.closest('header').style.setProperty('--loaded', size.hidden ? '' : loaded)
  }
  const days = new Map()
  for (const link of entries) {
    const date = link.querySelector('time')?.dataset.archiveDate
    if (!date) continue
    if (!days.has(date)) days.set(date, { link, count: 0 })
    days.get(date).count++
  }
  if (days.size < 2) return

  // 同一历史记录返回时找回选中日期；数据变化导致日期不存在就保持默认。
  const saved = history.state
  const restore = saved?.route === location.href ? saved.archiveDate : null
  const peak = Math.max(...Array.from(days.values(), day => day.count))
  const track = chart.querySelector('.ac-scroll')
  const showYear = new Set(Array.from(days.keys(), date => date.slice(0, 4))).size > 1
  let index = 0
  for (const [date, { link, count }] of days) {
    // 已有日期的第一篇不变，保留原柱、键盘焦点和水平滚动位置。
    let bar = track.children[index++]
    if (!bar) {
      bar = document.createElement('a')
      bar.className = 'ac-bar'
      bar.href = '#' + link.id
      bar.innerHTML = '<b></b><i></i><small></small>'
      bar.addEventListener('click', (event) => {
        if (event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return
        event.preventDefault()
        track.querySelector('[aria-current]')?.removeAttribute('aria-current')
        bar.setAttribute('aria-current', 'location')
        history.replaceState({ ...history.state, archiveDate: date }, '')
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
        link.scrollIntoView({ behavior: reduce ? 'instant' : 'smooth' })
        link.focus({ preventScroll: true })
      })
      if (date === restore) bar.setAttribute('aria-current', 'location')
      track.append(bar)
    }
    bar.style.setProperty('--bar', count / peak)
    if (+bar.firstChild.textContent !== count) {
      bar.setAttribute('aria-label', date + ' · ' + count)
      bar.firstChild.textContent = count
    }
    const label = date.slice(showYear ? 2 : 5)
    if (bar.lastChild.textContent !== label) bar.lastChild.textContent = label
  }
  chart.hidden = false
  return track
}
