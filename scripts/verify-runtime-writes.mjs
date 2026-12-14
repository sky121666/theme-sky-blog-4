import { isolatedSite } from './lib/runtime-site.mjs'

const baseUrl = isolatedSite(process.env.SKYBLOG4_BASE_URL || process.argv[2])
const writeGuard = process.env.SKYBLOG4_ALLOW_WRITES
const momentName = 'skyblog4-e2e-text'
const commentName = 'skyblog4-e2e-comment'

if (!['127.0.0.1', 'localhost'].includes(baseUrl.hostname)) {
  throw new Error('写入门禁仅允许 localhost 或 127.0.0.1')
}
if (writeGuard !== 'isolated-e2e') {
  throw new Error('缺少 SKYBLOG4_ALLOW_WRITES=isolated-e2e，拒绝执行写入门禁')
}

async function request(path, options = {}) {
  return fetch(new URL(path, baseUrl), {
    ...options,
    headers: {
      Accept: 'application/json',
      ...options.headers,
    },
    signal: AbortSignal.timeout(10000),
  })
}

async function momentUpvotes() {
  const response = await request(`/moments/${momentName}`, { headers: { Accept: 'text/html' } })
  const html = await response.text()
  const count = Number(html.match(/data-upvote-count="(\d+)"/)?.[1])
  if (!response.ok || !Number.isFinite(count)) throw new Error(`读取瞬间点赞失败：HTTP ${response.status}`)
  return count
}

async function commentState() {
  const query = new URLSearchParams({
    group: 'moment.halo.run',
    kind: 'Moment',
    name: momentName,
    page: '1',
    size: '20',
    version: 'v1alpha1',
  })
  const response = await request(`/apis/api.halo.run/v1alpha1/comments?${query}`)
  const body = await response.json()
  const comment = body.items?.find((item) => item.metadata?.name === commentName)
  if (!response.ok || !comment) throw new Error(`读取评论样本失败：HTTP ${response.status}`)
  return {
    replyCount: Number(comment.status?.visibleReplyCount || 0),
    upvote: Number(comment.stats?.upvote || 0),
  }
}

async function upvote(group, plural, name) {
  const response = await request('/apis/api.halo.run/v1alpha1/trackers/upvote', {
    body: JSON.stringify({ group, name, plural }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })
  if (!response.ok) throw new Error(`点赞 ${group}/${plural}/${name} 失败：HTTP ${response.status}`)
}

async function waitFor(read, predicate) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const value = await read()
    if (predicate(value)) return value
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('等待 Halo 计数刷新超时')
}

const momentBefore = await momentUpvotes()
const commentBefore = await commentState()
if (commentBefore.replyCount < 1) throw new Error('回复样本未出现在公开评论接口')

await upvote('moment.halo.run', 'moments', momentName)
await upvote('content.halo.run', 'comments', commentName)

const momentAfter = await waitFor(momentUpvotes, (count) => count > momentBefore)
const commentAfter = await waitFor(commentState, (state) => state.upvote > commentBefore.upvote)

console.log(`PASS 瞬间点赞持久化：${momentBefore} -> ${momentAfter}`)
console.log(`PASS 评论点赞持久化：${commentBefore.upvote} -> ${commentAfter.upvote}`)
console.log(`PASS 评论回复公开可见：${commentAfter.replyCount}`)
