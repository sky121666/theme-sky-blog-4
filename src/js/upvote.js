import { translate, formatMessage } from './messages.js'

const upvoteEndpoint = '/apis/api.halo.run/v1alpha1/trackers/upvote'
const boundButtons = new WeakSet()
const pendingSubjects = new Set()
const sessionLikedSubjects = new Set()
const sessionCounts = new Map()

function subjectFromButton(button) {
  const group = button.dataset.upvoteGroup || ''
  const plural = button.dataset.upvotePlural || ''
  const name = button.dataset.upvoteName || ''
  return {
    group,
    plural,
    name,
    key: `${group}:${plural}:${name}`,
  }
}

function storageKey(subject) {
  if (subject.group === 'content.halo.run' && subject.plural === 'posts') {
    return 'halo.upvoted.post.names'
  }
  if (subject.group === 'moment.halo.run' && subject.plural === 'moments') {
    return 'halo.upvoted.moment.names'
  }
  return `halo.upvoted.${subject.group}.${subject.plural}.names`
}

function readStoredNames(subject) {
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey(subject)) || '[]')
    return Array.isArray(value) ? value.filter((name) => typeof name === 'string') : []
  } catch {
    return []
  }
}

function subjectIsLiked(subject) {
  return sessionLikedSubjects.has(subject.key) || readStoredNames(subject).includes(subject.name)
}

function persistLikedSubject(subject) {
  sessionLikedSubjects.add(subject.key)
  try {
    const names = readStoredNames(subject)
    if (!names.includes(subject.name)) names.push(subject.name)
    window.localStorage.setItem(storageKey(subject), JSON.stringify(names.slice(-500)))
  } catch {
    // 服务端已接受点赞时，本地存储失败不能反向标记为请求失败。
  }
}

function countFromButton(button) {
  const value = Number.parseInt(button.dataset.upvoteCount || '0', 10)
  return Number.isFinite(value) && value >= 0 ? value : 0
}

function matchingButtons(subject) {
  return [...document.querySelectorAll('[data-upvote]')]
    .filter((button) => subjectFromButton(button).key === subject.key)
}

function renderButton(button, { count, liked, pending }) {
  button.dataset.upvoteCount = String(count)
  button.dataset.upvotePending = String(pending)
  button.classList.toggle('is-upvoted', liked)
  button.classList.toggle('is-pending', pending)
  button.setAttribute('aria-pressed', String(liked))
  button.toggleAttribute('disabled', pending)
  if (pending) button.setAttribute('aria-busy', 'true')
  else button.removeAttribute('aria-busy')

  const counter = button.querySelector('[data-upvote-count]')
  if (counter) counter.textContent = String(count)
  const label = formatMessage(
    liked
      ? translate('upvoteLikedCount', '已点赞，当前 {0} 个赞')
      : translate('upvoteLikeCount', '点赞，当前 {0} 个赞'),
    { 0: count },
  )
  button.setAttribute('aria-label', label)
  button.title = label
}

function renderSubject(subject, { count, liked, pending }) {
  sessionCounts.set(subject.key, count)
  matchingButtons(subject).forEach((button) => renderButton(button, { count, liked, pending }))
}

function notify(message, visible = true) {
  window.dispatchEvent(new CustomEvent('skyblog4:notice', {
    detail: { message, visible },
  }))
}

// 只在点赞成功后对被点击的这一枚心播放一次收放，动画结束即清理，不重复。
function burst(button) {
  const heart = button.querySelector('svg')
  if (!heart || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  heart.classList.add('is-bursting')
  heart.addEventListener('animationend', () => heart.classList.remove('is-bursting'), { once: true })
}

async function upvote(button) {
  const subject = subjectFromButton(button)
  if (!subject.group || !subject.plural || !subject.name || pendingSubjects.has(subject.key)) return

  const liked = subjectIsLiked(subject)
  const count = Math.max(countFromButton(button), sessionCounts.get(subject.key) || 0)
  if (liked) {
    renderSubject(subject, { count, liked: true, pending: false })
    notify(translate('upvoteAlready', '已经点过赞了'))
    return
  }

  pendingSubjects.add(subject.key)
  renderSubject(subject, { count, liked: false, pending: true })

  try {
    const response = await fetch(upvoteEndpoint, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        group: subject.group,
        plural: subject.plural,
        name: subject.name,
      }),
    })
    if (!response.ok) throw new Error(`Upvote failed with status ${response.status}`)

    persistLikedSubject(subject)
    renderSubject(subject, { count: count + 1, liked: true, pending: false })
    burst(button)
    notify(translate('upvoteSuccess', '点赞成功'), false)
  } catch (error) {
    console.error(error)
    renderSubject(subject, { count, liked: false, pending: false })
    notify(translate('upvoteError', '点赞失败，请稍后重试'))
  } finally {
    pendingSubjects.delete(subject.key)
  }
}

export function initialiseUpvotes(scope = document) {
  const nestedButtons = scope.querySelectorAll ? [...scope.querySelectorAll('[data-upvote]')] : []
  const buttons = [
    ...(scope.matches?.('[data-upvote]') ? [scope] : []),
    ...nestedButtons,
  ]

  buttons.forEach((button) => {
    const subject = subjectFromButton(button)
    if (!subject.group || !subject.plural || !subject.name) return
    const count = Math.max(countFromButton(button), sessionCounts.get(subject.key) || 0)
    renderButton(button, {
      count,
      liked: subjectIsLiked(subject),
      pending: pendingSubjects.has(subject.key),
    })
    if (boundButtons.has(button)) return
    boundButtons.add(button)
    button.addEventListener('click', () => upvote(button))
  })
}
