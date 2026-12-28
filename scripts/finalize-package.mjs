import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { parse } from 'yaml'

const root = process.cwd()
const theme = parse(readFileSync(join(root, 'theme.yaml'), 'utf8'))
if (!theme?.metadata?.name || !theme?.spec?.version) {
  throw new Error('theme.yaml 缺少 metadata.name 或 spec.version')
}

const distDir = join(root, 'dist')
const zipPath = join(distDir, `${theme.metadata.name}-${theme.spec.version}.zip`)
const fixedTimestamp = new Date('2000-01-01T00:00:00Z')
const requiredRootFiles = ['theme.yaml', 'settings.yaml', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md']
const optionalRootFiles = ['annotation-setting.yaml']
const runtimeDirs = ['i18n', 'templates']

for (const file of requiredRootFiles) {
  if (!existsSync(join(root, file))) throw new Error(`缺少必需运行文件：${file}`)
}
for (const dir of runtimeDirs) {
  if (!existsSync(join(root, dir)) || !statSync(join(root, dir)).isDirectory()) {
    throw new Error(`缺少必需运行目录：${dir}`)
  }
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error((result.stderr || result.stdout).trim())
}

function copyRuntimeTree(sourceDir, targetDir) {
  mkdirSync(targetDir, { recursive: true })
  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || /\.(?:map|log)$/i.test(entry.name)) continue
    const from = join(sourceDir, entry.name)
    const to = join(targetDir, entry.name)
    if (entry.isDirectory()) copyRuntimeTree(from, to)
    else if (entry.isFile()) {
      mkdirSync(dirname(to), { recursive: true })
      copyFileSync(from, to)
    }
  }
}

function archiveEntries(directory) {
  const entries = []
  const visit = (current) => {
    const absolute = join(directory, current)
    readdirSync(absolute, { withFileTypes: true })
      .sort((first, second) => first.name.localeCompare(second.name, 'en'))
      .forEach((entry) => {
        const child = join(current, entry.name)
        const childAbsolute = join(directory, child)
        const archivePath = relative(directory, childAbsolute).split(sep).join('/')
        entries.push(entry.isDirectory() ? `${archivePath}/` : archivePath)
        if (entry.isDirectory()) visit(child)
      })
  }
  visit('')
  return entries
}

const stagingDirectory = mkdtempSync(join(tmpdir(), 'skyblog4-package-'))
try {
  for (const file of [...requiredRootFiles, ...optionalRootFiles]) {
    const src = join(root, file)
    if (existsSync(src)) copyFileSync(src, join(stagingDirectory, file))
  }
  for (const dir of runtimeDirs) {
    copyRuntimeTree(join(root, dir), join(stagingDirectory, dir))
  }

  const entries = archiveEntries(stagingDirectory)
  entries.forEach((entry) => {
    utimesSync(join(stagingDirectory, entry.replace(/\/$/, '')), fixedTimestamp, fixedTimestamp)
  })

  mkdirSync(distDir, { recursive: true })
  rmSync(zipPath, { force: true })
  run('zip', ['-q', '-X', zipPath, ...entries], {
    cwd: stagingDirectory,
    env: { ...process.env, TZ: 'UTC' },
  })
} finally {
  rmSync(stagingDirectory, { force: true, recursive: true })
}

console.log(`主题包已按固定时间戳和稳定顺序生成：${zipPath}`)
