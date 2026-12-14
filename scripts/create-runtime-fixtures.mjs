import { readFileSync } from 'node:fs'
import { isolatedSite } from './lib/runtime-site.mjs'

const baseUrl = isolatedSite(process.env.SKYBLOG4_BASE_URL || process.argv[2])
const mediaBaseUrl = new URL(process.env.SKYBLOG4_MEDIA_BASE_URL || process.argv[3] || 'http://127.0.0.1:18093/')
const cookieFile = process.env.SKYBLOG4_COOKIE_FILE
const owner = process.env.SKYBLOG4_FIXTURE_OWNER || 'skytest'
const writeGuard = process.env.SKYBLOG4_ALLOW_WRITES
const localHosts = new Set(['127.0.0.1', 'localhost'])

if (!localHosts.has(baseUrl.hostname)) throw new Error('测试样本仅允许写入 localhost 或 127.0.0.1')
if (writeGuard !== 'isolated-e2e') throw new Error('缺少 SKYBLOG4_ALLOW_WRITES=isolated-e2e，拒绝创建测试样本')
if (!cookieFile) throw new Error('缺少 SKYBLOG4_COOKIE_FILE，必须指向已登录 Halo 的 Netscape Cookie 文件')

function readCookies(path) {
  const entries = readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line && (!line.startsWith('#') || line.startsWith('#HttpOnly_')))
    .map((line) => line.split('\t'))
    .filter((parts) => parts.length >= 7)
    .map((parts) => ({ name: parts[5], value: parts[6] }))
  return {
    header: entries.map(({ name, value }) => `${name}=${value}`).join('; '),
    xsrf: entries.find(({ name }) => name === 'XSRF-TOKEN')?.value || '',
  }
}

const cookies = readCookies(cookieFile)
if (!cookies.header || !cookies.xsrf) throw new Error('Cookie 文件缺少登录会话或 XSRF-TOKEN')

function media(path) {
  return new URL(path, mediaBaseUrl).href
}

function fixture(name, { raw, html, medium = [], tags = [], fixtureOwner = owner }) {
  const releaseTime = new Date().toISOString()
  return {
    apiVersion: 'moment.halo.run/v1alpha1',
    kind: 'Moment',
    metadata: { name },
    spec: {
      approved: true,
      approvedTime: releaseTime,
      content: { raw, html, medium },
      owner: fixtureOwner,
      releaseTime,
      tags,
      visible: 'PUBLIC',
    },
  }
}

const galleryMedium = Array.from({ length: 12 }, (_, index) => ({
  originType: 'image/jpeg',
  type: 'PHOTO',
  url: `${media(['photo-tall.jpg', 'photo-wide.jpg', 'photo-square.jpg'][index % 3])}?slide=${index + 1}`,
}))

const fixtures = [
  fixture('skyblog4-e2e-gallery', {
    raw: '十二图图集，验证瀑布流比例、详情切换和高数量分页。',
    html: '<p>十二图图集，验证瀑布流比例、详情切换和高数量分页。</p>',
    medium: galleryMedium,
    tags: ['图集', '布局'],
  }),
  fixture('skyblog4-e2e-video', {
    raw: '视频瞬间，验证封面、徽标和详情播放控件。',
    html: '<p>视频瞬间，验证封面、徽标和详情播放控件。</p>',
    medium: [{ originType: 'video/mp4', type: 'VIDEO', url: media('moment-video.mp4') }],
    tags: ['视频'],
  }),
  fixture('skyblog4-e2e-audio', {
    raw: '音频瞬间，验证无图片卡片和详情播放器。',
    html: '<p>音频瞬间，验证无图片卡片和详情播放器。</p>',
    medium: [{ originType: 'audio/mpeg', type: 'AUDIO', url: media('moment-audio.mp3') }],
    tags: ['音频'],
  }),
  fixture('skyblog4-e2e-post', {
    raw: '文章引用瞬间，验证 POST 媒体入口。',
    html: '<p>文章引用瞬间，验证 POST 媒体入口。</p>',
    medium: [{ originType: 'Post', type: 'POST', url: new URL('/archives', baseUrl).href }],
    tags: ['文章'],
  }),
  fixture('skyblog4-e2e-text', {
    raw: '纯文本瞬间：没有图片时也要保持自然、紧凑的卡片高度。',
    html: '<p>纯文本瞬间：没有图片时也要保持自然、紧凑的卡片高度。</p>',
    tags: ['纯文本'],
  }),
  fixture('skyblog4-e2e-missing-author', {
    raw: '缺失作者边界：应显示匿名占位，并保持详情、评论和统计可用。',
    html: '<p>缺失作者边界：应显示匿名占位，并保持详情、评论和统计可用。</p>',
    medium: [{ originType: 'image/jpeg', type: 'PHOTO', url: media('photo-square.jpg') }],
    tags: ['边界'],
    fixtureOwner: 'skyblog4-missing-user',
  }),
]

async function request(path, options = {}) {
  return fetch(new URL(path, baseUrl), {
    ...options,
    headers: {
      Accept: 'application/json',
      Cookie: cookies.header,
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': cookies.xsrf,
      ...options.headers,
    },
    signal: AbortSignal.timeout(15000),
  })
}

let created = 0
let existing = 0

async function ensureResource(path, item) {
  const name = item.metadata.name
  const current = await request(`${path}/${name}`)
  if (current.ok) {
    existing += 1
    console.log(`SKIP ${name}`)
    return
  }
  if (current.status !== 404) throw new Error(`读取 ${name} 失败：HTTP ${current.status}`)

  const response = await request(path, {
    body: JSON.stringify(item),
    method: 'POST',
  })
  if (!response.ok) throw new Error(`创建 ${name} 失败：HTTP ${response.status} ${await response.text()}`)
  created += 1
  console.log(`CREATE ${name}`)
}

for (const item of fixtures) await ensureResource('/apis/moment.halo.run/v1alpha1/moments', item)

const commentTime = new Date().toISOString()
const comment = {
  apiVersion: 'content.halo.run/v1alpha1',
  kind: 'Comment',
  metadata: { name: 'skyblog4-e2e-comment' },
  spec: {
    allowNotification: false,
    approved: true,
    approvedTime: commentTime,
    content: '<p>评论写入自动验证</p>',
    creationTime: commentTime,
    hidden: false,
    owner: { annotations: {}, displayName: 'Sky E2E', kind: 'User', name: owner },
    priority: 0,
    raw: '评论写入自动验证',
    subjectRef: {
      group: 'moment.halo.run',
      kind: 'Moment',
      name: 'skyblog4-e2e-text',
      version: 'v1alpha1',
    },
    top: false,
  },
}

const reply = {
  apiVersion: 'content.halo.run/v1alpha1',
  kind: 'Reply',
  metadata: { name: 'skyblog4-e2e-reply' },
  spec: {
    allowNotification: false,
    approved: true,
    approvedTime: commentTime,
    commentName: comment.metadata.name,
    content: '<p>回复写入自动验证</p>',
    creationTime: commentTime,
    hidden: false,
    owner: { annotations: {}, displayName: 'Sky E2E', kind: 'User', name: owner },
    priority: 0,
    raw: '回复写入自动验证',
    top: false,
  },
}

await ensureResource('/apis/content.halo.run/v1alpha1/comments', comment)
await ensureResource('/apis/content.halo.run/v1alpha1/replies', reply)

console.log(`运行态样本就绪：新建 ${created}，已存在 ${existing}，共 ${fixtures.length + 2}`)
