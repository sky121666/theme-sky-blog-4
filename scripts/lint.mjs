import { readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { spawnSync } from 'node:child_process'
import { parseDocument } from 'yaml'

const root = process.cwd()
const failures = []

function walk(directory) {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })
}

const workflows = walk('.github/workflows').filter((file) => ['.yml', '.yaml'].includes(extname(file)))
const files = [...walk('src'), ...walk('scripts'), ...walk('i18n'), ...workflows, 'package.json', 'vite.config.ts', 'settings.yaml', 'annotation-setting.yaml', 'theme.yaml']

for (const file of files) {
  const source = readFileSync(join(root, file), 'utf8')
  if (source.includes('\r')) failures.push(`${file}: 使用了 CRLF 换行`)
  source.split('\n').forEach((line, index) => {
    if (/\s+$/.test(line)) failures.push(`${file}:${index + 1}: 行尾存在空白`)
  })
}

for (const file of files.filter((file) => ['.js', '.mjs', '.ts'].includes(extname(file)))) {
  const result = spawnSync(process.execPath, ['--check', join(root, file)], { encoding: 'utf8' })
  if (result.status !== 0) failures.push(`${file}: JavaScript/TypeScript 语法错误\n${result.stderr.trim()}`)
}

for (const file of ['settings.yaml', 'annotation-setting.yaml', 'theme.yaml', ...workflows]) {
  const document = parseDocument(readFileSync(join(root, file), 'utf8'), { prettyErrors: true })
  document.errors.forEach((error) => failures.push(`${file}: ${error.message}`))
}

const nodeVersion = readFileSync(join(root, '.node-version'), 'utf8').trim()
const cdWorkflow = parseDocument(readFileSync(join(root, '.github/workflows/cd.yaml'), 'utf8')).toJS()
const cdNodeVersion = String(cdWorkflow?.jobs?.publish?.with?.['node-version'] ?? '')
if (cdNodeVersion !== nodeVersion) {
  failures.push(`.github/workflows/cd.yaml: node-version (${cdNodeVersion || '缺失'}) 与 .node-version (${nodeVersion}) 不一致`)
}

for (const file of files.filter((file) => file.endsWith('.html'))) {
  const source = readFileSync(join(root, file), 'utf8')
  const images = source.match(/<img\b[^>]*>/gs) || []
  images.forEach((image, index) => {
    if (!/\b(?:alt|th:alt)=/.test(image)) failures.push(`${file}: 第 ${index + 1} 个图片缺少 alt`)
  })
  const blankTargets = source.match(/<a\b[^>]*target="_blank"[^>]*>/gs) || []
  blankTargets.forEach((anchor) => {
    if (!/\brel="[^"]*noopener/.test(anchor)) failures.push(`${file}: target=_blank 缺少 rel=noopener`)
  })
  if (/\bon(?:click|load|error|submit)=/i.test(source)) failures.push(`${file}: 不允许内联事件处理器`)
  if (/href=["']javascript:/i.test(source)) failures.push(`${file}: 不允许 javascript: 链接`)
}

for (const file of files.filter((file) => ['.js', '.mjs', '.ts', '.css', '.html'].includes(extname(file)) && file !== 'scripts/lint.mjs')) {
  const source = readFileSync(join(root, file), 'utf8')
  if (/\b(?:TODO|FIXME)\b/.test(source)) failures.push(`${file}: 存在未收口的 TODO/FIXME`)
}

if (failures.length) {
  console.error(`静态规范检查失败（${failures.length} 项）：`)
  failures.forEach((failure) => console.error(`- ${failure}`))
  process.exit(1)
}

console.log(`静态规范检查通过：${files.length} 个文件`)
