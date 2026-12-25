import '../css/pages/profile.css'
import { initialiseAlbum } from './profile-album.js'

const states = new WeakMap()

function disposeProfile(scope = document) {
  const state = states.get(scope)
  if (!state) return
  state.controller.abort()
  if (state.measureFrame) cancelAnimationFrame(state.measureFrame)
  state.observer?.disconnect()
  state.io?.disconnect()
  state.chip?.remove()
  states.delete(scope)
}

// 作者资料可以跨文章页保留，每条历史记录仍独立保存页签、筛选和简介。
export function restoreProfile(scope, saved) {
  const state = states.get(scope)
  if (!state) return
  scope.querySelector('.profile-body')?.classList.remove('has-switched')
  for (const radio of scope.querySelectorAll('.profile-radio')) {
    if (radio.id === saved.authorTab || radio.id === (saved.profileMedia || 'profile-filter-all')) radio.checked = true
  }
  if (state.open !== !!saved.profileBio) {
    state.open = !!saved.profileBio
    state.measure?.()
  }
  return true
}

function initialiseProfile(scope, runtime) {
  if (!scope) return
  disposeProfile(scope)
  const heading = scope.querySelector('.profile-header')
  if (!heading) return
  const controller = new AbortController()
  const state = { controller, open: false, width: 0 }
  states.set(scope, state)

  // 初次访问和历史恢复直接呈现最终位置，只为主动切换的页签播放方向动画。
  const body = scope.querySelector('.profile-body')
  body?.addEventListener('change', event => {
    const radio = event.target
    if (!radio.checked || !radio.matches('.profile-radio')) return
    const tab = radio.name === 'profile-tab'
    if (tab) body.classList.add('has-switched')
    if (history.state?.route === location.href) {
      history.replaceState({ ...history.state, [tab ? 'authorTab' : 'profileMedia']: radio.id }, '')
    }
  }, { signal: controller.signal })

  const saved = history.state
  // 分包到达前原生单选框已经可用。首次访问没有保存状态时，保留读者刚选的筛选。
  if (saved?.route === location.href && (saved.authorTab || saved.profileMedia || saved.profileBio)) restoreProfile(scope, saved)
  const bio = scope.querySelector('.profile-bio')
  const toggle = scope.querySelector('.profile-bio-toggle')
  if (bio && toggle) {
    const wrap = bio.parentElement
    const expand = toggle.dataset.expand || '展开'
    const collapse = toggle.dataset.collapse || '收起'
    // 只在同一条历史记录还原开关，首次测量前就展开，避免高度变化和展开动画重播。
    const measure = () => {
      bio.classList.remove('profile-bio--clamp', 'profile-bio--open')
      const full = bio.scrollHeight
      const line = parseFloat(getComputedStyle(bio).lineHeight) || 20
      wrap.style.setProperty('--bio-clamp-h', `${line * 3}px`)
      wrap.style.setProperty('--bio-full', `${full}px`)
      state.width = wrap.clientWidth
      const truncated = full > line * 3 + 1
      if (!truncated && document.activeElement === toggle) {
        bio.setAttribute('tabindex', '-1')
        bio.focus({ preventScroll: true })
      }
      toggle.hidden = !truncated
      if (truncated) {
        bio.classList.add('profile-bio--clamp')
        if (state.open) bio.classList.add('profile-bio--open')
      } else {
        state.open = false
      }
      toggle.textContent = state.open ? collapse : expand
      toggle.setAttribute('aria-expanded', String(state.open))
    }
    state.measure = measure
    measure()
    toggle.addEventListener('click', () => {
      state.open = !state.open
      bio.classList.toggle('profile-bio--open', state.open)
      toggle.textContent = state.open ? collapse : expand
      toggle.setAttribute('aria-expanded', String(state.open))
      if (history.state?.route === location.href) history.replaceState({ ...history.state, profileBio: state.open }, '')
    }, { signal: controller.signal })
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        if (state.measureFrame || Math.abs(wrap.clientWidth - state.width) < 1) return
        // 重测会改变观察对象自身的高度，留到下一帧，避免在 WebKit 中触发尺寸观察回环。
        state.measureFrame = requestAnimationFrame(() => {
          state.measureFrame = 0
          measure()
        })
      })
      observer.observe(wrap)
      state.observer = observer
    }
  }

  // 资料头滚过顶栏后在品牌旁复用顶栏空间保留作者标识；回顶或离页即还原。
  const appHeader = document.querySelector('.app-header')
  const name = heading.querySelector('.profile-name')
  const brand = appHeader?.querySelector('.mobile-brand-link')
  if (name && brand && 'IntersectionObserver' in window) {
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.className = 'profile-identity'
    chip.textContent = name.textContent.trim()
    brand.after(chip)
    state.chip = chip

    const headerHeight = () => appHeader.getBoundingClientRect().height || 56
    chip.addEventListener('click', () => {
      name.setAttribute('tabindex', '-1')
      name.focus({ preventScroll: true })
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
      scrollTo({
        top: Math.max(0, heading.getBoundingClientRect().top + scrollY - headerHeight() - 8),
        behavior: reduce ? 'instant' : 'smooth',
      })
    }, { signal: controller.signal })

    const io = new IntersectionObserver(([entry]) => {
      chip.classList.toggle('is-visible', !entry.isIntersecting && entry.boundingClientRect.top < 0)
    }, { rootMargin: `-${headerHeight()}px 0px 0px` })
    io.observe(heading)
    state.io = io
  }
  return initialiseAlbum(body, controller.signal, runtime)
}

export { initialiseProfile, disposeProfile }
