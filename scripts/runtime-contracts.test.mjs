import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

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
  const main = read('src/js/main.js')
  const sheet = read('src/js/sheet.js')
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
  assert.ok(main.indexOf('initialiseMomentContent(scope)') < main.indexOf('initialiseMomentTags(scope)'))
  assert.ok(main.indexOf('initialiseMomentTags(scope)') < main.indexOf('initialiseContentRuntime(scope, source)'))
  const momentSheet = sheet.slice(sheet.indexOf('function renderMomentSheet'))
  assert.ok(momentSheet.indexOf('initialiseMomentContent(root())') < momentSheet.indexOf('initialiseMomentTags(root())'))
  assert.ok(momentSheet.indexOf('initialiseMomentTags(root())') < momentSheet.indexOf('initialiseContentRuntime(root(), source, url)'))
  const runtime = read('src/js/content-runtime.js')
  assert.match(runtime, /if \(momentUrl\) prepareCommentInvite\([\s\S]*contentAdapters\.forEach/)
})

test('Swup 接管整页切换，保留详情、分页和插件的独立生命周期', () => {
  const main = read('src/js/main.js')
  const navigation = read('src/js/navigation.js')
  assert.match(main, /import\('\.\/navigation\.js'\)/)
  assert.doesNotMatch(main, /root\.innerHTML = nextRoot\.innerHTML|function fetchPage\(/)
  assert.match(navigation, /containers: \['#page-root'\]/)
  assert.match(navigation, /prepareVisit\(visit, incoming\)[\s\S]*unmount\(document\.querySelector\(selector\)\)\s+await replace\(visit, args\)[\s\S]*await mount\(incoming, visit\.history\.popstate, root\)/)
  const teardown = main.slice(main.indexOf('function unmountPage'), main.indexOf('function mountPage'))
  for (const method of ['disposeStableMasonry', 'disposeMomentGalleries', 'disposeMomentVideos']) {
    assert.ok(teardown.includes(method + '(root)'))
  }
  assert.match(main, /preparePjaxContent\(root, source\)[\s\S]*initialiseStableMasonry\(root\)/)
  assert.match(navigation, /visit:abort[\s\S]*request\.abort\(\)/)
  assert.match(navigation, /skipPopStateHandling: .*state\?\.sheet/)
  assert.match(navigation, /data-plugin-page/)
})

test('详情层支持请求竞争、缓存上限、历史和无图布局', () => {
  const sheet = read('src/js/sheet.js')
  assert.match(sheet, /requestToken/)
  assert.match(sheet, /detailCacheLimit = 8/)
  assert.match(sheet, /historyBridge\.push/)
  assert.match(sheet, /sheet-panel--text-only/)
  assert.match(sheet, /moment-sheet-panel--text-only/)
  assert.match(sheet, /setBackgroundInert\(true\)/)
  assert.match(sheet, /triggerFocusOrigin === 'pointer'/)
  assert.match(sheet, /sheetFocusRestored = 'pointer'/)
  const momentRenderIndex = sheet.indexOf('function renderMomentSheet')
  assert.ok(sheet.indexOf("scrollRegion?.setAttribute('tabindex', '0')", momentRenderIndex) > momentRenderIndex)
})

test('瀑布流不移动 DOM，批量测量并监听尺寸', () => {
  const masonry = read('src/js/masonry.js')
  const feedStyles = read('src/css/layout/feed.css')
  const cards = read('src/css/components/cards.css')
  assert.doesNotMatch(masonry, /replaceChildren|\.masonry-column|className\s*=\s*['"]masonry-column/)
  assert.match(masonry, /const cardHeights = cards\.map/)
  assert.match(masonry, /card\.style\.width = `\$\{cardWidth\}px`/)
  assert.match(masonry, /new Array\(columnCount\)\.fill\(0\)/)
  assert.doesNotMatch(masonry, /featuredMobileCard|card === featuredCard|masonryColumn = 'featured'/)
  assert.doesNotMatch(cards, /\[data-masonry-featured\]/)
  assert.match(masonry, /ResizeObserver/)
  assert.match(masonry, /requestAnimationFrame/)
  assert.doesNotMatch(feedStyles, /transition:\s*[^;]*(?:top|left)/, '位置补间会在图片解码时造成卡片短暂重叠')
})

test('图库使用原生切换并保持视频按需加载', () => {
  const gallery = read('src/js/moment-gallery.js')
  const video = read('src/js/moment-video.js')
  const moment = read('src/moment.html')
  const cards = read('src/css/components/cards.css')
  assert.match(moment, /data-moment-gallery-step="previous"/)
  assert.match(moment, /data-moment-gallery-step="next"/)
  assert.match(gallery, /ArrowLeft/)
  assert.match(gallery, /ArrowRight/)
  assert.match(moment, /<video\b[^>]*\bcontrols\b[^>]*\bplaysinline\b[^>]*data-moment-gallery-video/)
  assert.match(gallery, /target !== gallery && !state\.buttons\.includes\(target\) && !state\.controls\.includes\(target\)/)
  assert.match(gallery, /pauseMedia\(gallery\)/)
  assert.doesNotMatch(gallery, /lightgallery/i)
  assert.match(video, /rootMargin: '360px 0px'/)
  assert.match(video, /disposeMomentVideos/)
  assert.match(gallery, /suppressClickUntil = Date\.now\(\) \+ 500/)
  assert.match(gallery, /syncGalleryAspect/)
  assert.match(gallery, /--moment-gallery-aspect/)
  assert.match(cards, /aspect-ratio:\s*var\(--moment-gallery-aspect/)
  assert.match(cards, /\.moment-gallery-slide\s*\{[\s\S]*min-width:\s*0;[\s\S]*min-height:\s*0;/)
  const detailMediaRule = cards.match(/\.moment-gallery-slide > img,\s*\.moment-gallery-slide > video\s*\{([^}]*)\}/)?.[1] || ''
  assert.match(detailMediaRule, /min-width:\s*0;/)
  assert.match(detailMediaRule, /min-height:\s*0;/)
  assert.match(detailMediaRule, /object-fit:\s*contain;/)
  assert.doesNotMatch(detailMediaRule, /object-fit:\s*cover;/)
  assert.match(moment, /#lists\.size\(content\.medium\) > 7/)
})

test('Shiki 在首屏、PJAX 和 AJAX 详情中增量重挂载', () => {
  const shiki = read('src/js/shiki.js')
  const runtime = read('src/js/content-runtime.js')
  assert.match(shiki, /\/plugins\/shiki\/assets\/static\/shiki-code\.js/)
  assert.match(shiki, /!code\.closest\('shiki-code'\)/)
  assert.match(shiki, /runtimeUrl\.origin !== window\.location\.origin/)
  assert.match(runtime, /initialiseShikiCode\(scope, source\)/)
  assert.match(read('src/js/main.js'), /initialiseContentRuntime\(scope, source\)/)
  assert.match(read('src/js/sheet.js'), /initialiseContentRuntime\(root\(\), source\)/)
})

test('主题使用 Halo 评论组件与 Tracker 点赞，不伪造关注', () => {
  const templates = `${read('src/post.html')}\n${read('src/moment.html')}\n${read('src/partials/moment-card.html')}`
  const upvote = read('src/js/upvote.js')
  const runtime = read('src/js/content-runtime.js')
  assert.match(templates, /<halo:comment/)
  assert.match(templates, /data-upvote-group="content\.halo\.run"/)
  assert.match(templates, /data-upvote-group="moment\.halo\.run"/)
  assert.match(upvote, /\/apis\/api\.halo\.run\/v1alpha1\/trackers\/upvote/)
  assert.match(upvote, /credentials: 'same-origin'/)
  assert.match(upvote, /if \(!response\.ok\) throw/)
  assert.match(upvote, /persistLikedSubject\(subject\)/)
  assert.match(runtime, /initialiseCommentWidgets\(scope, source\)/)
  assert.match(runtime, /initialiseUpvotes\(scope\)/)
  assert.doesNotMatch(templates, /data-follow-action/)
})

test('AJAX 详情同步 Head 并隔离未适配正文插件', () => {
  const main = read('src/js/main.js')
  const sheet = read('src/js/sheet.js')
  assert.match(main, /applyHead:\s*\(documentFragment\)\s*=>\s*syncDocumentHead/)
  assert.match(main, /restoreHead:\s*\(\)\s*=>\s*applyHeadSnapshot/)
  assert.match(sheet, /historyBridge\.applyHead\(documentFragment\)/)
  assert.match(sheet, /historyBridge\.restoreHead\(\)/)
  assert.match(sheet, /clone\.querySelectorAll\('script, style'\)/)
  assert.match(sheet, /element\.localName\.includes\('-'\)/)
  assert.match(sheet, /postInteractiveFallback/)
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


test('搜索插件按真实可见状态恢复触发按钮焦点', () => {
  const utilities = read('src/js/utilities.js')
  assert.match(utilities, /modal\?\.shadowRoot\?\.querySelector\('\.modal__wrapper'\)/)
  assert.match(utilities, /searchShadowObserver\.observe\(modal\.shadowRoot/)
  assert.match(utilities, /clearSearchLifecycle\(\{ restoreFocus: true \}\)/)
  assert.match(utilities, /searchModalElement\.removeAttribute\('role'\)/)
})

test('频道导航使用当前页语义并同步横向滚动提示', () => {
  const index = read('src/index.html')
  const moments = read('src/moments.html')
  const main = read('src/js/main.js')
  assert.match(index, /<nav class="channel-track/)
  assert.match(index, /aria-current="page"/)
  assert.doesNotMatch(moments, /param\.tag/)
  assert.doesNotMatch(index, /aria-selected="true"/)
  assert.match(main, /function initialiseChannelScrolls/)
  assert.match(main, /function syncChannelCurrent/)
  assert.match(main, /searchParams\.getAll\('tag'\)/)
  assert.match(main, /'\.channel-track, \.ac-scroll'/)
  assert.match(main, /'has-before', track\.scrollLeft > 1/)
  assert.match(main, /'has-more', track\.scrollWidth - track\.clientWidth - track\.scrollLeft > 1/)
})

test('隔离运行态样本与浏览器门禁可重复且拒绝误写', () => {
  const fixtures = read('scripts/create-runtime-fixtures.mjs')
  const runtime = read('scripts/verify-runtime.mjs')
  const writes = read('scripts/verify-runtime-writes.mjs')
  const browser = read('scripts/verify-browser.mjs')
  const orchestrator = read('scripts/verify-isolated-e2e.mjs')
  const mediaServer = read('scripts/runtime-media-server.mjs')
  const installer = read('scripts/install-runtime-theme.mjs')

  for (const script of [fixtures, writes, orchestrator, installer]) {
    assert.match(script, /SKYBLOG4_ALLOW_WRITES/)
    assert.match(script, /isolated-e2e/)
    assert.match(script, /127\.0\.0\.1/)
  }
  for (const type of ['PHOTO', 'VIDEO', 'AUDIO', 'POST']) assert.match(fixtures, new RegExp(`type: '${type}'`))
  for (const name of ['skyblog4-e2e-missing-author', 'skyblog4-e2e-comment', 'skyblog4-e2e-reply']) {
    assert.match(fixtures, new RegExp(name))
  }
  assert.match(runtime, /SKYBLOG4_EXPECT_FIXTURES/)
  assert.match(runtime, /首页不加载 AI 助手资源/)
  assert.match(browser, /Target\.createTarget/)
  assert.match(browser, /Input\.dispatchMouseEvent/)
  assert.match(browser, /accessibilityExpression/)
  assert.match(installer, /themes\/\$\{theme\.metadata\.name\}\/upgrade/)
  assert.match(orchestrator, /verify-browser\.mjs/)
  assert.match(mediaServer, /skyblog4-runtime-media/)
})
