import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm, utimes } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import test from 'node:test'
import { isolatedSite, localPreview, pageUrl } from './lib/runtime-site.mjs'

const run = promisify(execFile)
const scripts = dirname(fileURLToPath(import.meta.url))
const js = 'import("./navigation-fixture.js"); import("./regions-fixture.js"); import("./profile-fixture.js"); import("./feed-fixture.js"); const more = "assets/feed-fixture.css"; import("./detail-fixture.js"); const css = "assets/detail-fixture.css"'
const navigation = 'export default 42'
const css = 'body { color: black; }'

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), 'skyblog4-gate-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

async function write(root, file, content) {
  await mkdir(dirname(join(root, file)), { recursive: true })
  await writeFile(join(root, file), content)
}

async function verify(script, root, env = {}) {
  try {
    const result = await run(process.execPath, [join(scripts, script)], {
      cwd: root,
      env: { ...process.env, ...env },
      timeout: 20000,
      maxBuffer: 1024 * 1024,
    })
    return { code: 0, output: result.stdout + result.stderr }
  } catch (error) {
    return { code: error.code, output: `${error.stdout || ''}${error.stderr || ''}` }
  }
}

test('共享站保留主题预览，外站链接与隔离写入不继承', () => {
  const base = new URL(localPreview)
  assert.equal(base.port, '8090')
  assert.equal(pageUrl('/archives?preview-theme=old&preview-theme=old', base).search, '?preview-theme=theme-sky-blog-4')
  assert.equal(pageUrl('https://example.org/post', base).search, '')
  assert.throws(() => isolatedSite(localPreview), /8090/)
  assert.throws(() => isolatedSite('http://127.0.0.1:8090'), /8090/)
  assert.equal(isolatedSite('http://localhost:18092').port, '18092')
})

test('运行态门禁实际请求资源并拒绝同名错误内容', async (t) => {
  const root = await workspace(t)
  await write(root, 'templates/assets/main-fixture.js', js)
  await write(root, 'templates/assets/navigation-fixture.js', navigation)
  await write(root, 'templates/assets/feed-fixture.js', 'export default 3')
  await write(root, 'templates/assets/feed-fixture.css', css)
  await write(root, 'templates/assets/regions-fixture.js', 'export default 2')
  await write(root, 'templates/assets/profile-fixture.js', 'export default 4')
  await write(root, 'templates/assets/detail-fixture.js', 'export default 1')
  await write(root, 'templates/assets/detail-fixture.css', css)
  await write(root, 'templates/assets/main-fixture.css', css)
  let mode = 'ok'
  const requests = []
  const server = createServer((request, response) => {
    requests.push(request.url)
    const url = new URL(request.url, 'http://localhost')
    response.setHeader('Content-Type', 'text/html')
    if (url.pathname === '/') {
      const jsUrl = mode === 'foreign' ? 'http://example.invalid/themes/theme-sky-blog-4/assets/main-fixture.js' : '/themes/theme-sky-blog-4/assets/main-fixture.js?v=0.1.1&amp;test=1'
      const cssTag = mode === 'missing-css' ? '' : '<link href="/themes/theme-sky-blog-4/assets/main-fixture.css?v=0.1.1">'
      const sidebar = mode === 'layout-map' ? '{&quot;sidebar_density&quot;:&quot;compact&quot;}' : 'compact'
      const feed = mode === 'invalid-feed-density' ? 'balanced-extra' : 'balanced'
      response.end(`<html data-sidebar-density="${sidebar}" data-feed-density="${feed}"><main id="page-root">${cssTag}<script src="${jsUrl}"></script><article data-moment-card data-moment-url="/moments/sample" data-comment-count="2"><a data-open-moment href="/moments/sample${url.search}">瞬间</a></article><a href="/moments?tag=sample">标签</a><a href="/moments/page/2">下一页</a></main></html>`)
    } else if (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
      const isJs = url.pathname.endsWith('.js')
      response.setHeader('Content-Type', isJs ? 'text/javascript' : 'text/css')
      if (url.pathname.endsWith('/navigation-fixture.js')) {
        response.end(mode === 'old-navigation' ? 'export default 0' : navigation)
        return
      }
      if (url.pathname.endsWith('/profile-fixture.js')) {
        response.end(mode === 'old-profile' ? '' : 'export default 4')
        return
      }
      if (url.pathname.endsWith('/regions-fixture.js')) {
        response.end(mode === 'old-regions' ? '' : 'export default 2')
        return
      }
      if (url.pathname.includes('/feed-fixture.')) {
        response.end(mode === (isJs ? 'old-feed' : 'old-feed-css') ? '' : (isJs ? 'export default 3' : css))
        return
      }
      if (url.pathname.includes('/detail-fixture.')) {
        response.end(mode === (isJs ? 'old-detail' : 'old-detail-css') ? '' : (isJs ? 'export default 1' : css))
        return
      }
      if (mode === '404' && isJs) response.statusCode = 404
      if (mode === 'html' && isJs) response.setHeader('Content-Type', 'text/html')
      if (mode === 'redirect' && isJs) {
        response.writeHead(302, { Location: '/redirect-target' })
        response.end()
      } else response.end(isJs ? (mode === 'mismatch' ? js.replace('fixture', 'changed') : js) : css)
    } else if (url.pathname === '/moments/rss.xml') {
      response.writeHead(308, { Location: '/feed/moments/rss.xml' })
      response.end()
    } else if (url.pathname === '/feed/moments/rss.xml') {
      response.end('<rss><channel><item>sample</item></channel></rss>')
    } else if (url.pathname.startsWith('/apis/')) {
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify(url.pathname.includes('/comments') ? { total: 2 } : { stats: { approvedComment: 2 } }))
    } else {
      response.end('<main id="page-root"><article data-moment-card data-moment-detail data-moment-gallery-image>PluginCommentWidget</article></main>')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const env = { SKYBLOG4_BASE_URL: `http://127.0.0.1:${server.address().port}`, SKYBLOG4_EXPECT_FIXTURES: '0' }

  await t.test('带版本与转义查询参数的相同资源通过', async () => {
    const result = await verify('verify-runtime.mjs', root, env)
    assert.equal(result.code, 0, result.output)
    assert.ok(requests.includes('/themes/theme-sky-blog-4/assets/main-fixture.js?v=0.1.1&test=1'))
    assert.match(result.output, /PASS 真页资源内容与本地 SHA-256 一致：main-fixture\.js/)
  })
  await t.test('只为同站 HTML 路由保留预览主题，分页不会被误当作瞬间', async () => {
    const preview = 'preview-theme=theme-sky-blog-4'
    requests.length = 0
    const result = await verify('verify-runtime.mjs', root, { ...env, SKYBLOG4_BASE_URL: env.SKYBLOG4_BASE_URL + '/?' + preview })
    assert.equal(result.code, 0, result.output)
    for (const path of ['/?', '/moments?', '/archives?', '/moments?tag=sample&', '/moments/sample?']) {
      assert.ok(requests.includes(path + preview), path)
    }
    assert.ok(!requests.some(url => url.startsWith('/moments/page/')))
    assert.ok(!requests.some(url => /^\/(?:apis|themes)\/|\.xml/.test(url) && url.includes(preview)))
  })
  for (const [scenario, expected] of [
    ['layout-map', /FAIL 首页 data-sidebar-density/],
    ['invalid-feed-density', /FAIL 首页 data-feed-density/],
    ['old-feed', /FAIL 真页资源内容与本地 SHA-256 一致：feed-fixture\.js/],
    ['old-feed-css', /FAIL 真页资源内容与本地 SHA-256 一致：feed-fixture\.css/],
    ['old-regions', /FAIL 真页资源内容与本地 SHA-256 一致：regions-fixture\.js/],
    ['old-profile', /FAIL 真页资源内容与本地 SHA-256 一致：profile-fixture\.js/],
    ['old-navigation', /FAIL 真页资源内容与本地 SHA-256 一致：navigation-fixture\.js/],
    ['old-detail', /FAIL 真页资源内容与本地 SHA-256 一致：detail-fixture\.js/],
    ['old-detail-css', /FAIL 真页资源内容与本地 SHA-256 一致：detail-fixture\.css/],
    ['mismatch', /FAIL 真页资源内容与本地 SHA-256 一致：main-fixture\.js.*本地/],
    ['404', /HTTP 404/],
    ['html', /资源类型错误：text\/html/],
    ['redirect', /FAIL 真页资源内容与本地 SHA-256 一致：main-fixture\.js/],
    ['missing-css', /FAIL 真页主资源同时包含 JS 与 CSS/],
    ['foreign', /主题主资源必须同源且不含凭据/],
  ]) {
    await t.test(`拒绝 ${scenario}`, async () => {
      mode = scenario
      const result = await verify('verify-runtime.mjs', root, env)
      assert.equal(result.code, 1, result.output)
      assert.match(result.output, expected)
    })
  }
  await t.test('本地资源缺失失败', async () => {
    mode = 'ok'
    await rm(join(root, 'templates/assets/main-fixture.js'))
    const result = await verify('verify-runtime.mjs', root, env)
    assert.equal(result.code, 1, result.output)
    assert.match(result.output, /FAIL 真页资源内容与本地 SHA-256 一致：main-fixture\.js.*ENOENT/)
  })
})

test('ZIP 门禁逐文件检查内容和运行文件集合', async (t) => {
  const root = await workspace(t)
  const files = {
    'package.json': '{"version":"0.1.1"}',
    'theme.yaml': 'metadata:\n  name: theme-sky-blog-4\nspec:\n  version: 0.1.1\n  logo: /themes/theme-sky-blog-4/assets/icon.svg\n',
    'settings.yaml': 'kind: Setting\n',
    'README.md': 'Fixture documentation\n',
    'LICENSE': 'Fixture license\n',
    'THIRD_PARTY_NOTICES.md': 'Fixture notices\n',
    'i18n/default.properties': 'title=Fixture\n',
    'i18n/zh_CN.properties': 'title=测试\n',
    'i18n/en_US.properties': 'title=Fixture\n',
    'templates/assets/main-fixture.js': js,
    'templates/assets/main-fixture.css': css,
    'templates/assets/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  }
  for (const template of ['index', 'post', 'moment', 'author', 'error/404', 'error/4xx', 'error/5xx', 'error/error']) {
    files[`templates/${template}.html`] = `<main>${template}</main>`
  }
  for (const [file, content] of Object.entries(files)) await write(root, file, content)
  const entries = Object.keys(files).filter((file) => file !== 'package.json').sort((a, b) => a.localeCompare(b, 'en'))
  const timestamp = new Date('2000-01-01T00:00:00Z')
  for (const file of entries) await utimes(join(root, file), timestamp, timestamp)
  await mkdir(join(root, 'dist'))
  await run('zip', ['-q', '-X', join(root, 'dist/theme-sky-blog-4-0.1.1.zip'), ...entries], { cwd: root, env: { ...process.env, TZ: 'UTC' } })

  await t.test('完整且一致的包通过', async () => {
    const result = await verify('verify-package.mjs', root)
    assert.equal(result.code, 0, result.output)
    assert.match(result.output, /全量文件内容一致/)
  })
  for (const file of ['templates/assets/main-fixture.js', 'templates/post.html', 'i18n/en_US.properties', 'README.md']) {
    await t.test(`拒绝过期内容 ${file}`, async () => {
      await write(root, file, `${files[file]}\nchanged`)
      const result = await verify('verify-package.mjs', root)
      assert.equal(result.code, 1, result.output)
      assert.ok(result.output.includes(`ZIP 内 ${file} 与工作区不一致`), result.output)
      await write(root, file, files[file])
    })
  }
  await t.test('拒绝缺少后台选项图示的安装包', async () => {
    await write(root, 'settings.yaml', 'render: /themes/theme-sky-blog-4/assets/settings/absent.svg\n')
    const result = await verify('verify-package.mjs', root)
    assert.equal(result.code, 1, result.output)
    assert.match(result.output, /ZIP 缺少设置预览：.*absent\.svg/)
    await write(root, 'settings.yaml', files['settings.yaml'])
  })
  await t.test('拒绝遗漏本地新增运行文件', async () => {
    await write(root, 'templates/page.html', '<main>New page</main>')
    const result = await verify('verify-package.mjs', root)
    assert.equal(result.code, 1, result.output)
    assert.match(result.output, /ZIP 缺少当前运行文件：templates\/page\.html/)
    await rm(join(root, 'templates/page.html'))
  })
  await t.test('拒绝打包工具附带的依赖锁文件', async () => {
    const file = 'pnpm-lock.yaml'
    const archive = 'dist/theme-sky-blog-4-0.1.1.zip'
    await write(root, file, 'lockfileVersion: 9\n')
    for (const entry of [...entries, file]) await utimes(join(root, entry), timestamp, timestamp)
    await rm(join(root, archive))
    await run('zip', ['-q', '-X', archive, ...[...entries, file].sort((a, b) => a.localeCompare(b, 'en'))],
      { cwd: root, env: { ...process.env, TZ: 'UTC' } })
    const result = await verify('verify-package.mjs', root)
    assert.equal(result.code, 1, result.output)
    assert.match(result.output, /ZIP 包含非运行文件：pnpm-lock\.yaml/)
    await run('zip', ['-qd', archive, file], { cwd: root })
    await rm(join(root, file))
  })
  await t.test('拒绝 ZIP 中残留的旧文件', async () => {
    await rm(join(root, 'templates/post.html'))
    const result = await verify('verify-package.mjs', root)
    assert.equal(result.code, 1, result.output)
    assert.match(result.output, /ZIP 包含工作区不存在的文件：templates\/post\.html/)
  })
})
