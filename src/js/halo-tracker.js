// Halo /halo-tracker.js 会把冷加载页的 data-name 锁在闭包里并覆写 history.pushState / replaceState。
// 解除实例属性劫持可保留冷加载首屏原生上报，同时让 PJAX 与阅读弹层按目标页文档独立上报。
export function disarmHaloTrackerHistory() {
  if (typeof history === 'undefined') return
  const hasTracker = Boolean(window.haloTracker || document.querySelector?.('script[src*="halo-tracker.js"]'))
  if (!hasTracker) return
  if (Object.prototype.hasOwnProperty.call(history, 'pushState')) delete history.pushState
  if (Object.prototype.hasOwnProperty.call(history, 'replaceState')) delete history.replaceState
}

function isDoNotTrackEnabled() {
  const value = window.doNotTrack || navigator.doNotTrack || navigator.msDoNotTrack
  return value === '1' || value === 'yes'
}

export function trackHaloPageView(documentFragment, targetUrl, referrerUrl) {
  const script = documentFragment?.head?.querySelector?.('script[src*="halo-tracker.js"]')
    || documentFragment?.querySelector?.('script[src*="halo-tracker.js"]')
  if (!script) return false

  const {
    group = '',
    plural = '',
    name = '',
    hostUrl = '',
    autoTrack,
    doNotTrack,
    domains = '',
  } = script.dataset

  if (!plural || !name || autoTrack === 'false') return false

  try {
    if (window.localStorage?.getItem('haloTracker.disabled')) return false
  } catch {}

  if (doNotTrack != null && doNotTrack !== 'false' && isDoNotTrackEnabled()) return false

  const allowedDomains = domains.split(',').map((item) => item.trim()).filter(Boolean)
  if (allowedDomains.length && !allowedDomains.includes(window.location.hostname)) return false

  let endpoint
  let target
  let referrer = ''
  try {
    const baseHref = targetUrl || window.location.href
    target = new URL(baseHref, window.location.href)
    if (referrerUrl) {
      const refUrl = new URL(referrerUrl, window.location.href)
      referrer = refUrl.pathname + refUrl.search
    }
    const base = hostUrl
      ? hostUrl.replace(/\/+$/, '')
      : (() => {
          const resolved = new URL(script.getAttribute('src') || '/halo-tracker.js', target.href)
          return resolved.origin + resolved.pathname.replace(/\/[^/]*$/, '')
        })()
    endpoint = `${base}/apis/api.halo.run/v1alpha1/trackers/counter`
  } catch {
    return false
  }

  const payload = {
    group,
    plural,
    name,
    hostname: window.location.hostname,
    screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    language: navigator.language || '',
    url: target.pathname + target.search,
    referrer,
  }

  fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {})
  return true
}
