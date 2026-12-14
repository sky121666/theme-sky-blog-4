import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { parse } from 'yaml'

const root = process.cwd()
const themePath = join(root, 'theme.yaml')
const packagePath = join(root, 'package.json')
const theme = parse(readFileSync(themePath, 'utf8'))
const packageJson = JSON.parse(readFileSync(packagePath, 'utf8'))
const zipPath = join(root, 'dist', `${theme.metadata.name}-${theme.spec.version}.zip`)

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function unzip(args, encoding = 'utf8') {
  const result = spawnSync('unzip', args, { cwd: root, encoding, maxBuffer: 64 * 1024 * 1024 })
  if (result.error) throw result.error
  assert(result.status === 0, `unzip 失败：${String(result.stderr || result.stdout).trim()}`)
  return result.stdout
}

assert(existsSync(zipPath), `主题包不存在：${zipPath}`)
assert(packageJson.version === theme.spec.version, 'package.json 与 theme.yaml 版本不一致')
unzip(['-tqq', zipPath])

const entries = String(unzip(['-Z1', zipPath])).split(/\r?\n/).filter(Boolean)
const entrySet = new Set(entries)
const sortedEntries = [...entries].sort((first, second) => first.localeCompare(second, 'en'))
assert(entries.every((entry, index) => entry === sortedEntries[index]), 'ZIP 条目顺序不稳定')

const timestamps = [...String(unzip(['-ZTs', zipPath])).matchAll(/\b(\d{8}\.\d{6})\b/g)]
  .map((match) => match[1])
assert(timestamps.length === entries.length, '无法读取全部 ZIP 条目时间戳')
assert(timestamps.every((timestamp) => timestamp === '20000101.000000'), 'ZIP 条目时间戳未固定')

const folded = new Set()
const rootFiles = new Set(['theme.yaml', 'settings.yaml', 'annotation-setting.yaml', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md'])
for (const entry of entries) {
  assert(!entry.startsWith('/') && !entry.includes('\\'), `非法 ZIP 路径：${entry}`)
  assert(!entry.split('/').includes('..'), `ZIP 路径穿越：${entry}`)
  assert(rootFiles.has(entry) || /^(templates|i18n)\//.test(entry), `ZIP 包含非运行文件：${entry}`)
  assert(!/(^|\/)\.|\.(?:map|log)$/i.test(entry), `ZIP 包含隐藏或开发文件：${entry}`)
  const key = entry.replace(/\/$/, '').toLowerCase()
  assert(!folded.has(key), `ZIP 大小写冲突或重复：${entry}`)
  folded.add(key)
  assert(!/(^|\/)(?:node_modules|src|scripts|\.git|\.github|output)(?:\/|$)/.test(entry), `ZIP 包含开发文件：${entry}`)
  assert(!entry.endsWith('.map'), `ZIP 包含 source map：${entry}`)
}
const logoPrefix = `/themes/${theme.metadata.name}/`
assert(theme.spec.logo?.startsWith(logoPrefix), '主题标识必须使用包内资源')
assert(entrySet.has('templates/' + theme.spec.logo.slice(logoPrefix.length)), 'ZIP 缺少主题标识')
if (existsSync(join(root, 'annotation-setting.yaml'))) assert(entrySet.has('annotation-setting.yaml'), 'ZIP 缺少菜单图标表单')
const settings = readFileSync(join(root, 'settings.yaml'), 'utf8')
for (const [asset] of settings.matchAll(/\/themes\/[\w-]+\/assets\/settings\/[\w-]+\.svg/g)) {
  assert(asset.startsWith(logoPrefix) && entrySet.has('templates/' + asset.slice(logoPrefix.length)), `ZIP 缺少设置预览：${asset}`)
}

for (const required of [
  'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'theme.yaml', 'settings.yaml',
  'i18n/default.properties', 'i18n/zh_CN.properties', 'i18n/en_US.properties',
  'templates/index.html', 'templates/post.html', 'templates/moment.html',
  'templates/author.html', 'templates/error/404.html', 'templates/error/4xx.html',
  'templates/error/5xx.html', 'templates/error/error.html',
]) assert(entrySet.has(required), `ZIP 缺少：${required}`)

assert(entries.some((entry) => /^templates\/assets\/main-.*\.js$/.test(entry)), 'ZIP 缺少首屏 JS')
assert(entries.some((entry) => /^templates\/assets\/main-.*\.css$/.test(entry)), 'ZIP 缺少首屏 CSS')
assert(!entries.some((entry) => /lightgallery|(?:^|\/)lg-/i.test(entry)), 'ZIP 不应包含已移除的 LightGallery 运行时')
assert(statSync(zipPath).size < 2 * 1024 * 1024, '主题包超过 2 MiB 预算')

function runtimeFiles(directory) {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.gitkeep') return []
    const file = `${directory}/${entry.name}`
    return entry.isDirectory() ? runtimeFiles(file) : [file]
  })
}

for (const file of [...runtimeFiles('templates'), ...runtimeFiles('i18n')]) {
  assert(entrySet.has(file), `ZIP 缺少当前运行文件：${file}`)
}

const packagedFiles = entries.filter((entry) => !entry.endsWith('/'))
for (const file of packagedFiles) {
  assert(existsSync(join(root, file)) && statSync(join(root, file)).isFile(), `ZIP 包含工作区不存在的文件：${file}`)
  const packaged = unzip(['-p', zipPath, file], null)
  assert(packaged.equals(readFileSync(join(root, file))), `ZIP 内 ${file} 与工作区不一致`)
}

const sha256 = createHash('sha256').update(readFileSync(zipPath)).digest('hex')
console.log(`主题包验证通过：${basename(zipPath)}`)
console.log(`- 条目：${entries.length}`)
console.log(`- 全量文件内容一致：${packagedFiles.length} 个；templates / i18n 无遗漏`)
console.log(`- 大小：${statSync(zipPath).size} bytes`)
console.log(`- SHA-256：${sha256}`)
