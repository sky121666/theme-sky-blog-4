import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { isolatedSite } from './lib/runtime-site.mjs'

const baseUrl = isolatedSite(process.env.SKYBLOG4_BASE_URL)
const mediaBaseUrl = new URL(process.env.SKYBLOG4_MEDIA_BASE_URL || 'http://127.0.0.1:18093')
const localHosts = new Set(['127.0.0.1', 'localhost'])
const writeGuard = process.env.SKYBLOG4_ALLOW_WRITES
let mediaServer

if (![baseUrl.hostname, mediaBaseUrl.hostname].every((host) => localHosts.has(host))) {
  throw new Error('隔离 E2E 仅允许 localhost 或 127.0.0.1')
}
if (writeGuard !== 'isolated-e2e') {
  throw new Error('缺少 SKYBLOG4_ALLOW_WRITES=isolated-e2e，拒绝创建样本或写入统计')
}
if (!process.env.SKYBLOG4_COOKIE_FILE) {
  throw new Error('缺少 SKYBLOG4_COOKIE_FILE，无法创建隔离测试样本')
}

async function mediaServerReady() {
  try {
    const response = await fetch(new URL('/health', mediaBaseUrl), { signal: AbortSignal.timeout(1000) })
    return response.ok && await response.text() === 'skyblog4-runtime-media'
  } catch {
    return false
  }
}

async function ensureMediaServer() {
  if (await mediaServerReady()) return
  mediaServer = spawn(process.execPath, ['scripts/runtime-media-server.mjs'], {
    env: { ...process.env, SKYBLOG4_MEDIA_PORT: mediaBaseUrl.port || '18093' },
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (await mediaServerReady()) return
    if (mediaServer.exitCode != null) throw new Error(`媒体样本服务启动失败：${mediaServer.exitCode}`)
    await delay(100)
  }
  throw new Error('媒体样本服务启动超时')
}

function run(script, extraEnv = {}) {
  const result = spawnSync(process.execPath, [script], {
    env: {
      ...process.env,
      SKYBLOG4_BASE_URL: baseUrl.href,
      SKYBLOG4_MEDIA_BASE_URL: mediaBaseUrl.href,
      ...extraEnv,
    },
    stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${script} 未通过`)
}

try {
  await ensureMediaServer()
  run('scripts/install-runtime-theme.mjs')
  run('scripts/create-runtime-fixtures.mjs')
  run('scripts/verify-runtime.mjs', { SKYBLOG4_EXPECT_FIXTURES: '1' })
  run('scripts/verify-browser.mjs')
  run('scripts/verify-runtime-writes.mjs')
  console.log('Sky Blog 4 隔离 E2E 全部通过')
} finally {
  if (mediaServer?.exitCode == null) mediaServer?.kill('SIGTERM')
}
