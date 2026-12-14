import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { parse } from 'yaml'

const root = process.cwd()
const theme = parse(readFileSync(join(root, 'theme.yaml'), 'utf8'))
const zipPath = join(root, 'dist', `${theme.metadata.name}-${theme.spec.version}.zip`)
const noticePath = join(root, 'THIRD_PARTY_NOTICES.md')
const fixedTimestamp = new Date('2000-01-01T00:00:00Z')

if (!existsSync(zipPath)) throw new Error(`主题包不存在：${zipPath}`)
if (!existsSync(noticePath)) throw new Error('缺少 THIRD_PARTY_NOTICES.md')

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error((result.stderr || result.stdout).trim())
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
  run('unzip', ['-q', zipPath, '-d', stagingDirectory])
  // Halo 打包器会把根目录的 *.yaml 全部收进 ZIP。锁文件只用于构建源码。
  rmSync(join(stagingDirectory, 'pnpm-lock.yaml'), { force: true })
  copyFileSync(noticePath, join(stagingDirectory, basename(noticePath)))

  const entries = archiveEntries(stagingDirectory)
  entries.forEach((entry) => {
    utimesSync(join(stagingDirectory, entry.replace(/\/$/, '')), fixedTimestamp, fixedTimestamp)
  })

  rmSync(zipPath)
  run('zip', ['-q', '-X', zipPath, ...entries], {
    cwd: stagingDirectory,
    env: { ...process.env, TZ: 'UTC' },
  })
} finally {
  rmSync(stagingDirectory, { force: true, recursive: true })
}

console.log('主题包已按固定时间戳和稳定顺序重建')
