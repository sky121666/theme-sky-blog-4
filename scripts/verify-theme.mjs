import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const read = (file) => readFileSync(join(root, file), 'utf8')
const checks = []

function requireIncludes(label, source, expected) {
  checks.push({ label, passed: source.includes(expected) })
}

function requireExcludes(label, source, forbidden) {
  checks.push({ label, passed: !source.includes(forbidden) })
}

function requireMatches(label, source, pattern) {
  checks.push({ label, passed: pattern.test(source) })
}

function requireNotMatches(label, source, pattern) {
  checks.push({ label, passed: !pattern.test(source) })
}

function requireFile(label, file) {
  checks.push({ label, passed: existsSync(join(root, file)) })
}

const packageJson = read('package.json')
const themeYaml = read('theme.yaml')
const settingsYaml = read('settings.yaml')
const layout = read('src/partials/layout.html')
const themeMode = read('src/partials/theme-mode.html')
const standardLayout = read('templates/layout.html')
requireIncludes('标准布局提供 html 片段', standardLayout, 'th:fragment="html(head, content)"')
requireIncludes('标准布局接收调用方 head', standardLayout, 'th:replace="${head}"')
requireIncludes('标准布局接收调用方 content', standardLayout, 'th:replace="${content}"')
requireIncludes('标准布局保留页脚插件注入', standardLayout, '<halo:footer')
requireExcludes('标准布局没有残留构建参数', standardLayout, '{{layoutAttributes}}')
const index = read('src/index.html')
const moments = read('src/moments.html')
const momentCard = read('src/partials/moment-card.html')
const momentDetail = read('src/moment.html')
const postCard = read('src/partials/post-card.html')
const postDetail = read('src/post.html')
const mainJs = read('src/js/main.js')
const utilitiesJs = read('src/js/utilities.js')
const navigationJs = read('src/js/navigation.js')
const sheetJs = read('src/js/sheet.js')
const contentRuntimeJs = read('src/js/content-runtime.js')
const galleryJs = read('src/js/moment-gallery.js')
const galleryPaginationJs = read('src/js/gallery-pagination.js')
const tagsJs = read('src/js/moment-tags.js')
const momentContentJs = read('src/js/moment-content.js')
const videoJs = read('src/js/moment-video.js')
const masonryJs = read('src/js/masonry.js')
const cardCoverJs = read('src/js/card-cover.js')
const pluginWidgetsJs = read('src/js/plugin-widgets.js')
const shikiJs = read('src/js/shiki.js')
const upvoteJs = read('src/js/upvote.js')
const brandJs = read('src/js/brand.js')
const cardsCss = read('src/css/components/cards.css')
const actionsCss = read('src/css/components/actions.css')
const feedCss = read('src/css/layout/feed.css')
const sheetCss = read('src/css/components/sheet.css')
const shellCss = read('src/css/layout/shell.css')
const baseCss = read('src/css/foundation/base.css')
const proseCss = read('src/css/content/prose.css')
const tokensCss = read('src/css/foundation/tokens.css')

requireExcludes('主题不再打包 LightGallery 运行时', packageJson, 'lightgallery')
requireIncludes('主题声明 GPL-3.0', themeYaml, 'name: GPL-3.0')
requireIncludes('Halo 最低版本存在', themeYaml, 'requires:')
requireMatches('站点深色标志直接读取 site.darkLogo', read('src/partials/brand.html'), /darkImageUrl=\$\{useImage and #strings\.isEmpty\(imageUrl\) \? #strings\.trim\(site\.darkLogo \?: ''\) : ''\}/)
requireNotMatches('站点深色标志不含旧版探测分支', read('src/partials/brand.html'), /toString\(\)|darkLogo=/)
requireIncludes('后台导航数组仅保留 Halo 2.28 按钮规则', settingsYaml, '.sky4-nav .drag-handle + button + button')
requireNotMatches('后台导航数组不含旧版 DOM 兼容分支', settingsYaml, /:is\(div, button\)|svg:last-child/)
requireIncludes('后台设置复用 Halo 2.28 语义令牌与暗色模式', settingsYaml, '--ui-color-foreground')
requireIncludes('后台设置适配 Halo 2.28 暗色选择器', settingsYaml, '[data-theme="dark"]')
requireNotMatches('后台设置样式不含硬编码浅色 HEX', settingsYaml.split('id: sky4_section')[0], /#(?:243249|e1e6ec|087463|eef9f6|f3f5f9|657286)\b|\bbackground:\s*white\b/i)
requireNotMatches('后台布尔开关统一使用官方 switch', settingsYaml, /\$formkit:\s*checkbox/)
requireExcludes('正文图片处理仅使用模板工具', read('src/partials/rich-content.html'), 'T(java.util.Arrays)')
requireIncludes('评论定位高亮配色', baseCss, '--halo-cw-mark-bg-color')
requireIncludes('音乐插件可接收 Swup 实例', navigationJs, 'ncm:swup-ready')
requireIncludes('音乐弹窗跳过正文替换', navigationJs, 'if (visit.meta.ncmMusic === true) return')
requireIncludes('主题音乐播放器接管声明', layout, 'data-ncm-floating-owner="theme"')
requireIncludes('文章音乐卡片配色映射', baseCss, '--ncm-card-accent')
requireIncludes('后台设置提供主题播放器开关', settingsYaml, 'name: show_music_player')
requireIncludes('品牌支持单一显示模式', settingsYaml, 'name: display')
requireIncludes('品牌支持 Halo Iconify', settingsYaml, '$formkit: iconify')
requireIncludes('品牌支持经过过滤的 SVG 代码', settingsYaml, 'language: html')
requireIncludes('品牌支持附件图片', settingsYaml, '$formkit: attachment')
requireIncludes('品牌 SVG 使用白名单解析', brandJs, 'allowedSvgElements')
requireIncludes('品牌 SVG 拒绝事件属性', brandJs, "attributeName.startsWith('on')")
requireExcludes('品牌 SVG 不再由 Thymeleaf 直接注入', read('src/partials/brand.html'), 'th:utext="${brandLogo')
requireIncludes('主题色配置使用格式白名单', themeMode, 'colorPattern')
requireIncludes('主题色自动生成可访问交互色', themeMode, 'ensureContrast')
requireIncludes('主题色区分明暗交互前景', themeMode, '--brand-interactive-light')
requireExcludes('主题色不再直接拼接到 style', layout, 'th:style="|--brand-primary')
const legal = read('src/partials/legal-records.html')
for (const [name, icon] of [['record', 'icp'], ['public_security', 'police']]) {
  requireIncludes(name + ' 设置提供图标', settingsYaml, 'name: ' + name + '_icon')
  requireFile(name + ' 设置图示进入构建', 'templates/assets/settings/' + icon + '.svg')
  requireIncludes(name + ' 图标安全读取', legal, 'rawIcon=${footer?.' + name + '_icon}')
}
requireIncludes('非空备案图标交给白名单解析', legal, 'data-brand-svg=${#strings.isEmpty(icon) ? null : icon}')
requireExcludes('备案不直接插入 SVG', legal, 'th:utext')
requireIncludes('公安查询支持自动号码', legal, '#/query/webSearch?code=')
requireIncludes('PJAX 切页重新解析页脚图标', mainJs, 'initialiseBrandIcons(root)')
for (const file of readdirSync(join(root, 'templates')).filter(name => name.endsWith('.html'))) {
  const html = read('templates/' + file)
  requireIncludes(file + ' 关闭明暗切换时跳过历史偏好', html, 'if (!canToggle) return null')
  requireIncludes(file + ' 安全回退标题', html, "#strings.isEmpty(siteTitle) ? 'S'")
  requireIncludes(file + ' 使用外观布局', html, 'density=${theme.config.appearance?.layout}')
  requireIncludes(file + ' 读取侧栏密度', html, 'data-sidebar-density=${density?.sidebar_density')
  requireIncludes(file + ' 读取信息流密度', html, 'data-feed-density=${density?.feed_density')
  for (const attribute of ['data-sidebar-density', 'data-feed-density']) {
    requireExcludes(file + ' 禁止将布局对象写入 ' + attribute, html, attribute + '=${theme.config.appearance?.layout}')
  }
  for (const token of ['theme.config.layout', 'theme.config.brand', 'legacyBrand', '?.edited', "'combined'", "'mark'"]) {
    requireExcludes(file + ' 禁止旧标识或布局分支', html, token)
  }
  checks.push({ label: file + ' 桌面端和移动端保留备案图标', passed: html.match(/class="legal-icon"/g)?.length === 4 })
}
requireIncludes('备案信息可配置', settingsYaml, 'name: record_number')
requireIncludes('公安备案可配置', settingsYaml, 'name: public_security_number')
requireIncludes('桌面和移动端复用备案片段', layout, '<include src="legal-records.html"></include>')
requireIncludes('移动端内容结束处展示备案', layout, 'class="mobile-legal-footer lg:hidden"')
requireIncludes('桌面端不重复展示移动备案', read('src/css/layout/shell.css'), '.mobile-legal-footer { display: none; }')
requireIncludes('详情打开时锁定背景滚动', baseCss, 'body.no-scroll { overflow: hidden; }')
requireExcludes('滚动锁选择器不存在残留逗号', baseCss, 'body.no-scroll,')

requireIncludes('首页判断 PluginMoments', index, "pluginFinder.available('PluginMoments')")
requireIncludes('瞬间插件缺失时回退文章流', index, 'data-home-feed')
requireIncludes('首页保留唯一可访问主标题', index, '<h1 class="sr-only"')
requireIncludes('首页频道使用导航语义', index, '<nav class="channel-track')
const momentsChannelNav = moments.match(/<nav class="channel-track[\s\S]*?<\/nav>/)?.[0] || ''
checks.push({ label: '瞬间页保留频道导航区块', passed: Boolean(momentsChannelNav) })
requireExcludes('瞬间频道导航不读取请求参数对象', momentsChannelNav, 'param.tag')
requireIncludes('瞬间频道由运行时同步当前标签', mainJs, 'function syncChannelCurrent')
requireIncludes('搜索入口受插件可用性保护', layout, "pluginFinder.available('PluginSearchWidget')")
requireIncludes('搜索关闭按 Shadow DOM 可见状态恢复焦点', utilitiesJs, "querySelector('.modal__wrapper')")
requireIncludes('搜索弹层按固定插件契约收口移动布局', utilitiesJs, 'function adaptSearchWidget')
requireIncludes('搜索弹层适配保持幂等', utilitiesJs, 'data-skyblog4-search-modal')
requireIncludes('文章评论使用 Halo 原生组件', postDetail, '<halo:comment group="content.halo.run" kind="Post"')
requireIncludes('瞬间评论使用正确主体', momentDetail, '<halo:comment group="moment.halo.run" kind="Moment"')
requireIncludes('评论脚本支持动态内容初始化', pluginWidgetsJs, 'script[type="module"][data-pjax]')
requireIncludes('统一内容运行时初始化评论组件', contentRuntimeJs, 'initialiseCommentWidgets(scope, source)')
requireIncludes('评论组件初始化避免重复挂载', pluginWidgetsJs, 'target.childElementCount > 0')
requireIncludes('Shiki 仅处理局部导航新增代码块', shikiJs, "!code.closest('shiki-code')")
requireIncludes('Shiki 运行时限制为同源', shikiJs, 'runtimeUrl.origin !== window.location.origin')
requireIncludes('PJAX 通过统一内容运行时恢复插件', mainJs, 'initialiseContentRuntime(scope, source)')
requireIncludes('详情层通过统一内容运行时恢复插件', sheetJs, 'initialiseContentRuntime(root(), source)')
requireIncludes('统一内容运行时恢复 Shiki', contentRuntimeJs, 'initialiseShikiCode(scope, source)')
requireIncludes('点赞使用 Halo Tracker 官方端点', upvoteJs, '/apis/api.halo.run/v1alpha1/trackers/upvote')
requireIncludes('文章点赞使用 Post 主体', postDetail, 'data-upvote-group="content.halo.run"')
requireIncludes('瞬间点赞使用 Moment 主体', momentDetail, 'data-upvote-group="moment.halo.run"')
requireIncludes('统一内容运行时恢复点赞', contentRuntimeJs, 'initialiseUpvotes(scope)')
requireIncludes('卡片评论数使用公开可见口径', momentCard, 'moment.stats.approvedComment != null ? moment.stats.approvedComment')
requireIncludes('详情评论数使用公开可见口径', momentDetail, 'moment.stats.approvedComment != null ? moment.stats.approvedComment')
requireIncludes('卡片评论使用标准气泡图标', momentCard, 'class="moment-comment-count"')
requireIncludes('评论图标与数字使用独立布局', actionsCss, '.moment-comment-count svg')
requireExcludes('瞬间评论不再使用临时字符图标', `${momentCard}\n${momentDetail}`, '◌')
requireExcludes('卡片不显示包含待审核项的总评论数', momentCard, 'moment.stats.totalComment > 0')
requireExcludes('详情空态不读取包含待审核项的总评论数', momentDetail, 'moment.stats.totalComment == 0')

requireIncludes('移动端顶部工具与主导航分层', layout, 'class="mobile-app-dock lg:hidden"')
for (const placement of ['mobile', 'side']) {
  const button = placement + '-utility-button'
  requireIncludes(button + ' 搜索入口', standardLayout, 'data-open-search class="' + button + '"')
  requireIncludes(button + ' 登录入口', standardLayout, 'th:href="@{/login}" class="' + button + '"')
  requireIncludes(button + ' 明暗切换', standardLayout, 'data-theme-toggle class="' + button + '"')
}
const navigationItems = read('src/partials/navigation-items.html')
requireIncludes('栏目导航使用可拖动的原生列表', settingsYaml, '$formkit: array')
requireExcludes('栏目导航不使用单选组', settingsYaml, '$formkit: menuRadio')
requireIncludes('按需同步 Halo 菜单', settingsYaml, '$formkit: menuSelect')
requireIncludes('同步关闭时不读取站点菜单', layout, 'navMenu=${!syncMenu ? null')
requireIncludes('空列表恢复四个内置栏目', layout, "fallbackNav ? { '/', '/archives', '/categories', '/tags' }")
requireIncludes('桌面和手机共享一级栏目', layout, 'menuFinder.getByName(menuName)')
requireIncludes('未指定菜单时沿用主菜单', layout, 'menuFinder.getPrimary()')
requireIncludes('最多展示四个有效栏目', navigationItems, 'position.index < 4')
requireIncludes('显示菜单的最终名称', layout, "'name': status.displayName")
requireIncludes('使用菜单的最终链接', layout, "'href': status.href")
requireIncludes('菜单图标遵循统一的 SVG 白名单', navigationItems, 'data-brand-svg')
for (const page of ['index', 'author', 'tags']) {
  const template = read(`templates/${page}.html`)
  requireMatches(`${page} 侧栏和底栏均使用相同的菜单`, template, /class="side-nav-item nav-link"[\s\S]*th:data-nav="[\s\S]*class="mobile-dock-item"[\s\S]*th:data-nav="/)
  requireExcludes(`${page} 模板已展开所有组件`, template, 'Partial error:')
  requireExcludes(`${page} 模板不残留空态参数`, template, '{{message}}')
}
requireIncludes('PJAX 同步移动端 Dock 选中态', mainJs, "link.classList.toggle('mobile-dock-active', active)")
requireIncludes('详情层同时禁用移动端 Dock', sheetJs, "document.querySelector('.mobile-app-dock')")
requireIncludes('详情层背景使用 inert', sheetJs, 'setBackgroundInert(true)')
requireIncludes('详情层默认遍历整个弹层的焦点', sheetJs, 'function focusableElements(scope = root())')
requireIncludes('详情层向前循环焦点', sheetJs, 'last.focus()')
requireIncludes('详情层向后循环焦点', sheetJs, 'first.focus()')
requireIncludes('评论表单延迟挂载后接收 Tab 焦点', sheetJs, 'focusableElements(section)[0]')
requireIncludes('文章无图详情使用单栏', sheetJs, 'sheet-panel--text-only')
requireIncludes('瞬间无图详情使用单栏', sheetJs, 'moment-sheet-panel--text-only')
requireIncludes('瞬间详情滚动区支持键盘聚焦', sheetJs, "scrollRegion?.setAttribute('tabindex', '0')")
requireMatches('移动和平板详情使用同一纵向滚动区', sheetCss, /@media\s*\(width\s*<\s*900px\)[\s\S]*?\.moment-sheet-panel \.moment-detail-layout\s*\{[^}]*overflow-y:\s*auto;/)
requireIncludes('移动端单个媒体可按自身比例显示', sheetCss, 'aspect-ratio: var(--moment-gallery-aspect, 4 / 3)')
requireMatches('多图相册由分页标记预留稳定画框', cardsCss, /\.moment-gallery:has\(> \.moment-gallery-pagination\)\s*\{[^}]*--moment-gallery-aspect:\s*1;/)
requireMatches('纵向详情取消侧栏独立滚动', sheetCss, /@media\s*\(width\s*<\s*900px\)[\s\S]*?\.moment-sheet-panel \.moment-detail-side\s*\{[^}]*overflow:\s*visible;/)
requireMatches('桌面瞬间阅读侧栏限制为340至380px', sheetCss, /\.moment-sheet-panel \.moment-detail-layout\s*\{[^}]*grid-template-columns:[^;]*clamp\(340px,\s*[^,]+,\s*380px\)/)
requireMatches('桌面详情限制最大宽度并保留两侧外边距', sheetCss, /width:\s*min\(1200px,\s*calc\(100vw - 64px\)\)/)

requireIncludes('Swup 支持按需并行加载', mainJs, "import('./navigation.js')")
requireIncludes('按需加载区域切换模块', mainJs, "import('./regions.js')")
requireIncludes('作者功能只在作者页加载', mainJs, "import('./profile.js')")
requireIncludes('作者影集保留可单独续页的入口', read('templates/author.html'), 'data-album-more')
requireIncludes('作者影集与文章使用不同的容器', read('templates/author.html'), 'data-profile-grid')
requireIncludes('列表续页独立按需加载', mainJs, "import('./feed.js')")
requireIncludes('Swup 保留续页链接的独立交互', navigationJs, ':not([data-feed-load-more]')
for (const template of ['index', 'moments', 'author', 'tag', 'category', 'archives']) {
  const built = read(`templates/${template}.html`)
  requireMatches(`${template} 具备可直接访问的下一页链接`, built, /<nav[^>]*data-feed-pagination[^>]*>[\s\S]*?<a\s[^>]*th:href="[^"]+"[^>]*data-feed-next/)
}
requireMatches('归档保留可合并的年月分组', read('templates/archives.html'), /th:data-archive-group="\${archive\.year}"[\s\S]*th:data-archive-group="\${month\.month}"/)
requireIncludes('直达归档后续页可通过真实链接返回上一页', read('templates/archives.html'), 'th:href="@{${archives.prevUrl}}" data-pjax data-feed-previous')
requireIncludes('Swup 导航请求可取消', navigationJs, 'new AbortController()')
requireIncludes('Swup 取消已过期请求', navigationJs, 'visit.meta.request.abort()')
requireIncludes('首页视图使用同一内容区', index, 'aria-controls="life-feed"')
requireIncludes('首页保留完整日常视图', index, 'data-view="daily"')
requireIncludes('首页支持照片和视频影集', index, 'data-view="album"')
requireIncludes('PJAX 同步 SEO 头部', mainJs, 'syncDocumentHead')
requireIncludes('AJAX 详情同步 SEO 头部', mainJs, 'applyHead: (documentFragment) => syncDocumentHead')
requireIncludes('详情关闭恢复底层页面 Head', mainJs, 'restoreHead: () => applyHeadSnapshot')
requireIncludes('PJAX 切换前销毁瀑布流', mainJs, 'disposeStableMasonry(root)')
requireIncludes('PJAX 切换前销毁画廊', mainJs, 'disposeMomentGalleries(root)')
requireIncludes('PJAX 切换前销毁视频观察器', mainJs, 'disposeMomentVideos(root)')
requireIncludes('详情请求使用有限 LRU 缓存', sheetJs, 'detailCacheLimit = 8')
requireIncludes('详情关闭会中止请求', sheetJs, 'detailController?.abort()')
requireIncludes('动态评论脚本会自行清理', pluginWidgetsJs, 'script.remove()')
requireIncludes('AJAX 正文移除脚本和全局样式', sheetJs, "clone.querySelectorAll('script, style')")
requireIncludes('未适配正文组件提供原文回退', sheetJs, 'postInteractiveFallback')

requireIncludes('瞬间卡片只输出首媒体封面', momentCard, 'mediumStat.index == 0')
for (const mediaType of ['PHOTO', 'VIDEO', 'AUDIO', 'POST']) {
  requireIncludes(`瞬间卡片覆盖 ${mediaType}`, momentCard, `medium.type.name == '${mediaType}'`)
  requireIncludes(`瞬间详情覆盖 ${mediaType}`, momentDetail, `medium.type.name == '${mediaType}'`)
}
requireIncludes('瞬间卡片缺失作者使用匿名名称', momentCard, "#messages.msg('common.anonymous')")
requireIncludes('瞬间详情缺失作者使用匿名名称', momentDetail, "#messages.msg('common.anonymous')")
requireIncludes('瞬间卡片缺失头像使用文字降级', momentCard, 'moment.owner != null')
requireIncludes('瞬间详情缺失头像使用文字降级', momentDetail, 'moment.owner != null')
requireIncludes('卡片媒体提供异步解码', momentCard, 'decoding="async"')
requireIncludes('首卡封面提高加载优先级', momentCard, "momentStat.index == 0 ? 'high' : 'auto'")
requireIncludes('卡片封面使用真实链接支持键盘打开', momentCard, 'class="moment-cover"')
requireIncludes('卡片作者使用作者主页链接支持键盘打开', momentCard, '@{/authors/{name}(name=${author.name})}')
requireMatches('卡片作者主页链接替换原瞬间链接', momentCard, /<a\b[^>]*th:href="\$\{author != null\} \? @\{\/authors\/\{name\}\(name=\$\{author\.name\}\)\}[^"]*"[^>]*class="moment-owner"/)
requireExcludes('卡片作者不逐条查询贡献者', momentCard, 'contributorFinder.getContributor(')
requireIncludes('详情作者使用作者主页链接', momentDetail, '@{/authors/{name}(name=${author.name})}')
requireMatches(
  '瞬间卡片作者匹配锚定上下文根，避免在贡献者对象上求值',
  momentCard,
  /authorContributors\.\?\[name == #root\.moment\.spec\.owner\]/,
)
requireExcludes('瞬间卡片作者匹配不再直接在贡献者对象上取 moment', momentCard, '?[name == moment.spec.owner]')
requireMatches(
  '瞬间详情作者无资格时使用非链接容器',
  momentDetail,
  /<div\b(?=[^>]*class="moment-detail-author")(?=[^>]*th:unless="\$\{author != null\}")[^>]*>/,
)
requireMatches(
  '瞬间详情作者有资格时整块可点击',
  momentDetail,
  /<a\b[^>]*class="moment-detail-author"[^>]*th:href="@\{\/authors\/\{name\}\(name=\$\{author\.name\}\)\}"/,
)
const ACCESS_AUTHOR_ROLES = [
  'super-role',
  'post-editor',
  'post-author',
  'post-contributor',
  'role-template-post-author',
  'role-template-post-contributor',
  'role-template-manage-posts',
]
const profileRolesSource = layout.match(/<div class="xhs-content-canvas" th:with="profileRoles=\$\{ \{([^}]*)\} \}"/)?.[1] || ''
checks.push({ label: '内容画布集中定义可访问角色名单', passed: Boolean(profileRolesSource) })
for (const role of ACCESS_AUTHOR_ROLES) {
  checks.push({
    label: `内容画布角色名单包含 ${role}`,
    passed: profileRolesSource.includes(`'&quot;${role}&quot;'`) && !profileRolesSource.includes(`'${role}'`),
  })
}
for (const [label, source] of [
  ['瞬间卡片', momentCard],
  ['瞬间详情', momentDetail],
  ['文章卡片', postCard],
  ['文章详情', postDetail],
]) {
  requireNotMatches(`${label}不输出条件空作者链接`, source, /th:href="[^"]*:\s*null"/)
  requireIncludes(
    `${label}复用布局角色名单`,
    source,
    'authorHasAccessRole=${authorRoleNames != null and profileRoles.^[#strings.contains(#root.authorRoleNames, #this)] != null}',
  )
  requireExcludes(`${label}不重复定义角色名单`, source, 'profileRoles=${')
  requireNotMatches(`${label}不再逐项判断角色`, source, /#strings\.contains\(authorRoleNames,/)
  for (const role of ACCESS_AUTHOR_ROLES) {
    requireExcludes(`${label}不重复定义角色 ${role}`, source, `'&quot;${role}&quot;'`)
  }
}
requireExcludes('文章卡片作者不再接受任意角色', postCard, 'authorRoleNames == null or')
requireExcludes('文章详情作者不再接受任意角色', postDetail, 'authorRoleNames == null or')
requireIncludes('文章卡片作者排除 ghost', postCard, "post.owner.name != 'ghost'")
requireIncludes('文章详情作者排除 ghost', postDetail, "post.owner.name != 'ghost'")
requireIncludes('文章卡片作者要求 permalink', postCard, 'not #strings.isEmpty(post.owner.permalink)')
requireIncludes('文章详情作者要求 permalink', postDetail, 'not #strings.isEmpty(post.owner.permalink)')
requireExcludes('瞬间整卡不伪装成链接', momentCard, 'role="link" tabindex="0"')
requireIncludes('正文标签解析后去重', tagsJs, 'removeDuplicateCardTags')
requireIncludes('正文已有标签统一为瞬间筛选路由', tagsJs, 'canonicalMomentTagHref')
requireIncludes('瞬间松散代码围栏转换为标准代码块', momentContentJs, "document.createElement('pre')")
requireIncludes('瞬间卡片代码预览不重复挂载 Shiki', shikiJs, '.moment-card-copy')
requireIncludes('卡片封面按真实媒体尺寸标记比例', cardCoverJs, 'cover.dataset.coverShape = cardCoverShape(')
requireIncludes('图片就绪后更新卡片比例', masonryJs, 'prepareCardCover(image)')
requireIncludes('视频元数据就绪后更新卡片比例', videoJs, 'prepareCardCover(video)')
requireMatches('横向封面默认使用4比3', cardsCss, /\.moment-cover\s*\{\s*aspect-ratio:\s*4\s*\/\s*3;/)
requireMatches('竖向封面限制为3比4', cardsCss, /\[data-cover-shape=['"]portrait['"]\]\s*\{\s*aspect-ratio:\s*3\s*\/\s*4;/)
requireMatches('近方封面使用正方形', cardsCss, /\[data-cover-shape=['"]square['"]\]\s*\{\s*aspect-ratio:\s*1;/)
requireMatches('文字瞬间摘要最多显示五行', cardsCss, /\.moment-card--text \.moment-card-copy\s*\{[^}]*-webkit-line-clamp:\s*5;/)
requireMatches('代码摘要识别原生和Shiki代码块', momentContentJs, /querySelector\(['"](?:pre,\s*shiki-code|shiki-code,\s*pre)['"]\)/)
requireIncludes('代码卡片提供显式类型提示', momentCard, 'data-card-code-label')
requireMatches('卡片阅读全文保留真实详情链接', momentCard, /<a\b[^>]*class="[^"]*(?:read|more)[^"]*"[^>]*data-open-moment/)
requireIncludes('卡片视频按视口加载元数据', videoJs, 'IntersectionObserver')
requireIncludes('卡片视频观察器可销毁', videoJs, 'disposeMomentVideos')
requireIncludes('媒体切换使用 tab 语义', momentDetail, 'role="tablist"')
requireIncludes('非当前媒体设置 inert', galleryJs, 'slide.inert = !active')
requireIncludes('媒体切换提供上一项按钮', momentDetail, 'data-moment-gallery-step="previous"')
requireIncludes('媒体切换提供下一项按钮', momentDetail, 'data-moment-gallery-step="next"')
requireIncludes('媒体切换支持左右方向键', galleryJs, 'ArrowLeft:')
requireIncludes('单个媒体解码后同步比例', galleryJs, 'syncGalleryAspect')
requireIncludes('高数量媒体分页限制可见点位', galleryPaginationJs, 'visibleGalleryIndexes')
requireIncludes('高数量媒体显示当前位置', momentDetail, 'data-moment-gallery-position')
requireExcludes('原生图库不再引用 LightGallery', galleryJs, 'lightgallery')

requireIncludes('瀑布流保留原始 DOM 顺序', masonryJs, 'container.children')
requireIncludes('瀑布流批量读取卡片高度', masonryJs, 'const cardHeights = cards.map')
requireIncludes('瀑布流监听卡片尺寸变化', masonryJs, 'cardResizeObserver')
requireExcludes('瀑布流不再重排 DOM 节点', masonryJs, 'replaceChildren')
requireExcludes('瀑布流不生成伪列 class', masonryJs, "className = 'masonry-column'")
requireExcludes('瀑布流位置不做补间动画', feedCss, 'transition: top')
requireIncludes('首页全部卡片使用统一列宽', masonryJs, 'card.style.width = `${cardWidth}px`')
requireIncludes('首页双栏从顶部同时起排', masonryJs, 'new Array(columnCount).fill(0)')
requireExcludes('手机端不再提升全宽焦点卡', masonryJs, 'function featuredMobileCard')
requireExcludes('首页样式不再包含跨栏卡片', cardsCss, '[data-masonry-featured]')

requireIncludes('纯文字瞬间使用轻量表面', cardsCss, '.moment-card--text .moment-card-body')
requireIncludes('瞬间媒体卡片无外框', cardsCss, 'background: transparent;')
requireIncludes('卡片日期使用独立信息层', momentCard, 'class="moment-card-date"')
requireExcludes('卡片日期不挤占互动统计区', momentCard.match(/<div class="moment-stats"[^>]*>([\s\S]*?)<\/div>/)?.[1] || '', '<time')
requireMatches('窄卡片作者保留可读宽度并允许元信息换行', cardsCss, /\.moment-card-meta\s*\{[^}]*flex-wrap:\s*wrap;[\s\S]*?\.moment-owner\s*\{[^}]*min-width:\s*min\(68px,\s*100%\);[^}]*flex:\s*1 1 68px;[\s\S]*?\.moment-stats\s*\{[^}]*max-width:\s*100%;[^}]*flex-wrap:\s*wrap;/)
requireMatches('卡片互动保持独立宽度', cardsCss, /\.moment-stats\s*\{[^}]*flex:\s*0 0 auto;/)
requireMatches('桌面导航宽度为240px', shellCss, /\.xhs-sidebar\s*\{[^}]*width:\s*240px;/)
requireMatches('紧凑桌面导航宽度为220px', shellCss, /:root\[data-sidebar-density=['"]compact['"]\] \.xhs-sidebar\s*\{[^}]*width:\s*220px;/)
requireIncludes('点赞状态有明确视觉反馈', actionsCss, '.upvote-button.is-upvoted')
requireIncludes('详情正文支持长内容换行', proseCss, 'overflow-wrap')
requireIncludes('暗亮色切换使用独立时长', tokensCss, '--duration-theme: 520ms')
requireIncludes('View Transition 使用主题时长', baseCss, 'animation-duration: var(--duration-theme)')
requireIncludes('减少动态偏好有降级处理', baseCss, 'prefers-reduced-motion')

for (const template of ['author.html', 'error/404.html', 'error/4xx.html', 'error/5xx.html', 'error/error.html']) {
  requireFile(`生成模板存在：${template}`, `templates/${template}`)
  if (template.startsWith('error/')) requireIncludes(template + ' 共用配色逻辑', read('templates/' + template), 'ensureContrast')
}

const generatedAssets = existsSync(join(root, 'templates/assets'))
  ? readdirSync(join(root, 'templates/assets'))
  : []
checks.push({
  label: '构建产物不包含已移除的 LightGallery',
  passed: generatedAssets.every((name) => !/lightgallery|^lg-/i.test(name)),
})

const themeRuntimeSource = [layout, mainJs, sheetJs, galleryJs, momentDetail, postDetail].join('\n')
checks.push({
  label: '主题运行源码不包含 AI 助手接入',
  passed: !/ai-assistant|rag-ui|人工智能助手/i.test(themeRuntimeSource),
})

const failed = checks.filter((check) => !check.passed)
if (failed.length) {
  console.error('主题契约验证失败：')
  failed.forEach((check) => console.error(`- ${check.label}`))
  process.exit(1)
}

console.log(`主题契约验证通过：${checks.length} 项`)
