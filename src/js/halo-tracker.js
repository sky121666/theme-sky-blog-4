// 解除 Halo /halo-tracker.js 对 history 实例的属性劫持，保留冷加载原生上报并接管 PJAX/Sheet 上报。
export function disarmHaloTrackerHistory() {
  if (typeof history === 'undefined') return
  if (!window.haloTracker && !document.querySelector?.('script[src*="halo-tracker.js"]')) return
  for (const key of ['pushState', 'replaceState']) {
    if (Object.prototype.hasOwnProperty.call(history, key)) delete history[key]
  }
}

export function trackHaloPageView(doc, targetUrl, referrerUrl) {
  const script = doc?.head?.querySelector?.('script[src*="halo-tracker.js"]')
    || doc?.querySelector?.('script[src*="halo-tracker.js"]')
  if (!script) return false

  const { group = '', plural = '', name = '', hostUrl = '', autoTrack, doNotTrack, domains = '' } = script.dataset
  if (!plural || !name || autoTrack === 'false') return false
  try { if (window.localStorage?.getItem('haloTracker.disabled')) return false } catch {}

  const dnt = window.doNotTrack || navigator.doNotTrack || navigator.msDoNotTrack
  if (doNotTrack != null && doNotTrack !== 'false' && (dnt === '1' || dnt === 'yes')) return false

  const allowed = domains.split(',').map((s) => s.trim()).filter(Boolean)
  if (allowed.length && !allowed.includes(window.location.hostname)) return false

  let endpoint, target, referrer = ''
  try {
    target = new URL(targetUrl || window.location.href, window.location.href)
    if (referrerUrl) {
      const ref = new URL(referrerUrl, window.location.href)
      referrer = ref.pathname + ref.search
    }
    const base = hostUrl
      ? hostUrl.replace(/\/+$/, '')
      : (() => {
          const u = new URL(script.getAttribute('src') || '/halo-tracker.js', target.href)
          return u.origin + u.pathname.replace(/\/[^/]*$/, '')
        })()
    endpoint = `${base}/apis/api.halo.run/v1alpha1/trackers/counter`
  } catch {
    return false
  }

  fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      group, plural, name,
      hostname: window.location.hostname,
      screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      language: navigator.language || '',
      url: target.pathname + target.search,
      referrer,
    }),
  }).catch(() => {})
  return true
}
