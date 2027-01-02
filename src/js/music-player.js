/* @halo-contract plugin=plugin-ncm surface=js-api,color-scheme,custom:floating-owner contract=1.0.13 */
import '../css/components/music-player.css'

const SAFE_URL = /^(?:https?:\/\/|\/(?!\/))/i
const LOOPS = ['off', 'all', 'one']
const svg = (d, f) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${f ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`
const IC = {
  note: svg('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
  play: svg('<path d="M7.5 5.2c0-.9.98-1.45 1.75-.98l10.2 6.8a1.15 1.15 0 0 1 0 1.96l-10.2 6.8A1.15 1.15 0 0 1 7.5 18.8V5.2Z"/>', 1),
  pause: svg('<rect x="6" y="4.5" width="4.2" height="15" rx="1.4"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4"/>', 1),
  prev: svg('<path d="M18 19 8.5 12 18 5v14ZM6 5v14"/>'),
  next: svg('<path d="m6 5 9.5 7L6 19V5Zm12 0v14"/>'),
  minus: svg('<path d="M6 12h12"/>'),
  down: svg('<path d="m6 9 6 6 6-6"/>'),
  hall: svg('<path d="M14 5h5v5M10 14 19 5M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/>'),
  locate: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  heart: svg('<path d="M12 20.4s-7-4.5-9.2-8.5C1.2 8.9 2.9 5 6.8 5c2.2 0 3.9 1.2 5.2 2.8C13.3 6.2 15 5 17.2 5c3.9 0 5.6 3.9 4 6.9-2.2 4-9.2 8.5-9.2 8.5Z"/>'),
  heartFill: svg('<path d="M12 21s-7.3-4.7-9.6-8.9C.7 8.9 2.5 4.5 6.8 4.5c2.2 0 4 1.2 5.2 2.9 1.2-1.7 3-2.9 5.2-2.9 4.3 0 6.1 4.4 4.4 7.6C19.3 16.3 12 21 12 21Z"/>', 1),
  off: svg('<path d="M4 7h15l-3-3M4 17h15l-3 3M4 12h11"/>'),
  all: svg('<path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"/>'),
  one: svg('<path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3M11 10h1v4"/>'),
  volOn: svg('<path d="M11 5 6 9H3v6h3l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7m3.3-9.7a9 9 0 0 1 0 12.4"/>'),
  volMute: svg('<path d="M11 5 6 9H3v6h3l5 4V5Zm11 4-6 6m0-6 6 6"/>'),
}
const FB = {
  musicPanel: '播放面板', musicExpandCapsule: '展开音乐胶囊', musicExpandPanel: '展开播放面板',
  musicCollapseCapsule: '收起面板', musicMinimizeBall: '收为圆章', musicOpenHall: '打开音乐馆',
  musicTabLyrics: '歌词', musicTabQueue: '队列', musicLocateCurrent: '定位当前曲目',
  musicResumeLyrics: '回到当前', musicBindAccount: '前往绑定音源账号', musicTrial: '试听',
  musicPlay: '播放', musicPause: '暂停', musicCancelLoad: '取消加载', musicRetry: '重试播放',
  musicPrev: '上一首', musicNext: '下一首', musicProgress: '播放进度',
  musicModeOff: '顺序播放', musicModeAll: '列表循环', musicModeOne: '单曲循环',
  musicVolume: '音量', musicLike: '收藏歌曲', musicUnlike: '取消收藏',
  musicPlayingElsewhere: '其他标签页正在播放', musicTapToPlay: '点按播放', musicDefaultTitle: '随身音乐',
  musicLyricsLoading: '歌词加载中…', musicLyricsEmpty: '暂无歌词', musicLyricsInstrumental: '纯音乐，请欣赏',
  musicLyricsError: '歌词暂时无法加载', musicLyricsInterlude: '间奏', musicQueueEmpty: '暂无播放队列',
  musicErrorControls: '播放控件暂时未能加载', actionError: '操作暂时无法完成',
}

export function formatClock(seconds) {
  const num = Number(seconds)
  if (!Number.isFinite(num) || num <= 0) return '0:00'
  const total = Math.floor(num)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export function parseTimedLyrics(payload, interludeLabel = '间奏') {
  if (!payload || typeof payload !== 'object' || payload.instrumental === true) return []
  const timed = []
  const yrc = String(payload.formats?.yrc || '')
  if (yrc) {
    for (const raw of yrc.split(/\r?\n/)) {
      const row = /^\[(\d+),(\d+)\](.*)$/.exec(raw)
      if (!row) continue
      const marks = [...row[3].matchAll(/\((\d+),(\d+),\d+\)/g)]
      const words = marks.map((m, i) => ({
        time: +m[1], end: +m[1] + +m[2], text: row[3].slice(m.index + m[0].length, marks[i + 1]?.index),
      })).filter(w => w.text.length > 0)
      if (words.length) timed.push({ time: +row[1], end: +row[1] + +row[2], text: words.map(w => w.text).join(''), words })
    }
  }
  if (timed.length) {
    timed.sort((a, b) => a.time - b.time)
    return timed.flatMap((row, i) => {
      const next = timed[i + 1]?.time
      return next && next - row.end > 4500 ? [row, { time: row.end, end: next, interlude: true, text: interludeLabel }] : [row]
    })
  }
  return (Array.isArray(payload.lines) ? payload.lines : [])
    .filter(l => l && Number.isFinite(l.t) && typeof l.text === 'string' && l.text.trim())
    .map(l => ({ time: +l.t, text: l.text.trim() }))
    .sort((a, b) => a.time - b.time)
}

const safeUrl = (v) => (SAFE_URL.test(String(v || '').trim()) ? String(v).trim() : '')
const activeRow = (items, ms) => {
  let lo = 0, hi = items.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (items[mid].time <= ms) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}
const shapeKey = (d) => (d ? 'skyblog4-ncm-shape-desktop' : 'skyblog4-ncm-shape-mobile')
const readShape = (d) => {
  try {
    const v = sessionStorage.getItem(shapeKey(d))
    if (v === 'ball' || v === 'capsule') return v
  } catch { /* ignore */ }
  return d ? 'capsule' : 'ball'
}
const writeShape = (d, s) => {
  if (s !== 'ball' && s !== 'capsule') return
  try { sessionStorage.setItem(shapeKey(d), s) } catch { /* ignore */ }
}

function buildMarkup(t) {
  const art = (k) => `<span class="sky-ncm-vinyl" data-ncm-disc="${k}"><span class="sky-ncm-vinyl-icon">${IC.note}</span><img class="sky-ncm-vinyl-img" data-ncm-cover="${k}" alt="" decoding="async" referrerpolicy="no-referrer" hidden/></span><span class="sky-ncm-eq" aria-hidden="true"><b></b><b></b><b></b></span>`
  return `<div class="sky-ncm-shell">`
    + `<button type="button" class="sky-ncm-ball" data-ncm-ball aria-label="${t('musicExpandCapsule')}"><svg class="sky-ncm-ring" viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle class="sky-ncm-ring-track" cx="24" cy="24" r="22"/><circle class="sky-ncm-ring-fill" data-ncm-ring cx="24" cy="24" r="22" pathLength="100"/></svg>${art('ball')}</button>`
    + `<span class="sky-ncm-tip" data-ncm-tip aria-hidden="true"></span>`
    + `<div class="sky-ncm-capsule" data-ncm-capsule>`
    + `<button type="button" class="sky-ncm-cap-art" data-ncm-open="cover" aria-label="${t('musicExpandPanel')}">${art('capsule')}</button>`
    + `<button type="button" class="sky-ncm-ticker" data-ncm-open="lyrics" aria-label="${t('musicExpandPanel')}"><span class="sky-ncm-ticker-inner" data-ncm-ticker></span></button>`
    + `<div class="sky-ncm-cap-actions"><div class="sky-ncm-hover-keys">`
    + `<button type="button" class="sky-ncm-icon-btn" data-ncm-step="-1" aria-label="${t('musicPrev')}">${IC.prev}</button>`
    + `<button type="button" class="sky-ncm-icon-btn" data-ncm-step="1" aria-label="${t('musicNext')}">${IC.next}</button>`
    + `<button type="button" class="sky-ncm-icon-btn" data-ncm-shape="ball" aria-label="${t('musicMinimizeBall')}" title="${t('musicMinimizeBall')}">${IC.minus}</button>`
    + `</div><button type="button" class="sky-ncm-cap-play" data-ncm-toggle aria-label="${t('musicPlay')}"><span data-ncm-play-icon>${IC.play}</span></button></div></div>`
    + `<section class="sky-ncm-panel" data-ncm-panel aria-label="${t('musicPanel')}">`
    + `<div class="sky-ncm-aura" aria-hidden="true"><img data-ncm-cover="aura" alt="" decoding="async" referrerpolicy="no-referrer" hidden/></div>`
    + `<header class="sky-ncm-head"><div class="sky-ncm-tabs" role="group" aria-label="${t('musicPanel')}">`
    + `<button type="button" class="sky-ncm-tab" data-ncm-tab="lyrics" aria-pressed="true">${t('musicTabLyrics')}</button>`
    + `<button type="button" class="sky-ncm-tab" data-ncm-tab="queue" aria-pressed="false">${t('musicTabQueue')}</button>`
    + `</div><div class="sky-ncm-head-tools">`
    + `<button type="button" class="sky-ncm-icon-btn" data-ncm-locate aria-label="${t('musicLocateCurrent')}" title="${t('musicLocateCurrent')}" hidden>${IC.locate}</button>`
    + `<a href="/music" data-pjax class="sky-ncm-icon-btn" data-ncm-hall aria-label="${t('musicOpenHall')}" title="${t('musicOpenHall')}">${IC.hall}</a>`
    + `<button type="button" class="sky-ncm-icon-btn" data-ncm-shape="ball" aria-label="${t('musicMinimizeBall')}" title="${t('musicMinimizeBall')}">${IC.minus}</button>`
    + `<button type="button" class="sky-ncm-icon-btn" data-ncm-collapse aria-label="${t('musicCollapseCapsule')}" title="${t('musicCollapseCapsule')}">${IC.down}</button>`
    + `</div></header>`
    + `<div class="sky-ncm-track"><a href="/music?view=lyrics" data-pjax class="sky-ncm-track-art" data-ncm-hall aria-label="${t('musicOpenHall')}"><span class="sky-ncm-vinyl-icon">${IC.note}</span><img data-ncm-cover="panel" alt="" decoding="async" referrerpolicy="no-referrer" hidden/></a>`
    + `<div class="sky-ncm-track-meta"><a href="/music?view=lyrics" data-pjax class="sky-ncm-track-title" data-ncm-title data-ncm-hall></a>`
    + `<p class="sky-ncm-track-sub" role="status"><span data-ncm-artist></span><a href="/uc/music" class="sky-ncm-bind" data-ncm-bind hidden>${t('musicBindAccount')}</a><span class="sky-ncm-badge" data-ncm-trial hidden>${t('musicTrial')}</span></p></div>`
    + `<button type="button" class="sky-ncm-like" data-ncm-like aria-pressed="false" aria-label="${t('musicLike')}" hidden>${IC.heart}</button></div>`
    + `<div class="sky-ncm-stage" data-ncm-lyrics-stage><div class="sky-ncm-lyrics" data-ncm-lyrics tabindex="0" role="region" aria-label="${t('musicTabLyrics')}"><div class="sky-ncm-lyrics-list" data-ncm-lyrics-list></div></div>`
    + `<div class="sky-ncm-empty" data-ncm-lyrics-empty hidden><span class="sky-ncm-inst" data-ncm-inst hidden aria-hidden="true"><b></b><b></b><b></b><b></b><b></b></span><span data-ncm-lyrics-note></span></div>`
    + `<button type="button" class="sky-ncm-resume" data-ncm-resume hidden>${t('musicResumeLyrics')}</button></div>`
    + `<div class="sky-ncm-queue" data-ncm-queue-stage hidden role="region" aria-label="${t('musicTabQueue')}"><div class="sky-ncm-queue-list" data-ncm-queue-list></div><p class="sky-ncm-empty" data-ncm-queue-empty hidden>${t('musicQueueEmpty')}</p></div>`
    + `<div class="sky-ncm-deck"><div class="sky-ncm-scrub"><input type="range" class="sky-ncm-range" data-ncm-seek min="0" max="1" step="1" value="0" aria-label="${t('musicProgress')}"/>`
    + `<div class="sky-ncm-times"><span data-ncm-elapsed>0:00</span><span data-ncm-total>0:00</span></div></div>`
    + `<div class="sky-ncm-transport"><button type="button" class="sky-ncm-icon-btn" data-ncm-mode aria-label="${t('musicModeOff')}" hidden>${IC.off}</button>`
    + `<button type="button" class="sky-ncm-icon-btn" data-ncm-step="-1" aria-label="${t('musicPrev')}">${IC.prev}</button>`
    + `<button type="button" class="sky-ncm-primary-play" data-ncm-toggle aria-label="${t('musicPlay')}"><span data-ncm-play-icon>${IC.play}</span></button>`
    + `<button type="button" class="sky-ncm-icon-btn" data-ncm-step="1" aria-label="${t('musicNext')}">${IC.next}</button>`
    + `<div class="sky-ncm-vol" data-ncm-vol-wrap hidden><button type="button" class="sky-ncm-icon-btn" data-ncm-vol-btn aria-label="${t('musicVolume')}" aria-expanded="false">${IC.volOn}</button>`
    + `<div class="sky-ncm-vol-pop" data-ncm-vol-pop hidden><input type="range" class="sky-ncm-vol-range" data-ncm-vol-input min="0" max="100" step="1" value="100" aria-label="${t('musicVolume')}"/><output class="sky-ncm-vol-out" data-ncm-vol-out>100%</output></div></div></div>`
    + `<p class="sky-ncm-feedback" data-ncm-feedback role="status" hidden></p></div></section></div>`
}

export function mountMusicPlayer(root, { translate, announce } = {}) {
  if (!root || root.dataset.skyNcmMounted === 'true') return { destroy() {} }
  root.dataset.skyNcmMounted = 'true'
  const t = (k) => (typeof translate === 'function' ? translate(k, FB[k] || k) : FB[k] || k)

  const life = new AbortController()
  const desktopQ = window.matchMedia?.('(min-width: 1024px)') || { matches: true }
  const motionQ = window.matchMedia?.('(prefers-reduced-motion: reduce)') || { matches: false }
  const isDesktop = () => Boolean(desktopQ.matches)
  const reduced = () => Boolean(motionQ.matches)

  root.innerHTML = buildMarkup(t)
  const q = (s) => root.querySelector(s)
  const qa = (s) => [...root.querySelectorAll(s)]
  const el = {
    ball: q('[data-ncm-ball]'), ring: q('[data-ncm-ring]'), tip: q('[data-ncm-tip]'),
    capsule: q('[data-ncm-capsule]'), ticker: q('[data-ncm-ticker]'), panel: q('[data-ncm-panel]'),
    lyricsTab: q('[data-ncm-tab="lyrics"]'), queueTab: q('[data-ncm-tab="queue"]'), locate: q('[data-ncm-locate]'),
    title: q('[data-ncm-title]'), artist: q('[data-ncm-artist]'), bind: q('[data-ncm-bind]'), trial: q('[data-ncm-trial]'),
    like: q('[data-ncm-like]'), lyricsStage: q('[data-ncm-lyrics-stage]'), lyrics: q('[data-ncm-lyrics]'),
    lyricsList: q('[data-ncm-lyrics-list]'), lyricsEmpty: q('[data-ncm-lyrics-empty]'), lyricsNote: q('[data-ncm-lyrics-note]'),
    inst: q('[data-ncm-inst]'), resume: q('[data-ncm-resume]'), queueStage: q('[data-ncm-queue-stage]'),
    queueList: q('[data-ncm-queue-list]'), queueEmpty: q('[data-ncm-queue-empty]'),
    seek: q('[data-ncm-seek]'), elapsed: q('[data-ncm-elapsed]'), total: q('[data-ncm-total]'),
    mode: q('[data-ncm-mode]'), volWrap: q('[data-ncm-vol-wrap]'), volBtn: q('[data-ncm-vol-btn]'),
    volPop: q('[data-ncm-vol-pop]'), volInput: q('[data-ncm-vol-input]'), volOut: q('[data-ncm-vol-out]'),
    feedback: q('[data-ncm-feedback]'), covers: qa('[data-ncm-cover]'), discs: qa('[data-ncm-disc]'),
    playIcons: qa('[data-ncm-play-icon]'), toggleBtns: qa('[data-ncm-toggle]'), stepBtns: qa('[data-ncm-step]'),
  }

  let api = null, unsub = null, available = false, shape = readShape(isDesktop()), tab = 'lyrics', opener = 'cover'
  let volOpen = false, browsing = false, failedCover = '', appliedCover = null, draftSeek = null, pendingSeek = null
  let seekTimer = null, sampleTime = 0, lastSample = 0, tickTimer = 0, lastPct = '', lastSec = -1, activeLyric = -1, tickerKey = '', loadedLyricId = null
  let lyricCtrl = null, lyricNote = '', isInst = false, queue = [], queueRev = null, queueCursor = 0, likeBusy = false
  let lyricsRows = [], lyricButtons = []
  let snap = {
    id: '', title: '', artist: '', cover: '', phase: 'idle', position: 0, duration: 0, index: -1, size: 0,
    trial: false, note: '', playingElsewhere: false, needsUserGesture: false, bindingRequired: false,
    canToggle: false, canStep: false, canSeek: false, canSetVolume: false, canSetLoopMode: false,
    canLike: false, canPlayAt: false, volume: 1, loopMode: 'off', liked: null, queueRevision: -1,
  }
  const discAnims = new Map(), discStates = new Map()

  function setDiscMotion(disc, spinning) {
    if (!disc?.animate) return
    const next = reduced() || shape === 'expanded' ? 'flat' : spinning ? 'turn' : 'hold'
    if (discStates.get(disc) === next) return
    discStates.set(disc, next)
    let angle = 0
    if (typeof DOMMatrixReadOnly === 'function') {
      const tf = getComputedStyle(disc).transform
      if (tf && tf !== 'none') { const m = new DOMMatrixReadOnly(tf); angle = Math.atan2(m.b, m.a) * 180 / Math.PI }
    }
    discAnims.get(disc)?.cancel(); discAnims.delete(disc)
    disc.style.transform = next === 'flat' ? '' : `rotate(${angle}deg)`
    if (reduced() || next === 'hold') return
    discAnims.set(disc, disc.animate(
      [{ transform: `rotate(${angle}deg)` }, { transform: `rotate(${next === 'turn' ? angle + 360 : 0}deg)` }],
      next === 'turn' ? { duration: 18000, iterations: Infinity } : { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    ))
  }

  const notice = () => (snap.playingElsewhere ? t('musicPlayingElsewhere') : snap.needsUserGesture && snap.phase !== 'playing' ? t('musicTapToPlay') : '')
  const playLabel = () => notice() || (snap.phase === 'playing' ? t('musicPause') : snap.phase === 'loading' ? t('musicCancelLoad') : snap.phase === 'error' ? t('musicRetry') : t('musicPlay'))
  const modeLabel = (m) => t(m === 'one' ? 'musicModeOne' : m === 'all' ? 'musicModeAll' : 'musicModeOff')
  const setFeedback = (msg) => { el.feedback.textContent = msg || ''; el.feedback.hidden = !msg }
  const setVolOpen = (open) => { volOpen = Boolean(open); el.volPop.hidden = !volOpen; el.volBtn.setAttribute('aria-expanded', String(volOpen)) }

  function updateCovers() {
    const src = snap.cover && snap.cover !== failedCover ? snap.cover : ''
    if (appliedCover === src) return
    appliedCover = src
    for (const img of el.covers) {
      if (src) { img.src = src; img.hidden = false }
      else { img.hidden = true; img.removeAttribute('src') }
    }
  }

  function renderTicker(text, interlude = false) {
    const key = interlude ? '__i__' : text
    if (tickerKey === key) return
    tickerKey = key
    if (interlude) {
      el.ticker.innerHTML = `<span class="sky-ncm-ticker-dots" aria-label="${t('musicLyricsInterlude')}"><b></b><b></b><b></b></span>`
      return
    }
    const span = document.createElement('span')
    span.className = 'sky-ncm-ticker-line'
    span.textContent = text
    el.ticker.replaceChildren(span)
  }

  function scrollCenter(box, node) {
    if (!box || !node) return
    const top = Math.max(0, node.offsetTop - (box.clientHeight - node.offsetHeight) / 2)
    if (box.scrollTo) box.scrollTo({ top, behavior: reduced() ? 'instant' : 'smooth' })
    else box.scrollTop = top
  }

  function updateLyricsView(ms) {
    const fb = notice() || [snap.title, snap.artist].filter(Boolean).join(' · ') || t('musicDefaultTitle')
    if (!lyricsRows.length) return renderTicker(fb)
    const idx = activeRow(lyricsRows, ms)
    if (idx !== activeLyric) {
      lyricButtons[activeLyric]?.removeAttribute('aria-current')
      lyricButtons[activeLyric]?.classList.remove('is-active')
      activeLyric = idx
      if (lyricButtons[activeLyric]) {
        lyricButtons[activeLyric].setAttribute('aria-current', 'true')
        lyricButtons[activeLyric].classList.add('is-active')
        if (shape === 'expanded' && tab === 'lyrics' && !browsing) scrollCenter(el.lyrics, lyricButtons[activeLyric])
      }
    }
    const cur = lyricsRows[activeLyric]
    if (notice()) renderTicker(notice())
    else if (cur?.interlude && snap.phase === 'playing') renderTicker('', true)
    else renderTicker(cur && snap.phase === 'playing' ? cur.text : fb)
  }

  function stopTick() { clearTimeout(tickTimer); tickTimer = 0 }

  function paintFrame() {
    stopTick()
    if (!available || life.signal.aborted || document.hidden) return
    const tick = () => {
      const preview = draftSeek ?? pendingSeek
      const delta = snap.phase === 'playing' && preview == null ? Math.min(1, (performance.now() - lastSample) / 1000) : 0
      const sec = Math.max(0, Math.min(snap.duration || Infinity, (preview ?? sampleTime) + delta))
      const pct = snap.duration > 0 ? Math.min(100, Math.round((sec / snap.duration) * 1000) / 10) : 0
      const pctStr = `${pct}%`
      if (pctStr !== lastPct) {
        lastPct = pctStr
        root.style.setProperty('--ncm-progress', pctStr)
        el.ring.setAttribute('stroke-dasharray', `${pct} 100`)
      }
      const wholeSec = Math.floor(sec)
      if (draftSeek == null && wholeSec !== lastSec) {
        lastSec = wholeSec
        el.seek.value = String(wholeSec)
        el.elapsed.textContent = formatClock(sec)
      }
      if (shape !== 'ball') updateLyricsView(sec * 1000)
      if (snap.phase === 'playing' && !reduced() && !document.hidden && !life.signal.aborted && shape !== 'ball') {
        const ms = sec * 1000
        const nextSecMs = 1000 - (ms % 1000) + 12
        const nextRow = lyricsRows[activeLyric + 1]
        const nextLyricMs = nextRow ? Math.max(16, nextRow.time - ms + 8) : Infinity
        const nextStepMs = snap.duration > 0 ? Math.max(80, (snap.duration * 1000) / 400) : 1000
        tickTimer = setTimeout(tick, Math.max(16, Math.min(nextSecMs, nextLyricMs, nextStepMs)))
      }
    }
    tick()
  }

  function renderLyricsList() {
    activeLyric = -1
    lyricButtons = lyricsRows.map((row, i) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = row.interlude ? 'sky-ncm-lyric-row is-interlude' : 'sky-ncm-lyric-row'
      btn.dataset.row = String(i)
      btn.dataset.time = String(row.time)
      btn.tabIndex = i === 0 ? 0 : -1
      if (row.interlude) { btn.innerHTML = '<span class="sky-ncm-ticker-dots" aria-hidden="true"><b></b><b></b><b></b></span>'; btn.setAttribute('aria-label', row.text) }
      else btn.textContent = row.text
      return btn
    })
    el.lyricsList.replaceChildren(...lyricButtons)
    const empty = !lyricsRows.length && Boolean(lyricNote)
    el.lyricsEmpty.hidden = !empty
    el.inst.hidden = !isInst
    el.lyricsNote.textContent = lyricNote
    el.lyrics.hidden = empty
  }

  async function ensureLyrics() {
    if (!snap.id) { lyricsRows = []; isInst = false; lyricNote = t('musicLyricsEmpty'); renderLyricsList(); return }
    if (loadedLyricId === snap.id) return
    loadedLyricId = snap.id
    lyricCtrl?.abort()
    const ctrl = lyricCtrl = new AbortController()
    lyricNote = t('musicLyricsLoading'); isInst = false; lyricsRows = []; renderLyricsList()
    try {
      const enc = encodeURIComponent(snap.id)
      let res = await fetch(`/music/v1/lyrics/${enc}?view=timed`, { signal: ctrl.signal })
      if (res.status === 404 && /^\d+$/.test(snap.id)) res = await fetch(`/music/lyric/${enc}?view=timed`, { signal: ctrl.signal })
      if (!res.ok) throw new Error('lyrics')
      const data = await res.json()
      if (ctrl.signal.aborted) return
      isInst = data?.instrumental === true
      lyricsRows = isInst ? [] : parseTimedLyrics(data, t('musicLyricsInterlude'))
      lyricNote = isInst ? t('musicLyricsInstrumental') : lyricsRows.length ? '' : t('musicLyricsEmpty')
      renderLyricsList(); paintFrame()
    } catch {
      if (ctrl.signal.aborted) return
      loadedLyricId = null; lyricNote = t('musicLyricsError'); renderLyricsList()
    }
  }

  function renderQueue() {
    el.queueEmpty.hidden = queue.length > 0
    const frag = document.createDocumentFragment()
    queue.forEach((song, i) => {
      const btn = document.createElement('button')
      btn.type = 'button'; btn.className = 'sky-ncm-q-item'; btn.dataset.row = String(i)
      btn.tabIndex = i === queueCursor ? 0 : -1; btn.disabled = !snap.canPlayAt
      if (i === snap.index) { btn.setAttribute('aria-current', 'true'); btn.classList.add('is-current') }
      const cov = document.createElement('span')
      cov.className = 'sky-ncm-q-cover'; cov.setAttribute('aria-hidden', 'true'); cov.innerHTML = IC.note
      const src = safeUrl(song.cover)
      if (src) {
        const img = document.createElement('img')
        img.src = src; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer'
        img.addEventListener('error', () => { img.hidden = true }, { once: true })
        cov.append(img)
      }
      if (i === snap.index) { const eq = document.createElement('span'); eq.className = 'sky-ncm-q-eq'; eq.innerHTML = '<b></b><b></b><b></b>'; cov.append(eq) }
      const info = document.createElement('span'); info.className = 'sky-ncm-q-info'
      const nm = document.createElement('span'); nm.className = 'sky-ncm-q-title'; nm.textContent = song.title || t('musicDefaultTitle')
      const ar = document.createElement('span'); ar.className = 'sky-ncm-q-artist'; ar.textContent = song.artist || ''
      info.append(nm, ar); btn.append(cov, info)
      if (i === snap.index && snap.duration > 0) { const len = document.createElement('span'); len.className = 'sky-ncm-q-len'; len.textContent = formatClock(snap.duration); btn.append(len) }
      frag.append(btn)
    })
    el.queueList.replaceChildren(frag)
    el.queueTab.textContent = queue.length ? `${t('musicTabQueue')} (${queue.length})` : t('musicTabQueue')
  }

  function syncQueue() {
    if (!api) return
    queueRev = snap.queueRevision
    try { const list = api.getQueue(); queue = Array.isArray(list) ? list : [] } catch { queue = [] }
    queueCursor = Math.max(0, Math.min(queue.length - 1, snap.index >= 0 ? snap.index : 0))
    renderQueue()
  }

  function setTab(next) {
    tab = next === 'queue' ? 'queue' : 'lyrics'
    root.dataset.tab = tab
    el.lyricsTab.setAttribute('aria-pressed', String(tab === 'lyrics'))
    el.queueTab.setAttribute('aria-pressed', String(tab === 'queue'))
    el.lyricsStage.hidden = tab !== 'lyrics'
    el.queueStage.hidden = tab !== 'queue'
    el.locate.hidden = !(tab === 'queue' && snap.index >= 0)
    setVolOpen(false)
    if (tab === 'queue') { syncQueue(); scrollCenter(el.queueStage, el.queueList.querySelector('[aria-current="true"]')) }
    else if (!browsing) scrollCenter(el.lyrics, lyricButtons[activeLyric])
  }

  function applyShape(next, { focus = false, persist = false } = {}) {
    const prev = shape
    shape = next; root.dataset.shape = shape
    el.ball.inert = shape !== 'ball'; el.capsule.inert = shape !== 'capsule'; el.panel.inert = shape !== 'expanded'
    setVolOpen(false)
    if (persist) writeShape(isDesktop(), shape)
    el.discs.forEach(d => setDiscMotion(d, snap.phase === 'playing'))
    if (shape === 'expanded') {
      const curApi = api
      curApi?.prepare?.().catch(() => { if (!life.signal.aborted && api === curApi && shape === 'expanded') setFeedback(t('musicErrorControls')) })
      syncQueue(); void ensureLyrics(); setTab(tab)
    } else if (shape === 'capsule') void ensureLyrics()
    paintFrame()
    if (focus) {
      if (shape === 'expanded') (tab === 'queue' ? el.queueTab : el.lyricsTab)?.focus({ preventScroll: true })
      else if (shape === 'capsule') q(prev === 'expanded' && opener === 'lyrics' ? '[data-ncm-open="lyrics"]' : '[data-ncm-open="cover"]')?.focus({ preventScroll: true })
      else el.ball?.focus({ preventScroll: true })
    }
  }

  function syncSnapshot(raw) {
    if (!raw || typeof raw !== 'object') { available = false; root.hidden = true; stopTick(); return }
    available = Boolean(raw.showFloating); root.hidden = !available
    if (!available) { stopTick(); if (shape === 'expanded') applyShape(isDesktop() ? 'capsule' : 'ball'); return }

    const tr = raw.track && typeof raw.track === 'object' ? raw.track : {}
    const nextId = String(tr.id || ''), prevPhase = snap.phase, prevIdx = snap.index
    if (nextId !== snap.id) {
      draftSeek = pendingSeek = null; lastPct = ''; lastSec = -1; clearTimeout(seekTimer); failedCover = ''; browsing = false; el.resume.hidden = true
      lyricCtrl?.abort(); loadedLyricId = null; lyricsRows = []; setFeedback('')
    }

    const free = !raw.playingElsewhere
    snap = {
      id: nextId, title: String(tr.title || '').trim(), artist: String(tr.artist || '').trim(), cover: safeUrl(tr.cover),
      phase: String(raw.phase || 'idle'), position: Number.isFinite(+raw.position) ? Math.max(0, +raw.position) : 0,
      duration: Number.isFinite(+raw.duration) && +raw.duration > 0 ? +raw.duration : 0,
      index: Number.isInteger(raw.index) ? raw.index : -1, size: Number.isFinite(+raw.size) ? Math.max(0, +raw.size) : 0,
      trial: raw.trial === true, note: String(raw.note || '').trim(), playingElsewhere: raw.playingElsewhere === true,
      needsUserGesture: raw.needsUserGesture === true, bindingRequired: free && raw.bindingRequired === true,
      canToggle: free && raw.canToggle !== false, canStep: free && raw.canStep === true, canSeek: free && raw.canSeek === true,
      canSetVolume: free && raw.canSetVolume === true, canSetLoopMode: free && raw.canSetLoopMode === true,
      canLike: free && raw.canLike === true, canPlayAt: free && raw.canPlayAt === true,
      volume: Number.isFinite(+raw.volume) ? Math.max(0, Math.min(1, +raw.volume)) : 1,
      loopMode: LOOPS.includes(raw.loopMode) ? raw.loopMode : 'off',
      liked: typeof raw.liked === 'boolean' ? raw.liked : null, queueRevision: raw.queueRevision ?? -1,
    }

    if (!snap.canSeek) draftSeek = null
    if (pendingSeek != null && (!snap.canSeek || snap.phase === 'error' || Math.abs(snap.position - pendingSeek) < 1)) { pendingSeek = null; clearTimeout(seekTimer) }
    if (sampleTime !== snap.position || !lastSample || snap.phase !== 'playing' || (prevPhase !== 'playing' && snap.phase === 'playing')) { sampleTime = snap.position; lastSample = performance.now() }

    const playing = snap.phase === 'playing', title = snap.title || t('musicDefaultTitle'), msg = notice()
    root.dataset.playing = String(playing); root.dataset.phase = snap.phase
    el.title.textContent = title; el.artist.textContent = msg || snap.artist
    el.artist.hidden = snap.bindingRequired; el.bind.hidden = !snap.bindingRequired; el.trial.hidden = !snap.trial
    el.tip.textContent = msg || [snap.title, snap.artist].filter(Boolean).join(' · ') || title
    el.ball.setAttribute('aria-label', [t('musicExpandCapsule'), msg || title].filter(Boolean).join(' · '))

    const pLbl = playLabel()
    for (const ic of el.playIcons) ic.innerHTML = playing ? IC.pause : IC.play
    for (const b of el.toggleBtns) { b.disabled = !snap.canToggle; b.setAttribute('aria-label', pLbl); b.title = pLbl }
    for (const b of el.stepBtns) b.disabled = !snap.canStep

    el.seek.max = String(Math.floor(snap.duration) || 1); el.seek.disabled = !snap.canSeek
    el.total.textContent = snap.duration > 0 ? formatClock(snap.duration) : '—'

    el.mode.hidden = !snap.canSetLoopMode
    if (snap.canSetLoopMode) {
      const ml = modeLabel(snap.loopMode)
      el.mode.innerHTML = IC[snap.loopMode]; el.mode.setAttribute('aria-label', ml); el.mode.title = ml
    }

    el.volWrap.hidden = !snap.canSetVolume
    if (snap.canSetVolume) {
      const vp = Math.round(snap.volume * 100)
      el.volInput.value = String(vp); el.volOut.textContent = `${vp}%`; el.volBtn.innerHTML = vp > 0 ? IC.volOn : IC.volMute
    } else if (volOpen) setVolOpen(false)

    const showLike = snap.liked !== null || snap.canLike
    el.like.hidden = !showLike
    if (showLike) {
      const lk = snap.liked === true
      el.like.disabled = !snap.canLike || likeBusy; el.like.setAttribute('aria-pressed', String(lk))
      el.like.setAttribute('aria-label', t(lk ? 'musicUnlike' : 'musicLike'))
      el.like.innerHTML = lk ? IC.heartFill : IC.heart; el.like.classList.toggle('is-liked', lk)
    }

    el.locate.hidden = !(tab === 'queue' && snap.index >= 0)
    if (prevPhase === 'error' && snap.phase !== 'error') setFeedback('')
    if (snap.phase === 'error') setFeedback(snap.note || t('musicRetry'))

    updateCovers()
    el.discs.forEach(d => setDiscMotion(d, playing))
    if (queueRev !== snap.queueRevision || prevIdx !== snap.index) syncQueue()
    if (shape !== 'ball') void ensureLyrics()
    paintFrame()
  }

  function connect() {
    if (life.signal.aborted) return
    const next = window.NcmThemePlayer?.version === 1 ? window.NcmThemePlayer : null
    if (api === next) return
    unsub?.(); unsub = null; api = next; queueRev = null
    if (!next) return syncSnapshot(null)
    const stop = next.subscribe((s) => { if (!life.signal.aborted && api === next) syncSnapshot(s) })
    if (life.signal.aborted || api !== next) stop?.()
    else unsub = stop
  }

  const seekTo = (sec) => {
    if (!snap.canSeek || !api || !Number.isFinite(sec)) return
    pendingSeek = sec; clearTimeout(seekTimer)
    seekTimer = setTimeout(() => { pendingSeek = null; paintFrame() }, 1200)
    api.seek(sec); paintFrame()
  }

  for (const img of el.covers) img.addEventListener('error', () => { failedCover = snap.cover; appliedCover = null; updateCovers() }, { signal: life.signal })

  root.addEventListener('click', (e) => {
    const tgt = e.target instanceof Element ? e.target : null
    if (!tgt) return
    if (tgt.closest('[data-ncm-ball]')) return applyShape(isDesktop() ? 'capsule' : 'expanded', { focus: true, persist: isDesktop() })
    const openBtn = tgt.closest('[data-ncm-open]')
    if (openBtn) {
      opener = openBtn.dataset.ncmOpen || 'cover'
      if (opener === 'lyrics') { tab = 'lyrics'; browsing = false; el.resume.hidden = true }
      return applyShape('expanded', { focus: true })
    }
    const shapeBtn = tgt.closest('[data-ncm-shape]')
    if (shapeBtn) return applyShape(shapeBtn.dataset.ncmShape, { focus: true, persist: true })
    if (tgt.closest('[data-ncm-collapse]')) return applyShape(isDesktop() ? 'capsule' : 'ball', { focus: true })
    if (tgt.closest('[data-ncm-hall]')) { if (shape === 'expanded') applyShape(isDesktop() ? 'capsule' : 'ball'); return }
    const tabBtn = tgt.closest('[data-ncm-tab]')
    if (tabBtn) return setTab(tabBtn.dataset.ncmTab)
    if (tgt.closest('[data-ncm-locate]')) return scrollCenter(el.queueStage, el.queueList.querySelector('[aria-current="true"]'))
    if (tgt.closest('[data-ncm-resume]')) { browsing = false; el.resume.hidden = true; return scrollCenter(el.lyrics, lyricButtons[activeLyric]) }
    if (tgt.closest('[data-ncm-toggle]')) {
      const c = api?.getSnapshot()
      if (!c || !c.canToggle || c.playingElsewhere) return
      setFeedback('')
      return !c.needsUserGesture && (c.phase === 'playing' || c.phase === 'loading') ? api.toggle() : api.play()
    }
    const stepBtn = tgt.closest('[data-ncm-step]')
    if (stepBtn && snap.canStep && api) return api.step(+stepBtn.dataset.ncmStep)
    if (tgt.closest('[data-ncm-mode]') && snap.canSetLoopMode && api) return api.setLoopMode(LOOPS[(LOOPS.indexOf(snap.loopMode) + 1) % 3])
    if (tgt.closest('[data-ncm-vol-btn]')) return setVolOpen(!volOpen)
    if (tgt.closest('[data-ncm-like]') && snap.canLike && !likeBusy && api) {
      likeBusy = true; el.like.disabled = true
      Promise.resolve(api.setLiked(snap.liked !== true)).catch(() => announce?.(t('actionError'), { visible: true })).finally(() => { likeBusy = false; el.like.disabled = !snap.canLike })
      return
    }
    const lRow = tgt.closest('.sky-ncm-lyric-row[data-time]')
    if (lRow) { browsing = false; el.resume.hidden = true; return seekTo(+lRow.dataset.time / 1000) }
    const qRow = tgt.closest('.sky-ncm-q-item[data-row]')
    if (qRow && snap.canPlayAt && api) api.playAt(+qRow.dataset.row)
  }, { signal: life.signal })

  el.seek.addEventListener('input', () => { if (snap.canSeek) { draftSeek = +el.seek.value; el.elapsed.textContent = formatClock(draftSeek); paintFrame() } }, { signal: life.signal })
  el.seek.addEventListener('change', () => { const v = +el.seek.value; draftSeek = null; seekTo(v) }, { signal: life.signal })
  el.volInput.addEventListener('input', () => { const p = +el.volInput.value; el.volOut.textContent = `${p}%`; if (snap.canSetVolume && api) api.setVolume(p / 100) }, { signal: life.signal })

  const markBrowse = () => { if (shape === 'expanded' && tab === 'lyrics' && lyricsRows.length && !browsing) { browsing = true; el.resume.hidden = false } }
  el.lyrics.addEventListener('wheel', markBrowse, { passive: true, signal: life.signal })
  el.lyrics.addEventListener('touchmove', markBrowse, { passive: true, signal: life.signal })

  const rowKeys = (box) => (e) => {
    const row = e.target instanceof Element ? e.target.closest('button[data-row]') : null
    if (!row || e.altKey || e.metaKey || e.ctrlKey) return
    const btns = box.querySelectorAll('button[data-row]')
    const cur = +row.dataset.row, map = { ArrowUp: cur - 1, ArrowDown: cur + 1, Home: 0, End: btns.length - 1 }
    if (!btns.length || !Object.hasOwn(map, e.key)) return
    e.preventDefault()
    const i = Math.max(0, Math.min(btns.length - 1, map[e.key]))
    btns.forEach((b, k) => { b.tabIndex = k === i ? 0 : -1 })
    btns[i].focus({ preventScroll: true }); btns[i].scrollIntoView?.({ block: 'nearest' })
  }
  el.lyricsList.addEventListener('keydown', rowKeys(el.lyricsList), { signal: life.signal })
  el.queueList.addEventListener('keydown', rowKeys(el.queueList), { signal: life.signal })

  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    if (volOpen) { e.preventDefault(); e.stopPropagation(); setVolOpen(false); el.volBtn.focus({ preventScroll: true }) }
    else if (shape === 'expanded') { e.preventDefault(); e.stopPropagation(); applyShape(isDesktop() ? 'capsule' : 'ball', { focus: true }) }
  }, { signal: life.signal })

  document.addEventListener('pointerdown', (e) => {
    if (shape !== 'expanded' && !volOpen) return
    const tgt = e.target instanceof Element ? e.target : null
    if (!tgt) return
    if (volOpen && !el.volWrap.contains(tgt)) setVolOpen(false)
    if (shape === 'expanded' && !root.contains(tgt) && !tgt.closest('[data-ncm-player-controls], dialog[data-ncm-folia-view]')) applyShape(isDesktop() ? 'capsule' : 'ball')
  }, { signal: life.signal })

  window.addEventListener('ncm:theme-player-ready', connect, { signal: life.signal })
  window.addEventListener('pageshow', connect, { signal: life.signal })
  document.addEventListener('swup:page:view', connect, { signal: life.signal })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { connect(); paintFrame() } else stopTick() }, { signal: life.signal })
  desktopQ.addEventListener?.('change', () => { if (shape !== 'expanded') applyShape(readShape(isDesktop())) }, { signal: life.signal })
  motionQ.addEventListener?.('change', () => { discStates.clear(); el.discs.forEach(d => setDiscMotion(d, snap.phase === 'playing')); paintFrame() }, { signal: life.signal })

  applyShape(shape)
  connect()

  return {
    destroy() {
      life.abort(); lyricCtrl?.abort(); clearTimeout(seekTimer); stopTick()
      discAnims.forEach(a => a.cancel()); discAnims.clear()
      unsub?.(); unsub = null; api = null
      delete root.dataset.skyNcmMounted; root.hidden = true; root.innerHTML = ''
    },
  }
}
