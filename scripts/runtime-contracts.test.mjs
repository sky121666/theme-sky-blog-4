import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const root = process.cwd()
const read = (file) => readFileSync(join(root, file), 'utf8')

const { findLooseCodeFences } = await import('../src/js/moment-content.js')
const { visibleGalleryIndexes } = await import('../src/js/gallery-pagination.js')
const { gestureAxis } = await import('../src/js/moment-gallery.js')
const { getTagFromLink, canonicalMomentTagHref, momentHref } = await import('../src/js/moment-tags.js')

test('同站预览中的瞬间链接仅保留一份主题参数，正常站点仍使用原链接', () => {
  const search = '?tag=old&preview-theme=theme-sky-blog-4&preview-theme=other&page=2'
  assert.equal(canonicalMomentTagHref('tea', search), '/moments?tag=tea&preview-theme=theme-sky-blog-4')
  assert.equal(momentHref('/moments/lake', search), '/moments/lake?preview-theme=theme-sky-blog-4')
  assert.equal(canonicalMomentTagHref('tea', '?tag=coffee'), '/moments?tag=tea')
  assert.equal(momentHref('/moments/lake', ''), '/moments/lake')
  assert.doesNotMatch(read('src/partials/moment-card.html'), /@\{\$\{momentUrl\}\}/)
})

test('图库和下拉关闭共用方向阈值，斜滑只走一个方向', () => {
  assert.equal(gestureAxis(7.9, -7), 'pending')
  assert.equal(gestureAxis(-13, 12), 'x')
  assert.equal(gestureAxis(12, 10), 'x')
  assert.equal(gestureAxis(8, 8), 'y')
  assert.equal(gestureAxis(0, -18), 'y')
  assert.equal(gestureAxis(1, 100), 'y')
})

test('只有同源瞬间列表的显式 tag 参数才是筛选入口', () => {
  const site = 'https://example.org'
  const tag = href => getTagFromLink({ getAttribute: () => href }, site + '/moments?tag=tea', site)
  assert.equal(tag('/moments?tag=sea'), 'sea')
  assert.equal(tag('?tag=%E6%97%85%E9%80%94'), '旅途')
  assert.equal(tag(site + '/moments/?tag=sea'), 'sea')
  for (const url of ['https://another.example/moments?tag=sea', '//example.org:8443/moments?tag=sea',
    '/photos?tag=sea', '/moments/diary?tag=sea', '/moments?notag=sea', '/moments?tag=', '#photo', '#?tag=sky', '']) {
    assert.ok(!tag(url), url)
  }
})

test('窄屏压缩分页时，当前页、首尾都可达且没有重复按钮', () => {
  for (const capacity of [3, 4, 5, 6, 7]) {
    for (let index = 0; index < 12; index++) {
      const visible = visibleGalleryIndexes(12, index, capacity)
      assert.equal(visible.length, capacity)
      assert.equal(new Set(visible).size, capacity)
      assert.equal(visible[0], 0)
      assert.equal(visible.at(-1), 11)
      assert.ok(visible.includes(index))
    }
  }
})

test('多媒体分页在高数量下保持有限点位并跟随当前项', () => {
  assert.deepEqual(visibleGalleryIndexes(7, 3), [0, 1, 2, 3, 4, 5, 6])
  assert.deepEqual(visibleGalleryIndexes(9, 4), [0, 2, 3, 4, 5, 6, 8])
  assert.deepEqual(visibleGalleryIndexes(20, 0), [0, 1, 2, 3, 4, 5, 19])
  assert.deepEqual(visibleGalleryIndexes(20, 10), [0, 8, 9, 10, 11, 12, 19])
  assert.deepEqual(visibleGalleryIndexes(20, 19), [0, 14, 15, 16, 17, 18, 19])
})

test('瞬间松散 Markdown 围栏转换为可渲染代码段', () => {
  assert.deepEqual(findLooseCodeFences([
    '正文',
    '```js',
    "const theme = 'sky-blog-4'",
    '',
    'console.log(theme)',
    '```',
    '结尾',
  ]), [{
    code: "const theme = 'sky-blog-4'\n\nconsole.log(theme)",
    end: 5,
    language: 'js',
    start: 1,
  }])
  assert.deepEqual(findLooseCodeFences(['```js', 'const incomplete = true']), [])
})

test('瞬间内容先清洗围栏和标签，再交给 Shiki 与 PJAX', () => {
  const content = read('src/js/moment-content.js')
  const tags = read('src/js/moment-tags.js')
  const cards = read('src/partials/moment-card.html')
  const moment = read('src/moment.html')
  assert.match(content, /document\.createElement\('pre'\)/)
  assert.match(content, /code\.textContent = fence\.code/)
  assert.match(tags, /canonicalMomentTagHref/)
  assert.match(tags, /link\.dataset\.pjax = ''/)
  assert.match(cards, /data-moment-content-source/)
  assert.match(cards, /data-pjax th:text="\|#\$\{tag\}\|"/)
  assert.match(moment, /data-moment-content-source/)
  assert.match(moment, /data-pjax th:text="\|#\$\{tag\}\|"/)
})

test('图库使用原生切换并保持视频按需加载', () => {
  const gallery = read('src/js/moment-gallery.js')
  const moment = read('src/moment.html')
  const cards = read('src/css/components/cards.css')
  assert.match(moment, /data-moment-gallery-step="previous"/)
  assert.match(moment, /data-moment-gallery-step="next"/)
  assert.match(gallery, /ArrowLeft/)
  assert.match(gallery, /ArrowRight/)
  assert.match(moment, /<video\b[^>]*\bcontrols\b[^>]*\bplaysinline\b[^>]*data-moment-gallery-video/)
  assert.match(cards, /aspect-ratio:\s*var\(--moment-gallery-aspect/)
  assert.match(cards, /\.moment-gallery-slide\s*\{[\s\S]*min-width:\s*0;[\s\S]*min-height:\s*0;/)
  const detailMediaRule = cards.match(/\.moment-gallery-slide > img,\s*\.moment-gallery-slide > video\s*\{([^}]*)\}/)?.[1] || ''
  assert.match(detailMediaRule, /min-width:\s*0;/)
  assert.match(detailMediaRule, /min-height:\s*0;/)
  assert.match(detailMediaRule, /object-fit:\s*contain;/)
  assert.doesNotMatch(detailMediaRule, /object-fit:\s*cover;/)
  assert.match(moment, /#lists\.size\(content\.medium\) > 7/)
})

test('瞬间卡片保留真实链接语义，不把整卡伪装成链接', () => {
  const card = read('src/partials/moment-card.html')
  assert.match(card, /<a class="moment-cover"[\s\S]*data-open-moment/)
  assert.match(card, /<a\b[^>]*th:href="\$\{author != null\} \? @\{\/authors\/\{name\}\(name=\$\{author\.name\}\)\}[^"]*"[^>]*class="moment-owner"/)
  assert.match(card, /data-author-link=\$\{author != null \? 'true' : null\}/)
  assert.match(card, /data-open-moment=\$\{author == null \? 'true' : null\}/)
  assert.doesNotMatch(card, /<article[^>]*role="link"/)
  assert.doesNotMatch(card, /<article[^>]*tabindex="0"/)
})
test('瞬间作者主页入口按可投稿贡献者身份批量解析', () => {
  const card = read('src/partials/moment-card.html')
  const detail = read('src/moment.html')
  assert.match(card, /moments\.items\.\?\[spec != null and !#strings\.isEmpty\(spec\.owner\)\]\.!\[spec\.owner\]/)
  assert.match(card, /contributorFinder\.getContributors\(ownerNames\)/)
  assert.equal((card.match(/contributorFinder\.getContributors\(/g) || []).length, 1, '每页只允许批量查询一次贡献者')
  assert.doesNotMatch(card, /contributorFinder\.getContributor\(/)
  assert.match(detail, /contributorFinder\.getContributor\(moment\.spec\.owner\)/)
  assert.match(card, /rbac\.authorization\.halo\.run\/role-names/)
  assert.match(detail, /rbac\.authorization\.halo\.run\/role-names/)
  assert.match(detail, /class="moment-detail-author"[^>]*th:href="@\{\/authors\/\{name\}\(name=\$\{author\.name\}\)\}"/)
})

test('瞬间作者选择表达式锚定上下文根，不再在 ContributorVo 上取 moment', () => {
  const card = read('src/partials/moment-card.html')
  for (const file of ['src/partials/moment-card.html', 'src/moment.html', 'src/partials/post-card.html', 'src/post.html']) {
    const source = read(file)
    for (const selection of source.matchAll(/\.\?\[([^\]]*)\]/g)) {
      assert.doesNotMatch(
        selection[1],
        /(^|[^\w.#])(?:moment|post)\./,
        `${file} 的选择表达式把页面变量解析到了元素对象上：${selection[1]}`,
      )
    }
  }
  assert.match(card, /authorContributors\.\?\[name == #root\.moment\.spec\.owner\]/)
  assert.doesNotMatch(card, /authorContributors\.\?\[name == moment\.spec\.owner\]/)
})

test('瞬间详情作者入口无资格时降级为非链接容器', () => {
  const detail = read('src/moment.html')
  const anchor = detail.match(/<a\b[^>]*class="moment-detail-author"[^>]*>/)?.[0] || ''
  assert.ok(anchor, '详情作者缺少可点击形态')
  assert.match(anchor, /th:if="\$\{author != null\}"/)
  assert.match(anchor, /th:href="@\{\/authors\/\{name\}\(name=\$\{author\.name\}\)\}"/)
  assert.match(anchor, /data-author-link/)
  assert.match(anchor, /data-pjax/)

  const plain = detail.match(/<div\b[^>]*class="moment-detail-author"[^>]*>/)?.[0] || ''
  assert.ok(plain, '详情作者缺少非链接降级')
  assert.match(plain, /th:unless="\$\{author != null\}"/)
  assert.doesNotMatch(plain, /th:href/)

  assert.doesNotMatch(detail, /th:href="[^"]*:\s*null[^"]*"/, '条件空链接会在 Halo 里变成 href="" 的可点击 a')
  assert.ok(detail.includes('<p th:text="${ownerName}">'), '详情层仍依赖 .moment-detail-author p 读取作者名')
})

test('文章作者入口仅在确知可访问时输出链接', () => {
  const card = read('src/partials/post-card.html')
  const detail = read('src/post.html')
  for (const [file, source] of [['src/partials/post-card.html', card], ['src/post.html', detail]]) {
    assert.doesNotMatch(source, /authorRoleNames == null or/, `${file} 仍把无注解作者当作可访问`)
    assert.match(source, /authorHasAccessRole=\$\{/, `${file} 缺少统一角色判定`)
    assert.match(source, /not #strings\.isEmpty\(post\.owner\.name\)/, `${file} 缺少用户名判定`)
    assert.match(source, /post\.owner\.name != 'ghost'/, `${file} 缺少 ghost 排除`)
    assert.match(source, /not #strings\.isEmpty\(post\.owner\.permalink\)/, `${file} 缺少 permalink 判定`)
    assert.doesNotMatch(source, /contributorFinder/, `${file} 不得为文章作者增加逐卡请求`)
  }
})

const ACCESS_AUTHOR_ROLES = [
  'super-role',
  'post-editor',
  'post-author',
  'post-contributor',
  'role-template-post-author',
  'role-template-post-contributor',
  'role-template-manage-posts',
]

test('布局集中定义可访问角色名单，四处作者入口复用且不重复定义', () => {
  const layout = read('src/partials/layout.html')
  const definition = layout.match(/<div class="xhs-content-canvas" th:with="profileRoles=\$\{ \{([^}]*)\} \}"/)?.[1]
  assert.ok(definition, '布局缺少 ${ { ... } } 形式的 profileRoles 常量，Thymeleaf 会误判转换表达式')
  assert.equal(
    definition.match(/&quot;[^&]+&quot;/g)?.length,
    ACCESS_AUTHOR_ROLES.length,
    '布局角色名单必须恰好包含七个可访问角色',
  )
  for (const role of ACCESS_AUTHOR_ROLES) {
    assert.ok(definition.includes(`'&quot;${role}&quot;'`), `布局缺少完整角色名 ${role}`)
    assert.ok(!definition.includes(`'${role}'`), `布局使用无引号角色名 ${role}，会与子串角色误匹配`)
  }

  const sources = [
    'src/partials/moment-card.html',
    'src/moment.html',
    'src/partials/post-card.html',
    'src/post.html',
  ].map((file) => [file, read(file)])
  for (const [file, source] of sources) {
    assert.ok(
      source.includes('authorHasAccessRole=${authorRoleNames != null and profileRoles.^[#strings.contains(#root.authorRoleNames, #this)] != null}'),
      `${file} 未复用布局的 profileRoles 名单并从上下文根读取角色`,
    )
    assert.ok(!source.includes('profileRoles=${'), `${file} 重复定义 profileRoles`)
    assert.doesNotMatch(source, /#strings\.contains\(authorRoleNames,/, `${file} 仍逐项判断角色`)
    for (const role of ACCESS_AUTHOR_ROLES) {
      assert.ok(!source.includes(`'&quot;${role}&quot;'`), `${file} 重复定义角色 ${role}`)
      assert.ok(!source.includes(`'${role}'`), `${file} 使用无引号角色名 ${role}，会与子串角色误匹配`)
    }
  }
})

test('作者链接同时要求非 ghost 与可用 permalink', () => {
  const card = read('src/partials/moment-card.html')
  const detail = read('src/moment.html')
  assert.match(card, /authorCandidate\.name != 'ghost'/)
  assert.match(card, /!#strings\.isEmpty\(authorCandidate\.permalink\)/)
  assert.match(detail, /ownerContributor\.name != 'ghost'/)
  assert.match(detail, /!#strings\.isEmpty\(ownerContributor\.permalink\)/)
})


test('频道导航使用当前页语义并同步横向滚动提示', () => {
  const index = read('src/index.html')
  const moments = read('src/moments.html')
  assert.match(index, /<nav class="channel-track/)
  assert.match(index, /aria-current="page"/)
  const momentsChannelNav = moments.match(/<nav class="channel-track[\s\S]*?<\/nav>/)?.[0] || ''
  assert.ok(momentsChannelNav)
  assert.doesNotMatch(momentsChannelNav, /param\.tag/)
  assert.doesNotMatch(index, /aria-selected="true"/)
})

test('PJAX 与 Sheet 同步并恢复 JSON-LD 与 article:* 头部元数据', async (t) => {
  const mainSource = read('src/js/main.js')
  assert.match(mainSource, /meta\[property\^="article:"\]/)
  assert.match(mainSource, /script\[type="application\/ld\+json"\]/)

  const dom = new JSDOM(`<!doctype html><html lang="zh-CN"><head>
    <title>首页 · Demo</title>
    <meta property="og:title" content="首页">
    <script type="application/ld+json">{"@type":"WebSite","name":"Demo"}</script>
  </head><body></body></html>`, { url: 'http://localhost/' })
  const saved = Object.fromEntries(
    ['window', 'document', 'matchMedia'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  )
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    dom.window.close()
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  })

  const { captureDocumentHead, applyHeadSnapshot, syncDocumentHead } = await import('../src/js/main.js')
  const parseDoc = (html) => new dom.window.DOMParser().parseFromString(html, 'text/html')
  const listSnapshot = captureDocumentHead(document)

  // 1. 打开文章 Sheet：替换 JSON-LD 并同步 article:* 元数据（不覆盖底层快照）
  const postDoc = parseDoc(`<!doctype html><html lang="zh-CN"><head>
    <title>文章标题 · Demo</title>
    <meta property="og:title" content="文章标题">
    <meta property="article:published_time" content="2026-12-28T00:00:00Z">
    <meta property="article:author" content="Sky">
    <script type="application/ld+json">{"@type":"BlogPosting","headline":"文章标题"}</script>
  </head><body></body></html>`)
  syncDocumentHead(postDoc, { remember: false })

  assert.equal(document.title, '文章标题 · Demo')
  assert.deepEqual(
    [...document.head.querySelectorAll('meta[property^="article:"]')].map(n => [n.getAttribute('property'), n.getAttribute('content')]),
    [['article:published_time', '2026-12-28T00:00:00Z'], ['article:author', 'Sky']],
  )
  const postLd = [...document.head.querySelectorAll('script[type="application/ld+json"]')]
  assert.equal(postLd.length, 1)
  assert.equal(JSON.parse(postLd[0].textContent)['@type'], 'BlogPosting')

  // 2. 关闭 Sheet：清理文章 article:* 与 BlogPosting JSON-LD，恢复原列表页 WebSite JSON-LD
  applyHeadSnapshot(listSnapshot)

  assert.equal(document.title, '首页 · Demo')
  assert.equal(document.head.querySelectorAll('meta[property^="article:"]').length, 0)
  const restoredLd = [...document.head.querySelectorAll('script[type="application/ld+json"]')]
  assert.equal(restoredLd.length, 1)
  assert.equal(JSON.parse(restoredLd[0].textContent)['@type'], 'WebSite')

  // 3. PJAX 切页：先进入文章页，再进入无 article:* / JSON-LD 的归档页，无旧节点残留
  syncDocumentHead(postDoc)
  assert.equal(document.head.querySelectorAll('meta[property^="article:"]').length, 2)
  const archiveDoc = parseDoc(`<!doctype html><html lang="zh-CN"><head>
    <title>归档 · Demo</title>
    <meta name="description" content="归档列表">
  </head><body></body></html>`)
  syncDocumentHead(archiveDoc)

  assert.equal(document.title, '归档 · Demo')
  assert.equal(document.head.querySelectorAll('meta[property^="article:"]').length, 0)
  assert.equal(document.head.querySelectorAll('script[type="application/ld+json"]').length, 0)
  assert.equal(document.head.querySelector('meta[name="description"]')?.getAttribute('content'), '归档列表')
})

test('SEO 与 GEO 模板语义、结构化数据、时间属性与边界转义契约', () => {
  const moment = read('src/moment.html')
  assert.match(moment, /<section class="moment-detail-side">/)
  assert.doesNotMatch(moment, /<aside\b[^>]*moment-detail-side/)
  assert.match(moment, /type="application\/ld\+json"[\s\S]*SocialMediaPosting/)
  assert.match(moment, /replace\('<\/',\s*'<\\\/'\)/)
  assert.equal(moment.match(/<time\b[^>]*th:datetime="\$\{moment\.spec\.releaseTime\}"/g)?.length, 2)
  assert.match(moment, /&amp;quot;/)
  assert.match(moment, /&amp;amp;/)

  const post = read('src/post.html')
  assert.match(post, /<time\b[^>]*th:datetime="\$\{post\.spec\.publishTime\}"/)
  assert.match(post, /<time\b[^>]*class="sr-only"[^>]*th:datetime="\$\{post\.status\.lastModifyTime\}"/)
  assert.match(post, /<nav\b[^>]*th:aria-label="#\{article\.pagination\}"/)

  const fallback = read('src/partials/seo-fallback.html')
  assert.match(fallback, /seoRawUrl\.startsWith\('\/\/'\)\s*\?\s*'https:'\s*\+\s*seoRawUrl/)
  assert.match(fallback, /seoImageCandidate\.startsWith\('\/\/'\)\s*\?\s*'https:'\s*\+\s*seoImageCandidate/)
  assert.match(fallback, /type="application\/ld\+json"/)

  const moments = read('src/moments.html')
  assert.match(moments, /pageBasePath=\$\{moments\.page > 1 \? '\/moments\/page\/' \+ moments\.page : '\/moments'\}/)
  assert.match(moments, /pageBasePath \+ '\?tag=' \+ #uris\.escapeQueryParam\(currentTag\)/)

  const videoBadge = read('src/partials/video-badge-content.html')
  assert.match(videoBadge, /<span data-video-duration hidden><\/span>/)
  assert.doesNotMatch(videoBadge, /<time\b[^>]*data-video-duration/)

  for (const file of ['src/partials/layout.html', 'src/post.html', 'src/partials/profile-header.html']) {
    assert.doesNotMatch(read(file), /<!--(?!\/\*)/, `${file} 不应包含外泄到线上的普通 HTML 注释`)
  }
})

test('解除 /halo-tracker.js 的 history 劫持并统一接管 PJAX 与 Sheet 阅读量上报', async (t) => {
  const dom = new JSDOM(`<!doctype html><html><head>
    <title>文章 A</title>
    <script async defer src="/halo-tracker.js" data-group="content.halo.run" data-plural="posts" data-name="post-a"></script>
  </head><body></body></html>`, { url: 'http://blog.example.com/archives/post-a' })

  const saved = Object.fromEntries(
    ['window', 'document', 'history', 'location', 'navigator', 'fetch', 'matchMedia'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  )
  const requests = []
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.history = dom.window.history
  globalThis.location = dom.window.location
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true, writable: true })
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options, body: JSON.parse(options.body) })
    return { ok: true }
  }
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    dom.window.close()
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  })

  const { disarmHaloTrackerHistory, trackHaloPageView } = await import('../src/js/halo-tracker.js')
  const { captureDocumentHead, applyHeadSnapshot, syncDocumentHead } = await import('../src/js/main.js?tracker-test')
  const parseDoc = (html) => new dom.window.DOMParser().parseFromString(html, 'text/html')

  // 1. 解除 /halo-tracker.js 在 history 实例上覆写的自有 pushState / replaceState
  let hijacked = 0
  history.pushState = () => { hijacked++ }
  history.replaceState = () => { hijacked++ }
  assert.equal(Object.prototype.hasOwnProperty.call(history, 'pushState'), true)
  assert.equal(Object.prototype.hasOwnProperty.call(history, 'replaceState'), true)
  disarmHaloTrackerHistory()
  assert.equal(Object.prototype.hasOwnProperty.call(history, 'pushState'), false)
  assert.equal(Object.prototype.hasOwnProperty.call(history, 'replaceState'), false)
  history.replaceState({ ok: true }, '', '/archives/post-a')
  assert.equal(hijacked, 0)

  // 2. 正常 POST 上报（含 data-host-url 与默认 src 路径解析）
  const postB = parseDoc(`<!doctype html><html><head>
    <title>文章 B</title>
    <script async defer src="/halo-tracker.js" data-group="content.halo.run" data-plural="posts" data-name="post-b"></script>
  </head><body></body></html>`)
  assert.equal(trackHaloPageView(postB, 'http://blog.example.com/archives/post-b?from=home', 'http://blog.example.com/archives/post-a'), true)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, 'http://blog.example.com/apis/api.halo.run/v1alpha1/trackers/counter')
  assert.equal(requests[0].options.method, 'POST')
  assert.equal(requests[0].options.keepalive, true)
  assert.deepEqual(requests[0].body, {
    group: 'content.halo.run',
    plural: 'posts',
    name: 'post-b',
    hostname: 'blog.example.com',
    screen: `${dom.window.screen.width}x${dom.window.screen.height}`,
    language: dom.window.navigator.language || '',
    url: '/archives/post-b?from=home',
    referrer: '/archives/post-a',
  })

  // 2b. 支持 data-host-url（去尾斜杠）
  const customHost = parseDoc('<head><script src="/halo-tracker.js" data-host-url="https://stats.example.com/" data-group="content.halo.run" data-plural="singlepages" data-name="about"></script></head>')
  assert.equal(trackHaloPageView(customHost, 'http://blog.example.com/about', 'http://blog.example.com/'), true)
  assert.equal(requests.length, 2)
  assert.equal(requests[1].url, 'https://stats.example.com/apis/api.halo.run/v1alpha1/trackers/counter')
  assert.equal(requests[1].body.plural, 'singlepages')
  assert.equal(requests[1].body.name, 'about')

  // 3. 尊重 data-auto-track="false"、data-domains、data-do-not-track、haloTracker.disabled 及无脚本页面
  const autoFalse = parseDoc('<head><script src="/halo-tracker.js" data-plural="posts" data-name="x" data-auto-track="false"></script></head>')
  assert.equal(trackHaloPageView(autoFalse, 'http://blog.example.com/x', 'http://blog.example.com/'), false)

  const otherDomain = parseDoc('<head><script src="/halo-tracker.js" data-plural="posts" data-name="x" data-domains="other.example.com"></script></head>')
  assert.equal(trackHaloPageView(otherDomain, 'http://blog.example.com/x', 'http://blog.example.com/'), false)

  dom.window.doNotTrack = '1'
  const dntDoc = parseDoc('<head><script src="/halo-tracker.js" data-plural="posts" data-name="x" data-do-not-track="true"></script></head>')
  assert.equal(trackHaloPageView(dntDoc, 'http://blog.example.com/x', 'http://blog.example.com/'), false)
  delete dom.window.doNotTrack

  dom.window.localStorage.setItem('haloTracker.disabled', '1')
  assert.equal(trackHaloPageView(postB, 'http://blog.example.com/archives/post-b', 'http://blog.example.com/'), false)
  dom.window.localStorage.removeItem('haloTracker.disabled')

  const noTracker = parseDoc('<head><title>首页</title></head>')
  assert.equal(trackHaloPageView(noTracker, 'http://blog.example.com/', 'http://blog.example.com/archives/post-a'), false)
  assert.equal(requests.length, 2)

  // 4. 打开 Sheet（syncDocumentHead 带 trackUrl）上报 1 次，关闭 Sheet（applyHeadSnapshot）不误报
  const listSnapshot = captureDocumentHead(document)
  syncDocumentHead(postB, { remember: false, trackUrl: 'http://blog.example.com/archives/post-b' })
  assert.equal(requests.length, 3)
  assert.equal(requests[2].body.name, 'post-b')
  assert.equal(requests[2].body.referrer, '/archives/post-a')
  applyHeadSnapshot(listSnapshot)
  assert.equal(requests.length, 3)
})

test('Shiki 1.5.2 白名单解析嵌套配置、拒绝注入并按批次自清理', async (t) => {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>
    <main id="scope-a"><pre><code class="language-js">const a = 1</code></pre></main>
    <main id="scope-b"><pre><code class="language-ts">const b = 2</code></pre></main>
  </body></html>`, { url: 'https://blog.example.com/archives/test' })
  const saved = Object.fromEntries(
    ['window', 'document', 'location'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  )
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.location = dom.window.location
  t.after(() => {
    dom.window.close()
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  })

  const { initialiseShikiCode } = await import('../src/js/shiki.js?shiki-behavior')
  const parseDoc = (html) => new dom.window.DOMParser().parseFromString(html, 'text/html')

  // 1. 拒绝跨域 runtime URL
  const foreignDoc = parseDoc(`<head><script type="module" data-pjax>
    import { renderCodeBlock } from "https://evil.example/plugins/shiki/assets/static/shiki-code.js";
    renderCodeBlock({ lightTheme: "github-light" });
  </script></head>`)
  initialiseShikiCode(document.querySelector('#scope-a'), foreignDoc)
  assert.equal(document.head.querySelectorAll('script').length, 0)

  // 2. 白名单解析含嵌套花括号与非法注入尝试的配置，序列化结果不含注入表达式，并按批次隔离且自清理
  const nestedDoc = parseDoc(`<head><script type="module" data-pjax>
    import { renderCodeBlock } from "/plugins/shiki/assets/static/shiki-code.js?version=1.5.2";
    renderCodeBlock({
      extra: { nested: { brace: "ok" } },
      injected: alert(1),
      lightTheme: 'github-light',
      darkTheme: "github-dark",
      variant: "default",
      fontSize: "14px",
      excludedLanguages: ["mermaid", 'math']
    });
  </script></head>`)

  initialiseShikiCode(document.querySelector('#scope-a'), nestedDoc)
  initialiseShikiCode(document.querySelector('#scope-b'), nestedDoc)

  const scripts = [...document.head.querySelectorAll('script[data-skyblog4-shiki-runtime]')]
  assert.equal(scripts.length, 2)
  const batchA = document.querySelector('#scope-a code').getAttribute('data-skyblog4-shiki-batch')
  const batchB = document.querySelector('#scope-b code').getAttribute('data-skyblog4-shiki-batch')
  assert.ok(batchA && batchB && batchA !== batchB)
  assert.equal(scripts[0].getAttribute('data-skyblog4-shiki-runtime'), batchA)
  assert.equal(scripts[1].getAttribute('data-skyblog4-shiki-runtime'), batchB)

  const configMatch = scripts[0].textContent.match(/const config = (\{[\s\S]*?\});/)
  assert.ok(configMatch)
  assert.deepEqual(JSON.parse(configMatch[1]), {
    lightTheme: 'github-light',
    darkTheme: 'github-dark',
    variant: 'default',
    fontSize: '14px',
    excludedLanguages: ['mermaid', 'math'],
  })
  assert.doesNotMatch(scripts[0].textContent, /alert\(1\)|injected|nested/)
  assert.match(scripts[0].textContent, /finally\s*\{\s*document\.querySelector\('script\[data-skyblog4-shiki-runtime="shiki-[^"]+"\]'\)\?\.remove\(\);/)

  // 触发 error 清理批次标记与脚本节点
  scripts[0].dispatchEvent(new dom.window.Event('error'))
  assert.equal(document.querySelector('#scope-a code').hasAttribute('data-skyblog4-shiki-batch'), false)
  assert.equal(document.querySelector('#scope-b code').getAttribute('data-skyblog4-shiki-batch'), batchB)
  scripts[1].dispatchEvent(new dom.window.Event('error'))
  assert.equal(document.head.querySelectorAll('script[data-skyblog4-shiki-runtime]').length, 0)
})

test('moment-tags 不对查询参数中的 %XX 标签进行二次解码', async (t) => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <a id="cpp" href="/moments?tag=C%2B%2B">#C++</a>
    <a id="pct" href="/moments?tag=C%252B%252B">#C%2B%2B</a>
    <a id="space" href="/moments?tag=100%2520ok">#100%20ok</a>
  </body></html>`, { url: 'https://blog.example.com/moments' })
  const saved = Object.fromEntries(
    ['window', 'document', 'location'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  )
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.location = dom.window.location
  t.after(() => {
    dom.window.close()
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  })

  const { getTagFromLink } = await import('../src/js/moment-tags.js')
  assert.equal(getTagFromLink(document.querySelector('#cpp')), 'C++')
  assert.equal(getTagFromLink(document.querySelector('#pct')), 'C%2B%2B')
  assert.equal(getTagFromLink(document.querySelector('#space')), '100%20ok')
})

test('detail-loader 延迟绑定 setSheetHistoryBridge 透传且不覆盖默认桥', async (t) => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <div id="page-root"></div>
    <div id="sheet-root" hidden></div>
    <div data-moment-gallery></div>
  </body></html>`, { url: 'https://blog.example.com/' })
  const saved = Object.fromEntries(
    ['window', 'document', 'location', 'history', 'matchMedia', 'HTMLElement', 'Element', 'Node'].map(
      key => [key, Object.getOwnPropertyDescriptor(globalThis, key)],
    ),
  )
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.location = dom.window.location
  globalThis.history = dom.window.history
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.HTMLElement = dom.window.HTMLElement
  globalThis.Element = dom.window.Element
  globalThis.Node = dom.window.Node
  t.after(() => {
    dom.window.close()
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  })

  const loader = await import('../src/js/detail-loader.js?bridge-test')
  // 1. 未设置自定义桥时加载 runtime，不应以 undefined 覆盖默认桥导致后续 closeSheet 抛错
  await loader.initialiseMomentGalleries(document)
  assert.doesNotThrow(() => loader.closeSheet({ syncHistory: false }))

  // 2. runtime 已加载后再调用 setSheetHistoryBridge，应立即透传给 detail.js
  let restored = 0
  loader.setSheetHistoryBridge({
    applyHead() {},
    restoreHead() { restored++ },
    push() {},
    back() {},
    canGoBack: () => false,
  })
  // 确认透传未报错且重复传入 falsy 不崩溃
  assert.doesNotThrow(() => loader.setSheetHistoryBridge(undefined))
  assert.equal(restored, 0)
})
