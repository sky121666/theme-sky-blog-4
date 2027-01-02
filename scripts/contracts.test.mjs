import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { parse } from 'yaml'

const root = process.cwd()
const read = (file) => readFileSync(join(root, file), 'utf8')

function nestedFields(schema) {
  return schema.flatMap((field) => field.$formkit === 'group' ? [field, ...nestedFields(field.children)] : [field])
}

function messages(file) {
  const result = new Map()
  read(file).split(/\r?\n/).forEach((line, index) => {
    if (!line || line.startsWith('#')) return
    const separator = line.indexOf('=')
    assert.notEqual(separator, -1, `${file}:${index + 1} 缺少 =`)
    const key = line.slice(0, separator).trim()
    assert.ok(key, `${file}:${index + 1} 缺少 key`)
    assert.ok(!result.has(key), `${file}:${index + 1} 重复 key: ${key}`)
    result.set(key, line.slice(separator + 1))
  })
  return result
}

test('主题元数据、依赖和版本一致', () => {
  const theme = parse(read('theme.yaml'))
  const packageJson = JSON.parse(read('package.json'))
  assert.equal(theme.metadata.name, 'theme-sky-blog-4')
  assert.equal(theme.spec.displayName, 'sky blog4')
  assert.equal(read('README.md').match(/<h1\b[^>]*>([^<]+)<\/h1>/)?.[1], theme.spec.displayName)
  assert.equal(read('public/assets/images/theme-icon.svg').match(/aria-label="([^"]+)"/)?.[1], theme.spec.displayName)
  assert.equal(theme.spec.version, packageJson.version)
  assert.deepEqual(packageJson.dependencies, { swup: '4.10.0' })
  assert.match(read('THIRD_PARTY_NOTICES.md'), /Swup 4\.10\.0/)
  assert.equal(packageJson.license, 'GPL-3.0-only')
  assert.equal(theme.spec.requires, '>=2.28.1')
  assert.match(theme.spec.version, /^\d+\.\d+\.\d+(?:-cs[1-9]\d*)?$/)
  assert.ok(read('CHANGELOG.md').includes('## ' + theme.spec.version + ' '))
})

test('发布前先验包，自动发布至 Halo 应用市场并同步 README', () => {
  const workflow = parse(read('.github/workflows/cd.yaml'))
  const { publish } = workflow.jobs
  assert.deepEqual(workflow.on.release.types, ['published'])
  assert.equal(publish.needs, 'verify')
  assert.equal(publish.with['node-version'], read('.node-version').trim())
  assert.equal(publish.with['app-id'], 'app-cnlahebh')
  assert.equal(publish.with['skip-appstore-release'], undefined)
  assert.equal(publish.with['sync-github-readme'], true)
  assert.equal(publish.secrets['halo-pat'], '${{ secrets.HALO_PAT }}')
  assert.deepEqual(workflow.jobs['verify-upload'].needs, ['verify', 'publish'])
})

test('新装使用本站标题，备案号码与开关保持空白和关闭', () => {
  const { forms } = parse(read('settings.yaml')).spec
  const fields = (group) => Object.fromEntries(forms.find((form) => form.group === group)
    .formSchema.map(({ name, value }) => [name, value]))
  const appearance = forms.find(form => form.group === 'appearance').formSchema
  const brand = appearance.find(field => field.name === 'brand')
  assert.deepEqual(brand.children.find(field => field.name === 'text').value, { title: '', subtitle: '' })
  const footer = fields('footer')
  assert.equal(footer.show_record, false)
  assert.equal(footer.show_public_security, false)
  assert.equal(footer.record_number, '')
  assert.equal(footer.public_security_number, '')
})

test('后台保留五个短分组，外观分区只切换视图', () => {
  const settings = parse(read('settings.yaml'))
  const groups = settings.spec.forms
  assert.deepEqual(groups.map(({ group, label }) => [group, label]), [
    ['appearance', '外观'], ['content', '首页'], ['navigation', '导航'], ['behavior', '功能'], ['footer', '备案'],
  ])
  const appearance = groups[0].formSchema
  const tabs = appearance.find(field => field.id === 'sky4_section')
  assert.equal(tabs.ignore, true)
  assert.equal(tabs.name, undefined)
  assert.deepEqual(tabs.options.map(option => option.label), ['配色', '标识', '布局'])
  assert.equal(tabs.value, 'colors')
  for (const { value } of tabs.options) {
    assert.ok(appearance.some(field => field.if?.includes(`$get(sky4_section).value === '${value}'`)))
  }
  const brand = appearance.find(field => field.name === 'brand')
  const display = brand.children.find(field => field.name === 'display')
  assert.deepEqual(display.options.map((option) => option.value), ['logo', 'text', 'image'])
  assert.equal(display.value, 'text')
  const brandHtml = read('src/partials/brand.html')
  const settingsText = read('settings.yaml')
  assert.match(brandHtml, /data-brand-svg/)
  assert.match(brandHtml, /darkImageUrl=\$\{useImage and #strings\.isEmpty\(imageUrl\) \? #strings\.trim\(site\.darkLogo \?: ''\) : ''\}/)
  assert.doesNotMatch(brandHtml, /toString\(\)|darkLogo=/)
  assert.match(read('src/css/components/brand.css'), /html\.dark \.brand-image--dark\s*\{\s*display: block/)
  assert.match(settingsText, /\.sky4-nav \.drag-handle \+ button\b/)
  assert.match(settingsText, /\.sky4-nav \.drag-handle \+ button \+ button/)
  assert.doesNotMatch(settingsText, /:is\(div, button\)|svg:last-child/)
  assert.match(settingsText, /--ui-color-foreground/)
  assert.match(settingsText, /\[data-theme="dark"\]/)
  assert.doesNotMatch(settingsText, /\$formkit:\s*checkbox/)
  assert.doesNotMatch(read('src/partials/brand.html'), /th:utext="\$\{brandLogo/)
  assert.doesNotMatch(read('src/partials/layout.html'), /th:style="\|--brand-/)
  assert.match(read('src/partials/theme-mode.html'), /colorPattern/)
  assert.match(read('src/partials/theme-mode.html'), /ensureContrast/)
  assert.match(read('src/partials/theme-mode.html'), /--brand-interactive-light/)
})

test('标识和布局仅使用外观子组，默认值由子控件提供', () => {
  const appearance = parse(read('settings.yaml')).spec.forms.find(form => form.group === 'appearance')
  // Halo 只提取表单第一层同时带 name 和 value 的默认项。
  const keys = appearance.formSchema.filter(field => field.name && 'value' in field).map(field => field.name)
  assert.deepEqual(keys, ['color_scheme', 'palette', 'primary_color', 'secondary_color', 'highlight_color'])
  for (const name of ['brand', 'layout']) {
    const panel = appearance.formSchema.find(field => field.name === name)
    assert.equal(panel.key, `sky4-${name}`)
    assert.equal(panel.preserve, true)
    assert.doesNotMatch(JSON.stringify(panel), /edited|state\.dirty/)
    const template = read(`src/partials/${name}.html`)
    assert.ok(template.includes(`theme.config.appearance?.${name}`))
    assert.doesNotMatch(template, /legacyBrand|edited|theme\.config\.(brand|layout)|'mark'|'combined'|brand_(display|name|subtitle|logo)|logo_url/)
  }
  const layout = read('src/partials/layout.html')
  assert.ok(layout.includes("data-sidebar-density=${density?.sidebar_density == 'compact' ? 'compact' : 'balanced'}"))
  assert.ok(layout.includes("data-feed-density=${density?.feed_density == 'compact' ? 'compact' : 'balanced'}"))
  assert.doesNotMatch(layout, /data-(sidebar|feed)-density=\${theme\.config\.appearance\?\.layout}/)
  assert.ok(read('src/partials/brand.html').includes("brandDisplay=${brand?.display == 'logo' or brand?.display == 'image' ? brand.display : 'text'}"))
  const density = appearance.formSchema.find(field => field.name === 'layout')
  assert.deepEqual(density.children.filter(field => field.$formkit === 'radio').map(field => [field.name, field.value]), [
    ['sidebar_density', 'balanced'], ['feed_density', 'balanced'],
  ])
})

test('标识和布局子控件的键稳定且唯一', () => {
  const appearance = parse(read('settings.yaml')).spec.forms.find(form => form.group === 'appearance')
  for (const name of ['brand', 'layout']) {
    const fields = appearance.formSchema.find(field => field.name === name).children
    const keys = fields.map(field => field.key)
    assert.ok(keys.every(Boolean), `${name} 的条件控件和相邻输入都需要稳定的 key`)
    assert.equal(new Set(keys).size, fields.length)
  }
})

test('按需显示的设置保留原值，字段引用只读取本组控件', () => {
  const { forms } = parse(read('settings.yaml')).spec
  for (const { formSchema } of forms) {
    const fields = nestedFields(formSchema)
    for (const siblings of [formSchema, ...fields.filter(field => field.$formkit === 'group').map(field => field.children)]) {
      const names = siblings.map(field => field.name).filter(Boolean)
      assert.equal(new Set(names).size, names.length, '同组存在重复字段')
    }
    const ids = new Set(fields.map((field) => field.id).filter(Boolean))
    for (const field of fields) {
      if (field.if) assert.equal(field.preserve, true, field.name)
      for (const [, id] of JSON.stringify(field).matchAll(/\$get\((\w+)\)/g)) {
        assert.ok(ids.has(id), `设置引用了不存在的字段 ${id}`)
      }
    }
  }
})

test('默认显示四个可排序的栏目，内置链接和图标与前台一致', () => {
  const { forms } = parse(read('settings.yaml')).spec
  const fields = forms.find(form => form.group === 'navigation').formSchema
  const list = fields.find(field => field.name === 'items')
  assert.equal(list.$formkit, 'array')
  assert.equal(list.max, 4)
  assert.equal(list.min, 0)
  assert.equal(list.__raw__sectionsSchema.label.children[1].children, '$: $value.length + "/4"')
  assert.equal(list.children.find(field => field.name === 'blank').label, '新窗口')
  assert.deepEqual(list.itemLabels.map(item => item.label), ['$value.icon', '$value.name', '$value.href'])
  assert.deepEqual(list.value.map(({ name, href }) => [name, href]), [
    ['首页', '/'], ['文章', '/archives'], ['分类', '/categories'], ['标签', '/tags'],
  ])
  assert.deepEqual(list.children.map(item => item.name), ['name', 'href', 'icon', 'blank'])
  assert.ok(list.children.find(item => item.name === 'icon')['value-only'])
  const [, [rule, ...prefixes]] = list.children.find(item => item.name === 'href').validation
  assert.equal(rule, 'starts_with')
  assert.deepEqual(prefixes, ['/', 'https://', 'http://', 'mailto:', 'tel:'])
  for (const prefix of prefixes) assert.ok(read('src/partials/layout.html').includes(`startsWith('${prefix}')`))
  const template = read('src/partials/navigation-items.html')
  for (const [index, item] of list.value.entries()) {
    const section = ['home', 'archives', 'categories', 'topics'][index]
    const geometry = template.split(`th:case="'${section}'">`)[1].split('</g>')[0].trim().replace(/>\s+</g, '><')
    assert.ok(item.icon.includes(geometry), `默认图标与前台不一致 ${section}`)
    assert.equal(item.blank, false)
  }
})

test('清空列表后按实际路径恢复本地化标题和 Halo 路由', () => {
  const layout = read('src/partials/layout.html')
  const template = read('src/partials/navigation-items.html')
  assert.match(layout, /fallbackNav \? \{ '\/', '\/archives', '\/categories', '\/tags' \}/)
  for (const route of ['archives', 'categories', 'tags']) {
    assert.ok(layout.includes(`'/${route}': site.routes.${route}Uri`))
  }
  // SpEL 在 Map 的 [] 中把裸标识符当字面键，动态路径必须明确取上下文变量。
  for (const map of ['presetRoutes', 'presetTitles', 'presetLabels']) {
    assert.ok(template.includes(`${map}[#root.navPath]`), map)
  }
})

test('站点菜单为可选同步项，保留两套配置，无菜单单选组', () => {
  const { forms } = parse(read('settings.yaml')).spec
  const schema = name => forms.find(form => form.group === name).formSchema
  const nav = schema('navigation').filter(item => item.$formkit)
  assert.deepEqual(nav.map(item => [item.name, item.$formkit]), [
    ['sync_menu', 'switch'], ['items', 'array'], ['menu', 'menuSelect'],
  ])
  assert.equal(nav[0].value, false)
  assert.equal(nav[0].label, '使用站点菜单')
  assert.equal(nav[2].autoSelect, false)
  assert.equal(nav[2].clearable, true)
  assert.equal(nav[1].__raw__sectionsSchema.outer.attrs.hidden, '$get(sky4_sync_menu).value === true')
  assert.equal(nav[2].__raw__sectionsSchema.outer.attrs.hidden, '$get(sky4_sync_menu).value !== true')
  assert.deepEqual(schema('behavior').filter(item => item.$formkit).map(item => item.name),
    ['show_search', 'show_login', 'show_theme_toggle', 'show_comments', 'show_upvotes', 'show_share', 'show_music_player'])
  assert.doesNotMatch(read('settings.yaml') + read('src/partials/navigation-items.html'), /show_about|show_topics/)
  const icons = parse(read('annotation-setting.yaml'))
  assert.deepEqual(icons.spec.targetRef, { group: '', kind: 'MenuItem' })
  assert.equal(icons.spec.formSchema[0].$formkit, 'iconify')
  assert.equal(icons.spec.formSchema[0].name, 'icon')
  assert.match(read('src/partials/navigation-items.html'), /#annotations.get\(entry\['source'\], 'icon'\)/)
  assert.doesNotMatch(read('src/partials/navigation-items.html'), /th:utext/)
})

test('互动开关同时控制列表计数、详情、作者分享', () => {
  const card = read('src/partials/moment-card.html')
  for (const file of ['src/partials/moment-card.html', 'src/moment.html']) {
    assert.match(read(file), /showComments and commentCount > 0/)
  }
  for (const file of ['src/post.html', 'src/moment.html', 'src/partials/profile-header.html']) {
    assert.match(read(file), /th:if="\$\{showShare\}"/)
  }
  assert.match(card, /th:if="\$\{showVotes\}"/)
  assert.match(read('src/partials/post-card.html'), /showVotes and post.stats/)
})

test('设置图示从主题加载，强调色预览与前台配色一致', () => {
  const { forms } = parse(read('settings.yaml')).spec
  const prefix = '/themes/' + parse(read('theme.yaml')).metadata.name + '/'
  const layout = read('src/partials/theme-mode.html')
  const choices = forms.flatMap(form => nestedFields(form.formSchema))
    .filter(field => field.$formkit === 'radio' && field.__raw__sectionsSchema?.label)
  assert.deepEqual(choices.map(field => field.name), ['color_scheme', 'palette', 'display', 'sidebar_density', 'feed_density'])
  const palette = choices.find((field) => field.name === 'palette')
  assert.equal(palette.value, 'custom')
  for (const field of choices) {
    assert.ok(field.options.some((option) => option.value === field.value))
    for (const { value, render } of field.options) {
      assert.ok(render.startsWith(prefix + 'assets/settings/'), render)
      const svg = read('public/' + render.slice(prefix.length))
      assert.match(svg, /^<svg\b/)
      if (field === palette && value !== 'custom') {
        const colors = [...svg.matchAll(/fill="(#[a-f\d]{6})"/gi)].map((match) => match[1])
        assert.equal(colors.length, 3)
        assert.ok(layout.includes(`${value}: ['${colors.join("', '")}']`), value)
      }
    }
  }
})

test('移动 App 壳层保留独立导航、备案与可靠滚动锁', () => {
  const layout = read('src/partials/layout.html')
  const legalRecords = read('src/partials/legal-records.html')
  const shell = read('src/css/layout/shell.css')
  const base = read('src/css/foundation/base.css')
  assert.equal(layout.match(/<include src="legal-records\.html"><\/include>/g)?.length, 2)
  assert.match(layout, /class="mobile-legal-footer lg:hidden"/)
  assert.match(legalRecords, /name|recordNumber/)
  assert.match(legalRecords, /publicSecurityNumber/)
  assert.match(shell, /\.mobile-legal-footer/)
  assert.match(shell, /@media \(min-width: 1024px\)[\s\S]*\.mobile-legal-footer \{ display: none; \}/)
  assert.match(base, /body\.no-scroll \{ overflow: hidden; \}/)
  assert.doesNotMatch(base, /body\.no-scroll\s*,/)
})

test('中英文国际化 key 完全一致', () => {
  const fallback = messages('i18n/default.properties')
  const chinese = messages('i18n/zh_CN.properties')
  const english = messages('i18n/en_US.properties')
  assert.deepEqual([...chinese.keys()], [...fallback.keys()])
  assert.deepEqual([...english.keys()], [...fallback.keys()])
  for (const [key, value] of english) assert.ok(value.trim(), `英文翻译为空：${key}`)
  for (const [key, value] of english) {
    assert.doesNotMatch(value, /(?<!')'(?!')/, `英文 MessageFormat 单引号需写成两个：${key}`)
  }

  const placeholderSignature = (value, file, key) => [...value.matchAll(/\{([^{}]+)\}/g)]
    .map((match) => {
      assert.match(match[1], /^\d+(?:,[^{}]+)?$/, `${file} 的 ${key} 必须使用 MessageFormat 数字占位符`)
      return match[1].split(',')[0]
    })
    .sort()

  for (const [key, value] of fallback) {
    const expected = placeholderSignature(value, 'i18n/default.properties', key)
    assert.deepEqual(
      placeholderSignature(chinese.get(key), 'i18n/zh_CN.properties', key),
      expected,
      `中文占位符不一致：${key}`,
    )
    assert.deepEqual(
      placeholderSignature(english.get(key), 'i18n/en_US.properties', key),
      expected,
      `英文占位符不一致：${key}`,
    )
  }
})

test('Halo 必需路由和错误模板齐全', () => {
  const templates = [
    'index.html', 'post.html', 'page.html', 'archives.html', 'category.html',
    'categories.html', 'tag.html', 'tags.html', 'author.html', 'moment.html', 'moments.html',
    'error/404.html', 'error/4xx.html', 'error/5xx.html', 'error/error.html',
  ]
  templates.forEach((file) => assert.doesNotThrow(() => read(`src/${file}`), file))
  const categories = read('src/categories.html')
  const grid = read('src/partials/topic-grid.html')
  assert.match(categories, /topics=\$\{categories\}/, 'Halo 分类集合路由直接提供 List')
  assert.match(categories, /<include src="topic-grid.html"/)
  assert.match(grid, /topic : \$\{topics\}/)
  assert.doesNotMatch(categories + grid, /(?:categories|topics)\.(?:items|hasPrevious|hasNext|prevUrl|nextUrl)/)
})

test('标签与分类共用服务端计数，文章单位只在读屏时出现', () => {
  const tags = read('src/tags.html')
  const grid = read('src/partials/topic-grid.html')
  assert.match(tags, /topics=\$\{tags\.\?\[postCount > 0\]\}/)
  assert.match(tags, /<include src="topic-grid.html"/)
  assert.match(grid, /--peak: \$\{counts\[#lists.size\(counts\) - 1\]\}/)
  assert.match(grid, /data-post-count=\$\{count\}.*--bar: \$\{count\}/)
  assert.match(grid, /class="sr-only" th:text="#\{article.count\(\$\{count\}\)\}"/)
  assert.match(grid, /aria-hidden="true" th:text="\$\{count\}"/)
  assert.match(grid, /class="topic-summary [^"]*">\s*<span [^>]*topic.spec.displayName[^>]*>[^<]*<\/span>\s*<span [^>]*\$\{count\}/)
  assert.match(read('src/css/pages/halo-pages.css'), /max\(1, var\(--peak\)\)/)
})

test('追加分页时视频角标与描述以瞬间标识配对', () => {
  const id = 'video-info-${moment.metadata.name}'
  assert.ok(read('src/partials/video-badge.html').includes('th:id="|' + id + '|"'))
  for (const path of ['src/partials/moment-card.html', 'src/author.html']) {
    const link = read(path).split('aria-describedby=')[1]?.split('"')[0]
    assert.ok(link?.includes('|' + id + '|'), path)
  }
})

test('PluginMoments 媒体与缺失作者分支具有安全降级', () => {
  const card = read('src/partials/moment-card.html')
  const detail = read('src/moment.html')
  for (const type of ['PHOTO', 'VIDEO', 'AUDIO', 'POST']) {
    assert.match(card, new RegExp(`medium\\.type\\.name == '${type}'`), `卡片缺少 ${type} 分支`)
    assert.match(detail, new RegExp(`medium\\.type\\.name == '${type}'`), `详情缺少 ${type} 分支`)
  }
  for (const template of [card, detail]) {
    assert.match(template, /moment\.owner\?\.displayName \?: #messages\.msg\('common\.anonymous'\)/)
    assert.match(template, /moment\.owner != null/)
    assert.match(template, /moment\.owner\?\.displayName/)
  }
  assert.match(detail, /<halo:comment group="moment\.halo\.run" kind="Moment"/)
  assert.match(detail, /data-upvote-group="moment\.halo\.run"/)
  for (const template of [card, detail]) {
    assert.match(template, /moment\.stats\.approvedComment != null \? moment\.stats\.approvedComment/)
    assert.match(template, /class="(?:content-action-button )?moment-comment-count"/)
    assert.doesNotMatch(template, /◌/)
  }
  assert.doesNotMatch(card, /moment\.stats\.totalComment > 0/)
  assert.doesNotMatch(detail, /moment\.stats\.totalComment == 0/)
})

test('PluginMoments 1.20.1 详情与弹层安全渲染心情天气与后续记录，列表卡片零噪声', () => {
  const detail = read('src/moment.html')
  const list = read('src/moments.html')
  const card = read('src/partials/moment-card.html')
  const cardsCss = read('src/css/components/cards.css')

  for (const template of [detail, list, card]) {
    assert.match(template, /@halo-contract plugin=PluginMoments\b[^\n]*contract=1\.20\.1/)
  }

  assert.match(detail, /emotion=\$\{moment\.spec\?\.emotion\}/)
  assert.match(detail, /class="moment-emotion"/)
  assert.match(detail, /th:text="\$\{emotion\.mood\}"/)
  assert.match(detail, /th:text="\$\{emotion\.location\}"/)
  assert.match(detail, /th:title="\$\{emotion\.weatherSource == 'open-meteo'\} \? #\{moment\.weatherSourceOpenMeteo\} : null"[\s\S]*?th:text="\$\{emotion\.weather\}"/)

  assert.match(detail, /th:if="\$\{moment\.spec\?\.followUps != null and !#lists\.isEmpty\(moment\.spec\.followUps\)\}"\s+class="moment-follow-ups"\s+th:aria-label="#\{moment\.followUps\}"/)
  assert.match(detail, /<ol class="moment-follow-up-list">/)
  assert.match(detail, /th:datetime="\$\{followUp\.createdAt\}"/)
  assert.match(detail, /th:text="\$\{followUp\.content\}"/)
  assert.doesNotMatch(detail, /th:utext="[^"]*(?:emotion|followUp)/)

  assert.doesNotMatch(card, /moment-emotion|moment-follow-ups|followUps/)
  assert.match(cardsCss, /\.moment-emotion\s*\{/)
  assert.match(cardsCss, /\.moment-follow-ups\s*\{/)
  assert.match(cardsCss, /\.moment-follow-up-content\s*\{[^}]*white-space:\s*pre-wrap;/)
})

test('插件契约版本与依赖基线明确记录', () => {
  const contract = read('docs/plugin-adaptation.md')
  const versions = {
    PluginMoments: ['1.20.1', '1.20.1'],
    PluginCommentWidget: ['3.6.0', '3.6.0'],
    PluginSearchWidget: ['1.8.0', '1.8.0'],
    shiki: ['1.5.2', '1.5.2'],
    PluginLinks: ['2.6.0', '2.6.0'],
    'plugin-ncm': ['1.0.13', '1.0.10'],
    PluginLightGallery: ['1.2.1', '1.2.1'],
    'seo-tools': ['1.12.1', '1.12.0'],
  }
  for (const [name, [contractVersion, testedVersion]] of Object.entries(versions)) {
    const row = contract.split('\n').find(line => line.startsWith('| `' + name + '` |'))
    assert.deepEqual(row?.split('|').slice(3, 5).map(cell => cell.trim()), [contractVersion, testedVersion], name)
  }
  const stampExpected = {
    ...Object.fromEntries(Object.entries(versions).map(([name, [contractVersion]]) => [name, contractVersion])),
    'plugin-katex': '3.1.1',
  }
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : [full]
  })
  const stamps = []
  for (const file of walk(join(root, 'src'))) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(/@halo-contract\s+plugin=([^\s]+)\s+surface=[^\s]+\s+contract=([^\s*]+)/g)) {
      stamps.push({ file: file.slice(root.length + 1), plugin: match[1], version: match[2] })
    }
  }
  assert.ok(stamps.length >= 25)
  for (const stamp of stamps) {
    assert.equal(stamp.version, stampExpected[stamp.plugin], `${stamp.file} @halo-contract ${stamp.plugin}`)
  }
  assert.match(contract, /ai-assistant.*disabled/)
  assert.match(contract, /swup:page:view/)
  assert.match(contract, /ncm:swup-ready/)
  assert.match(contract, /Halo Pro 2\.28\.1/)
  assert.match(contract, /Halo `2\.28\.2`/)
  assert.match(contract, /plugin-katex 3\.1\.1/)
})

test('评论区使用公开变量弱化静态边界并保留插件聚焦态', () => {
  const base = read('src/css/foundation/base.css')
  const interaction = read('src/css/runtime/interaction.css')
  const cards = read('src/css/components/cards.css')
  assert.match(base, /--halo-cw-muted-1-color:\s*color-mix\(in srgb, var\(--color-line\) 64%, transparent\)/)
  assert.match(interaction, /comment-widget\s*\{[\s\S]*--halo-cw-primary-1-color:[\s\S]*--halo-cw-muted-1-color:/)
  assert.match(interaction, /\.post-comments\s*\{[\s\S]*border-top:\s*1px solid color-mix\(in srgb, var\(--color-line\) 44%, transparent\)/)
  assert.match(cards, /\.moment-comments\s*\{[\s\S]*border-top:\s*1px solid color-mix\(in srgb, var\(--color-line\) 44%, transparent\)/)
  assert.doesNotMatch(read('src/js/plugin-widgets.js'), /shadowRoot/)
})

test('开关控制两套工具栏，详情复用服务端实际返回的操作和评论', () => {
  const layout = read('src/partials/layout.html')
  assert.equal(layout.match(/th:if="\$\{showSearch or showLogin or showMode\}"/g)?.length, 2)
  for (const name of ['showSearch', 'showLogin', 'showMode']) {
    assert.ok(read('src/partials/utility-items.html').includes('th:if="${' + name + '}"'))
  }
  assert.match(read('src/post.html'), /showVotes or showShare/)
  assert.match(read('src/post.html'), /haloCommentEnabled and showComments and post\.spec\.allowComment != false/)
  assert.match(read('src/page.html'), /haloCommentEnabled and showComments and singlePage.spec.allowComment != false/)
  assert.match(read('src/moment.html'), /showShare or showVotes or \(showComments and commentCount > 0\)/)
  assert.match(read('src/partials/moment-card.html'), /showComments \? commentCount : null/)
  for (const file of ['detail', 'detail-loader', 'sheet']) {
    assert.doesNotMatch(read('src/js/' + file + '.js'), /<button[^>]+data-(share|upvote)|<halo:comment/)
  }
})

test('错误页在 Thymeleaf 内联阶段为缺失的配色配置提供默认值', () => {
  const html = read('src/partials/error-appearance.html')
  for (const [key, fallback] of Object.entries({
    color_scheme: 'auto', palette: 'custom', primary_color: '', secondary_color: '', highlight_color: '',
  })) {
    assert.ok(html.includes("/*[[${colors?." + key + " ?: '" + fallback + "'}]]*/"), key)
  }
})

test('备案开关开启时显示所有非空号码，包括以“示例”开头的旧值', () => {
  const html = read('src/partials/legal-records.html')
  assert.doesNotMatch(html, /示例|startsWith|endsWith|contains|th:unless/)
  const conditions = [...html.matchAll(/th:if="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(conditions, [
    '${footer?.show_record == true and !#strings.isEmpty(recordNumber)}',
    '${footer?.show_public_security == true and !#strings.isEmpty(publicSecurityNumber)}',
  ])
  for (const [name, variable] of [['record', 'recordNumber'], ['public_security', 'publicSecurityNumber']]) {
    assert.ok(html.includes(variable + "=\${#strings.trim(footer?." + name + "_number ?: '')}"))
    assert.ok(html.includes('class="legal-record-label" th:text="${' + variable + '}"'))
  }
})

test('备案只接受 HTTP(S)，默认查询链接及图标在无脚本时也保留', () => {
  const html = read('src/partials/legal-records.html')
  const schema = parse(read('settings.yaml')).spec.forms.find(f => f.group === 'footer').formSchema
  for (const name of ['record', 'public_security']) {
    const field = key => schema.find(f => f.name === name + '_' + key)
    assert.equal(field('icon').$formkit, 'iconify')
    assert.equal(field('icon').format, 'svg')
    assert.equal(field('icon')['value-only'], true)
    assert.equal(field('icon').value, '')
    assert.equal(field('icon').preserve, true)
    assert.deepEqual(field('link').validation, [['starts_with', 'https://', 'http://']])
    assert.ok(html.includes('rawIcon=${footer?.' + name + '_icon}'))
  }
  assert.equal(html.split("#strings.trim((rawIcon instanceof T(java.util.Map) ? rawIcon['value'] : rawIcon) ?: '')").length - 1, 2)
  assert.equal(html.split('data-brand-svg=${#strings.isEmpty(icon) ? null : icon}').length - 1, 2)
  assert.equal(html.match(/<svg viewBox=/g)?.length, 2)
  assert.equal(html.match(/matches\(validLink\)/g)?.length, 2)
  assert.ok(html.includes('(?i)https?://'))
  assert.ok(html.includes("code.length() == 14 ? policeHome + '#/query/webSearch?code=' + code"))
  assert.ok(html.includes("recordLink : 'https://beian.miit.gov.cn/'"))
  assert.doesNotMatch(html, /th:utext/)
  assert.match(read('src/js/main.js'), /async function mountPage[\s\S]*initialiseBrandIcons\(root\)/)
})

test('标识、导航图标兼容对象，空白标题与图片有非空回退', () => {
  const brand = read('src/partials/brand.html')
  assert.match(brand, /#strings.isEmpty\(siteTitle\) \? 'S' : siteTitle/)
  assert.match(brand, /#strings.isEmpty\(imageUrl\) \? #strings.trim\(site.logo/)
  assert.match(brand, /#strings.isEmpty\(subtitle\)/)
  for (const html of [brand, read('src/partials/navigation-items.html')]) {
    assert.match(html, /instanceof T\(java.util.Map\).+\['value'\]/)
  }
  assert.doesNotMatch(read('src/partials/layout.html'), /theme\.config\.appearance\./)
  assert.match(read('src/css/layout/feed.css'), /@media \(min-width: 640px\) \{\s*:root\[data-feed-density='compact'\] .masonry/)
})

test('主题不保留旧评论元素选择器和未集成插件样式', () => {
  for (const ext of ['css', 'js']) {
    const dir = join('src', ext)
    for (const file of readdirSync(dir, { recursive: true })) {
      if (file.endsWith('.' + ext)) assert.doesNotMatch(read(join(dir, file)), /\bhalo-comment\b/, file)
    }
  }
  assert.doesNotMatch(read('src/css/pages/halo-pages.css'), /\b(?:vote-block|lottery-card|contact-form)\b/)
})

test('评论分页冷加载在页面顶部同步挂载一次并保留原生模块', async t => {
  const { JSDOM } = await import('jsdom')
  const { initialiseCommentWidgets } = await import('../src/js/plugin-widgets.js')
  const { window } = new JSDOM('<main><div id="comment-target"></div><script type="module" data-pjax></script></main>', { url: 'https://example.org/' })
  const { document, location } = window
  Object.assign(globalThis, { document, location })
  t.after(() => {
    window.close()
    delete globalThis.document
    delete globalThis.location
  })
  const panel = document.querySelector('main')
  const script = panel.querySelector('script')
  const target = panel.querySelector('div')
  const fields = 'name: "post-1", group: "content.halo.run", kind: "Post",'
  function mount(query, options = fields) {
    window.history.replaceState(null, '', '/' + query)
    script.textContent = `import { init } from "/plugins/PluginCommentWidget/assets/static/comment-widget.js"; init("#comment-target", { ${options} })`
    initialiseCommentWidgets(panel, document)
  }
  for (const query of ['', '?comment-page=0', '?comment-page=abc']) {
    mount(query)
    assert.equal(target.childElementCount, 0)
  }
  for (const options of ['kind: "Post", name: "a"', 'group: "", name: "a"', 'group: "", kind: "Post"', fields.replace('post-1', 'bad name')]) {
    mount('?comment-page=2', options)
    assert.equal(target.childElementCount, 0)
  }
  for (const group of ['content.halo.run', '']) {
    mount('?comment-page=2', fields.replace('content.halo.run', group))
    const widget = target.querySelector('comment-widget')
    assert.ok(widget)
    assert.deepEqual(['group', 'kind', 'name', 'version'].map(key => widget.getAttribute(key)), [group, 'Post', 'post-1', 'v1alpha1'])
    initialiseCommentWidgets(panel, document)
    assert.equal(target.childElementCount, 1)
    assert.equal(target.firstElementChild, widget)
    assert.equal(panel.querySelector('script[type="module"][data-pjax]'), script)
    widget.remove()
  }
})

test('PJAX 仅重构作用域内合法评论模块一次，加载失败恢复入口', async t => {
  const { JSDOM } = await import('jsdom')
  const { initialiseCommentWidgets } = await import('../src/js/plugin-widgets.js')
  const { window } = new JSDOM(`<div id="outer-target"></div><main class="moment-detail-side">
    <button disabled class="moment-comment-count"></button>
    <div class="moment-comments-body"><div id="target" class="target"></div></div>
    <script type="module" data-pjax></script></main>`)
  const { document } = window
  Object.assign(globalThis, { window, document })
  t.after(() => {
    window.close()
    delete globalThis.window
    delete globalThis.document
  })
  const panel = document.querySelector('main')
  const target = panel.querySelector('#target')
  const jump = panel.querySelector('button')
  const script = panel.querySelector('script')
  const incoming = document.implementation.createHTMLDocument()
  const url = '/plugins/PluginCommentWidget/assets/static/comment-widget.js?version=3.6.0'
  const fields = 'group: "", kind: "Moment", name: "test"'
  const valid = `import { init } from '${url}';
    init('#target', { ${fields}, });`
  for (const code of [
    valid.replace('import', '// import').replace('init(', 'alert(1); init('),
    'alert(1);' + valid, valid + 'alert(1)', valid.replace('init(', '/*x*/init('),
    valid.replace(url, '/other.js'), valid.replace('#target', '#outer-target'),
    valid.replace('#target', '.target'), valid.replace('#target', '#target.target'),
    valid.replace('});', '}, 1);'), valid.replace(fields + ',', ''),
    valid.replace('Moment', ''), valid.replace('test', ''), valid.replace('test', 'bad name'),
    ...['extra: "x"', 'version: "v2"', 'group: "x"'].map(field => valid.replace(fields, fields + ', ' + field)),
  ]) {
    script.textContent = code
    initialiseCommentWidgets(panel, incoming)
    assert.equal(document.head.querySelector('script'), null, code)
    assert.equal(target.dataset.cwBoot, undefined, code)
    assert.equal(document.querySelector('#outer-target').dataset.cwBoot, undefined, code)
    assert.equal(jump.disabled, true, code)
    assert.ok(script.isConnected, code)
  }
  script.textContent = valid
  panel.append(script.cloneNode(true))
  initialiseCommentWidgets(panel, incoming)
  assert.equal(panel.querySelector('script'), null)
  assert.equal(document.head.querySelectorAll('script').length, 1)
  const runtime = document.head.querySelector('script')
  const bootId = runtime.dataset.skyblog4CwRuntime
  assert.match(bootId, /^cw-\d+-\d+$/)
  assert.equal(
    runtime.textContent,
    `import{init}from"${url}";try{init("#target",{"group":"","kind":"Moment","name":"test"});}catch{const t=document.querySelector("#target");if(t)delete t.dataset.cwBoot;}finally{document.querySelector("script[data-skyblog4-cw-runtime=\\"${bootId}\\"]")?.remove();}`,
  )
  assert.equal(target.dataset.cwBoot, 'pending')
  assert.equal(jump.disabled, false)
  runtime.dispatchEvent(new window.Event('error'))
  assert.equal(jump.disabled, true)
  assert.equal(target.dataset.cwBoot, undefined)
  assert.equal(runtime.isConnected, false)
})

test('预览参数不改变手机评论邀请，其他查询仍直达讨论区', async t => {
  const { JSDOM } = await import('jsdom')
  const { prepareCommentInvite } = await import('../src/js/comment-invite.js')
  const { initialiseCommentWidgets } = await import('../src/js/plugin-widgets.js')
  const { window } = new JSDOM(`<main>
    <div class="sheet-toolbar"><a href="/moments/test">原文</a></div>
    <div class="moment-detail-layout"><div data-moment-gallery></div><div class="moment-detail-actions"></div>
      <section class="moment-comments" data-comment-invite-eligible="true">
        <button hidden data-comment-invite></button>
        <div data-comment-invite-body><div id="comment-target"></div>
          <script type="module" data-pjax>import { init } from "/plugins/PluginCommentWidget/assets/static/comment-widget.js?version=3.6.0"; init("#comment-target", { group: "moment.halo.run", kind: "Moment", name: "test" })</script>
        </div>
      </section>
    </div>
  </main>`, { url: 'https://example.org/' })
  window.matchMedia = () => ({ matches: true })
  const { document, location } = window
  Object.assign(globalThis, { window, document, location })
  t.after(() => {
    window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.location
  })
  const panel = document.querySelector('main')
  const section = panel.querySelector('section')
  const url = '/moments/test?preview-theme=theme-sky-blog-4'
  const observed = []
  window.ResizeObserver = globalThis.ResizeObserver = class {
    observe(target) { observed.push(target) }
  }
  t.after(() => { delete globalThis.ResizeObserver })
  for (const suffix of ['#halo-comment', '&page=2', '&comment-page=2']) {
    prepareCommentInvite(panel, url + suffix)
    assert.equal(section.hidden, false)
    assert.equal(observed.pop(), panel.querySelector('#comment-target'))
  }
  prepareCommentInvite(panel, url)
  assert.equal(section.hidden, true)
  assert.equal(panel.querySelector('button').hidden, false)
  initialiseCommentWidgets(panel, document)
  assert.equal(document.head.childElementCount, 0)
  const incoming = document.implementation.createHTMLDocument()
  initialiseCommentWidgets(panel, incoming)
  initialiseCommentWidgets(panel, incoming)
  assert.equal(document.head.querySelectorAll('script').length, 1)
})

test('Shiki 1.5.2 只增量包装目标页裸代码，保留其显示属性与排除语言', () => {
  const adapter = read('src/js/shiki.js')
  assert.match(adapter, /@halo-contract plugin=shiki /)
  assert.match(read('src/css/foundation/base.css'), /html:root\s*\{[^}]*--halo-search-widget-modal-bg-color: var\(--color-surface\)/)
})

test('正文图片模板保护原始文本块并覆盖四个正文入口', () => {
  const rich = read('src/partials/rich-content.html')
  assert.doesNotMatch(rich, /T\(java\.util\.Arrays\)/)
  for (const token of ['#lists.toList', '.subList(', '#strings.listJoin', 'script|style|textarea|template|noscript']) {
    assert.ok(rich.includes(token), token)
  }
  for (const file of ['post', 'page', 'moment', 'partials/moment-card']) {
    assert.match(read('src/' + file + '.html'), /<include src="rich-content.html"/)
  }
})

test('评论定位高亮使用亮暗两套配色', () => {
  const base = read('src/css/foundation/base.css')
  assert.match(base, /html:root\s*\{[^}]*--halo-cw-mark-bg-color: rgb\(250 204 21 \/ 35%\)/)
  assert.match(base, /html\.dark\s*\{[^}]*--halo-cw-mark-bg-color: rgb\(250 204 21 \/ 24%\)/)
})

test('客户端正文图片兜底保留无封面首图和显式加载策略', async t => {
  const { JSDOM } = await import('jsdom')
  const { window } = new JSDOM('<main class="sheet-content"></main>')
  globalThis.document = window.document
  t.after(() => {
    window.close()
    delete globalThis.document
  })
  const { initialiseContentRuntime } = await import('../src/js/content-runtime.js')
  const root = document.querySelector('main')
  for (const type of ['page-body', 'post-body', '']) {
    root.className = type ? '' : 'sheet-content'
    root.innerHTML = `<div class="prose-xhs ${type}"><img><img><img loading="eager" decoding="sync"><img data-no-lazy><img fetchpriority="high"></div>`
    initialiseContentRuntime(root)
    const [first, second, eager, optOut, high] = root.querySelectorAll('img')
    assert.equal(first.hasAttribute('loading'), false)
    assert.equal(second.getAttribute('loading'), 'lazy')
    assert.equal(second.getAttribute('decoding'), 'async')
    assert.equal(eager.getAttribute('loading'), 'eager')
    assert.equal(eager.getAttribute('decoding'), 'sync')
    assert.ok(!optOut.hasAttribute('loading') && !high.hasAttribute('loading'))
    root.insertAdjacentHTML('afterbegin', '<div class="post-hero"></div>')
    initialiseContentRuntime(root)
    assert.equal(first.getAttribute('loading'), 'lazy')
  }
})
