import { prepareCardCover } from './card-cover.js'

function formatDuration(total) {
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  const pad = (value) => String(value).padStart(2, '0')
  return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`
}

const observedVideos = new Set()
let videoObserver = null

function getVideoObserver() {
  if (!('IntersectionObserver' in window)) return null
  videoObserver ||= new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return
      const video = entry.target
      if (video.preload === 'none') video.preload = 'metadata'
      observer.unobserve(video)
      observedVideos.delete(video)
    })
  }, { rootMargin: '360px 0px' })
  return videoObserver
}

function updateDuration(video) {
  const badge = video.closest('[data-open-moment]')?.querySelector('[data-video-duration]')
  if (!badge) return
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    badge.hidden = true
    badge.textContent = ''
    badge.removeAttribute('datetime')
    return
  }
  const seconds = Math.max(1, Math.round(video.duration))
  badge.textContent = formatDuration(seconds)
  badge.hidden = false
  badge.dateTime = `PT${seconds}S`
}

function onMetadata({ currentTarget: video, type }) {
  if (type === 'loadedmetadata') prepareCardCover(video)
  updateDuration(video)
}

function cardVideos(scope) {
  const selector = 'video[data-moment-card-video]'
  return [
    ...(scope.matches?.(selector) ? [scope] : []),
    ...(scope.querySelectorAll?.(selector) || []),
  ]
}

export function initialiseMomentVideos(scope = document) {
  const observer = getVideoObserver()

  cardVideos(scope).forEach((video) => {
    if (video.dataset.momentVideoReady === 'true') return
    video.dataset.momentVideoReady = 'true'
    video.addEventListener('loadedmetadata', onMetadata)
    video.addEventListener('durationchange', onMetadata)
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
      prepareCardCover(video)
      updateDuration(video)
    }
    if (observer) {
      observedVideos.add(video)
      observer.observe(video)
    }
    else if (video.preload === 'none') video.preload = 'metadata'
  })
}

export function disposeMomentVideos(scope = document) {
  cardVideos(scope).forEach((video) => {
    if (observedVideos.has(video)) {
      videoObserver?.unobserve(video)
      observedVideos.delete(video)
    }
    video.removeEventListener('loadedmetadata', onMetadata)
    video.removeEventListener('durationchange', onMetadata)
    delete video.dataset.momentVideoReady
  })

  if (!observedVideos.size) {
    videoObserver?.disconnect()
    videoObserver = null
  }
}
