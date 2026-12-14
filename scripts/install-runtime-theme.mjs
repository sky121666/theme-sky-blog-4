import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { parse } from 'yaml'
import { isolatedSite } from './lib/runtime-site.mjs'

const root = process.cwd()
const baseUrl = isolatedSite(process.env.SKYBLOG4_BASE_URL)
const cookieFile = process.env.SKYBLOG4_COOKIE_FILE
const writeGuard = process.env.SKYBLOG4_ALLOW_WRITES
const localHosts = new Set(['127.0.0.1', 'localhost'])
const theme = parse(readFileSync(join(root, 'theme.yaml'), 'utf8'))
const packagePath = process.env.SKYBLOG4_THEME_PACKAGE || join(root, 'dist', `${theme.metadata.name}-${theme.spec.version}.zip`)

if (!localHosts.has(baseUrl.hostname)) throw new Error('主题升级仅允许 localhost 或 127.0.0.1')
if (writeGuard !== 'isolated-e2e') throw new Error('缺少 SKYBLOG4_ALLOW_WRITES=isolated-e2e，拒绝升级测试主题')
if (!cookieFile) throw new Error('缺少 SKYBLOG4_COOKIE_FILE，无法升级隔离测试主题')

function readCookies(path) {
  const entries = readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line && (!line.startsWith('#') || line.startsWith('#HttpOnly_')))
    .map((line) => line.split('\t'))
    .filter((parts) => parts.length >= 7)
    .map((parts) => ({ name: parts[5], value: parts[6] }))
  return {
    header: entries.map(({ name, value }) => `${name}=${value}`).join('; '),
    xsrf: entries.find(({ name }) => name === 'XSRF-TOKEN')?.value || '',
  }
}

const cookies = readCookies(cookieFile)
if (!cookies.header || !cookies.xsrf) throw new Error('Cookie 文件缺少登录会话或 XSRF-TOKEN')

const form = new FormData()
form.append('file', new Blob([readFileSync(packagePath)], { type: 'application/zip' }), basename(packagePath))
const response = await fetch(new URL(`/apis/api.console.halo.run/v1alpha1/themes/${theme.metadata.name}/upgrade`, baseUrl), {
  body: form,
  headers: {
    Accept: 'application/json',
    Cookie: cookies.header,
    'X-XSRF-TOKEN': cookies.xsrf,
  },
  method: 'POST',
  signal: AbortSignal.timeout(30000),
})

if (!response.ok) throw new Error(`升级主题失败：HTTP ${response.status} ${await response.text()}`)
console.log(`隔离主题已升级：${basename(packagePath)}`)
