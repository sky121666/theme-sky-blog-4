import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm, utimes } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import test from 'node:test'

const run = promisify(execFile)
const scripts = dirname(fileURLToPath(import.meta.url))
const js = 'import("./navigation-fixture.js"); import("./regions-fixture.js"); import("./profile-fixture.js"); import("./feed-fixture.js"); const more = "assets/feed-fixture.css"; import("./detail-fixture.js"); const css = "assets/detail-fixture.css"'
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
