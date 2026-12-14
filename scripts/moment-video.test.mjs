import assert from 'node:assert/strict'
import test from 'node:test'
import { initialiseMomentVideos, disposeMomentVideos } from '../src/js/moment-video.js'

function videoFixture(t) {
  const badge = {
    hidden: true,
    textContent: '',
    removeAttribute(name) {
      if (name === 'datetime') delete this.dateTime
    },
  }
  const link = { querySelector: selector => selector === '[data-video-duration]' ? badge : null }
  const video = Object.assign(new EventTarget(), {
    dataset: {},
    duration: NaN,
    readyState: 0,
    preload: 'none',
    closest: selector => selector === '[data-open-moment]' ? link : null,
    matches: selector => selector === 'video[data-moment-card-video]',
  })
  globalThis.window = {}
  globalThis.HTMLMediaElement = { HAVE_METADATA: 1 }
  t.after(() => {
    disposeMomentVideos(video)
    delete globalThis.window
    delete globalThis.HTMLMediaElement
  })
  return { video, badge }
}

test('未知时长不显示数字，迟到的有限时长可补齐，失效后清除', t => {
  const { video, badge } = videoFixture(t)
  initialiseMomentVideos(video)
  video.dispatchEvent(new Event('loadedmetadata'))
  assert.equal(badge.hidden, true)
  for (const [seconds, text] of [[0, ''], [Infinity, ''], [5, '0:05'], [60, '1:00'], [3723, '1:02:03'], [NaN, '']]) {
    video.duration = seconds
    video.dispatchEvent(new Event('durationchange'))
    assert.equal(badge.textContent, text)
    assert.equal(badge.hidden, !text)
    assert.equal(badge.dateTime, text ? `PT${seconds}S` : undefined)
  }
})

test('缓存视频首帧显示时长，离开后不再写入，再挂载时读取最新值', t => {
  const { video, badge } = videoFixture(t)
  video.readyState = 1
  video.duration = 119.9
  initialiseMomentVideos(video)
  assert.equal(badge.textContent, '2:00')
  disposeMomentVideos(video)
  video.duration = 2
  video.dispatchEvent(new Event('durationchange'))
  assert.equal(badge.textContent, '2:00')
  initialiseMomentVideos(video)
  assert.equal(badge.textContent, '0:02')
})
