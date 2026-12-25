import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { localPreview, pageUrl } from './lib/runtime-site.mjs'

const root = process.cwd()
const baseUrl = new URL(process.env.SKYBLOG4_BASE_URL || process.argv[2] || localPreview)
const checks = []
const coverage = new Set()
const expectFixtures = process.env.SKYBLOG4_EXPECT_FIXTURES === '1'

function check(label, condition, detail = '') {
  checks.push({ label, passed: Boolean(condition), detail })
}

async function request(path, options = {}) {
  const accept = options.accept || 'text/html'
  const url = accept === 'text/html' ? pageUrl(path, baseUrl) : new URL(path, baseUrl)
  // Halo 的预览 HTML 缓存可能仍引用上次构建。要求重新验证，资源仍逐个比对 SHA-256。
  const headers = { Accept: accept }
  if (accept === 'text/html' && baseUrl.searchParams.has('preview-theme')) headers['Cache-Control'] = 'no-cache'
  const response = await fetch(url, {
    headers,
    redirect: options.redirect || 'follow',
    signal: AbortSignal.timeout(10000),
  })
  return { response, body: await response.text(), url }
}

function momentUrls(html) {
  return [...html.matchAll(/<a\b[^>]*\bhref="([^"]*\/moments\/[^"]+)"[^>]*>/g)]
    .filter(([anchor]) => /\bdata-open-moment\b/.test(anchor))
    .map((match) => pageUrl(match[1].replaceAll('&amp;', '&'), baseUrl))
    .filter(url => url.origin === baseUrl.origin && /^\/moments\/[^/]+$/.test(url.pathname))
    .map(url => url.href)
    .filter((url, index, values) => values.indexOf(url) === index)
}

function momentCardStats(html) {
  return [...html.matchAll(/<article\b([^>]*)>/g)]
    .map((match) => match[1])
    .filter((attributes) => /\bdata-moment-card(?:\s|=|$)/.test(attributes))
    .map((attributes) => {
      const href = attributes.match(/\bdata-moment-url="([^"]+)"/)?.[1] || ''
      const count = Number(attributes.match(/\bdata-comment-count="(\d+)"/)?.[1])
      const name = href.match(/\/moments\/([^/?#]+)/)?.[1] || ''
      return { count, name }
    })
    .filter(({ count, name }) => name && Number.isFinite(count))
}

async function verifyLiveAsset(asset) {
  const url = new URL(asset, baseUrl)
  const name = basename(url.pathname)
  const label = `真页资源内容与本地 SHA-256 一致：${name}`
  try {
    if (url.origin !== baseUrl.origin || url.username || url.password) {
      throw new Error('主题主资源必须同源且不含凭据')
    }
    const local = readFileSync(join(root, 'templates', 'assets', name))
    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
    const contentType = response.headers.get('content-type') || ''
    const expectedType = name.endsWith('.css') ? /^text\/css\b/i : /^(?:text|application)\/(?:javascript|ecmascript)\b/i
    if (!expectedType.test(contentType)) throw new Error(`资源类型错误：${contentType || '未提供'}`)
    const remote = Buffer.from(await response.arrayBuffer())
    const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
    const expected = digest(local)
    const actual = digest(remote)
    check(label, actual === expected, actual === expected ? actual : `本地 ${expected}，真页 ${actual}`)
  } catch (error) {
    check(label, false, error instanceof Error ? error.message : String(error))
  }
}

try {
  const home = await request('/')
  check('首页返回 HTML 200', home.response.status === 200 && /text\/html/i.test(home.response.headers.get('content-type') || ''), `${home.response.status}`)
  const htmlTag = home.body.match(/<html\b[^>]*>/i)?.[0] || ''
  for (const attribute of ['data-sidebar-density', 'data-feed-density']) {
    const value = htmlTag.match(new RegExp(`\\s${attribute}="([^"]*)"`))?.[1] ?? ''
    check(`首页 ${attribute} 使用合法密度`, /^(balanced|compact)$/.test(value), value || '缺失或为空')
  }
  check('首页包含主题主区域', home.body.includes('id="page-root"'))
  const aiResource = home.body.match(/[^"'\s<>]*(?:ai-assistant|rag-ui)[^"'\s<>]*/i)?.[0] || ''
  check('首页不加载 AI 助手资源', !aiResource, aiResource)

  const liveAssets = [...new Set([...home.body.matchAll(/(?:src|href)="([^"]*\/themes\/theme-sky-blog-4\/assets\/main-[^"?#/]+\.(?:js|css)(?:[?#][^"]*)?)"/g)]
    .map((match) => match[1].replaceAll('&amp;', '&')))]
  const assetPaths = liveAssets.map((asset) => new URL(asset, baseUrl).pathname)
  check('真页主资源同时包含 JS 与 CSS', assetPaths.some((path) => path.endsWith('.js')) && assetPaths.some((path) => path.endsWith('.css')), liveAssets.join(', '))
  await Promise.all(liveAssets.map(verifyLiveAsset))
  const scripts = liveAssets.filter((asset) => new URL(asset, baseUrl).pathname.endsWith('.js'))
  for (const script of scripts) {
    const local = join(root, 'templates', 'assets', basename(new URL(script, baseUrl).pathname))
    if (!existsSync(local)) continue
    const chunks = new Set(readFileSync(local, 'utf8').match(/(?:navigation|utilities|regions|profile|feed|detail)-[\w-]+\.(?:js|css)/g))
    await Promise.all([...chunks].map((chunk) => verifyLiveAsset(new URL(chunk, new URL(script, baseUrl)))))
  }

  for (const path of ['/moments', '/archives']) {
    const page = await request(path)
    check(`${path} 返回完整 HTML 200`, page.response.status === 200 && page.body.includes('id="page-root"'), `${page.response.status}`)
  }

  const tagMatch = home.body.match(/href="([^"#]*\/moments\?tag=[^"]+)"/)
  if (tagMatch) {
    const tagUrl = tagMatch[1].replaceAll('&amp;', '&')
    const tagPage = await request(tagUrl)
    check('瞬间标签筛选路由返回 200', tagPage.response.status === 200 && tagPage.body.includes('data-moment-card'), tagUrl)
  } else {
    check('瞬间标签筛选路由可取样', false, '首页没有可用标签样本')
  }

  const oldRss = await request('/moments/rss.xml', { redirect: 'manual', accept: '*/*' })
  const rssLocation = oldRss.response.headers.get('location') || ''
  check('旧 Moments RSS 路由重定向', [301, 302, 307, 308].includes(oldRss.response.status) && rssLocation.includes('/feed/moments/rss.xml'), `${oldRss.response.status} ${rssLocation}`)
  const rss = await request(rssLocation || '/feed/moments/rss.xml', { accept: '*/*' })
  const rssItems = (rss.body.match(/<item(?:\s|>)/g) || []).length
  check('Moments RSS 返回有效内容', rss.response.status === 200 && /<rss(?:\s|>)/.test(rss.body) && rssItems > 0, `${rss.response.status}, ${rssItems} items`)

  const details = momentUrls(home.body)
  check('首页提供可直达的瞬间链接', details.length > 0, `${details.length}`)
  const cardStats = momentCardStats(home.body).slice(0, 6)
  const commentCountEvidence = await Promise.all(cardStats.map(async ({ count, name }) => {
    const query = new URLSearchParams({
      group: 'moment.halo.run',
      kind: 'Moment',
      name,
      page: '1',
      size: '1',
      version: 'v1alpha1',
    })
    const [momentResponse, commentsResponse] = await Promise.all([
      request(`/apis/api.moment.halo.run/v1alpha1/moments/${encodeURIComponent(name)}`, { accept: 'application/json' }),
      request(`/apis/api.halo.run/v1alpha1/comments?${query}`, { accept: 'application/json' }),
    ])
    const momentBody = JSON.parse(momentResponse.body)
    const commentsBody = JSON.parse(commentsResponse.body)
    const publicCount = Number(momentBody.stats?.approvedComment ?? momentBody.stats?.totalComment ?? 0)
    return {
      actual: count,
      expected: publicCount,
      name,
      passed: momentResponse.response.ok && commentsResponse.response.ok
        && count === publicCount && publicCount === Number(commentsBody.total || 0),
    }
  }))
  check(
    '首页评论数对应 PluginMoments 公开评论口径',
    commentCountEvidence.length > 0 && commentCountEvidence.every(({ passed }) => passed),
    commentCountEvidence.filter(({ passed }) => !passed)
      .map(({ actual, expected, name }) => `${name}: ${actual}/${expected}`)
      .join(', '),
  )
  const detailResponses = await Promise.all(details.slice(0, 24).map(async (url) => {
    const response = await fetch(url, { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(10000) })
    return { url, status: response.status, body: await response.text() }
  }))
  detailResponses.forEach(({ body }) => {
    if (/data-moment-gallery-image/.test(body)) coverage.add('PHOTO')
    if (/data-moment-gallery-video/.test(body)) coverage.add('VIDEO')
    if (/<audio\b/.test(body)) coverage.add('AUDIO')
    if (/class="moment-gallery-post"/.test(body)) coverage.add('POST')
  })
  check('瞬间详情样本全部返回 200', detailResponses.length > 0 && detailResponses.every(({ status, body }) => status === 200 && body.includes('data-moment-detail')), detailResponses.filter(({ status }) => status !== 200).map(({ url, status }) => `${status} ${url}`).join(', '))
  check('瞬间详情包含评论挂载契约', detailResponses.some(({ body }) => /comment-widget|PluginCommentWidget/.test(body)))

  if (expectFixtures) {
    check('E2E 样本覆盖四种媒体', ['PHOTO', 'VIDEO', 'AUDIO', 'POST'].every((type) => coverage.has(type)), [...coverage].join(', '))
    const missingAuthor = await request('/moments/skyblog4-e2e-missing-author')
    check('缺失作者边界返回 200', missingAuthor.response.status === 200 && missingAuthor.body.includes('data-moment-detail'), `${missingAuthor.response.status}`)
    check('缺失作者使用删除用户占位', /已删除用户|Deleted user/i.test(missingAuthor.body))
    const textMoment = await request('/moments/skyblog4-e2e-text')
    check('纯文本瞬间保持无图库布局', textMoment.response.status === 200 && textMoment.body.includes('moment-detail-layout--text-only') && !textMoment.body.includes('data-moment-gallery'), `${textMoment.response.status}`)
  }
} catch (error) {
  check('运行态请求完成', false, error instanceof Error ? error.message : String(error))
}

const failed = checks.filter((item) => !item.passed)
const localAssets = existsSync(join(root, 'templates', 'assets'))
  ? readdirSync(join(root, 'templates', 'assets')).filter((name) => /^main-.*\.(?:js|css)$/.test(name))
  : []

console.log(`sky blog4 运行态：${baseUrl.href}`)
checks.forEach((item) => console.log(`${item.passed ? 'PASS' : 'FAIL'} ${item.label}${item.detail ? ` — ${item.detail}` : ''}`))
console.log(`媒体样本覆盖：${[...coverage].join(', ') || '无'}（未出现的类型保持未确认，不视为模板失败）`)
console.log(`本地构建资源：${localAssets.join(', ') || '无'}`)

if (failed.length) process.exit(1)
