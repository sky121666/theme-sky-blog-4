import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const root = process.cwd()
const assetsDirectory = join(root, 'templates/assets')
const assets = readdirSync(assetsDirectory)

function one(pattern, label) {
  const matches = assets.filter((name) => pattern.test(name))
  if (matches.length !== 1) throw new Error(`${label} 期望 1 个文件，实际 ${matches.length} 个：${matches.join(', ')}`)
  return matches[0]
}

const files = {
  initialJs: one(/^main-.*\.js$/, '首屏 JS'),
  navigation: one(/^navigation-.*\.js$/, '按需加载的 Swup 导航'),
  utilities: one(/^utilities-.*\.js$/, '按需加载的搜索与分享工具'),
  regions: one(/^regions-.*\.js$/, '按需加载的列表切换'),
  profile: one(/^profile-.*\.js$/, '按需加载的作者资料与影集'),
  profileCss: one(/^profile-.*\.css$/, '作者页样式'),
  feedJs: one(/^feed-.*\.js$/, '按需加载的列表续页'),
  feedCss: one(/^feed-.*\.css$/, '续页样式'),
  detailJs: one(/^detail-.*\.js$/, '详情和图库脚本'),
  detailCss: one(/^detail-.*\.css$/, '阅读层样式'),
  musicPlayerJs: one(/^music-player-.*\.js$/, '按需加载的主题音乐播放器'),
  musicPlayerCss: one(/^music-player-.*\.css$/, '主题音乐播放器样式'),
  initialCss: one(/^main-.*\.css$/, '首屏 CSS'),
}

const limits = {
  initialJs: 17 * 1024,
  navigation: 8 * 1024,
  utilities: 3 * 1024,
  regions: 2 * 1024,
  profile: 4 * 1024,
  profileCss: 6 * 1024,
  feedJs: 3 * 1024,
  feedCss: 1024,
  detailJs: 11 * 1024,
  detailCss: 3 * 1024,
  musicPlayerJs: 10 * 1024,
  musicPlayerCss: 4 * 1024,
  // App 式移动导航与本地打包的 Tabler 图标增加约 1.3 KiB gzip；仍保持 17 KiB 以内。
  initialCss: 17 * 1024,
}

const failures = []
for (const [key, name] of Object.entries(files)) {
  const path = join(assetsDirectory, name)
  const gzipBytes = gzipSync(readFileSync(path), { level: 9 }).byteLength
  const rawBytes = statSync(path).size
  if (gzipBytes > limits[key]) failures.push(`${name}: gzip ${gzipBytes} > ${limits[key]} bytes`)
  console.log(`- ${name}: ${(rawBytes / 1024).toFixed(2)} KiB raw / ${(gzipBytes / 1024).toFixed(2)} KiB gzip`)
}

const initialJs = readFileSync(join(assetsDirectory, files.initialJs), 'utf8')
const initialCss = readFileSync(join(assetsDirectory, files.initialCss), 'utf8')
const home = readFileSync(join(root, 'templates/index.html'), 'utf8')
for (const chunk of [files.navigation, files.utilities, files.regions, files.profile, files.profileCss, files.feedJs, files.feedCss, files.detailJs, files.detailCss, files.musicPlayerJs, files.musicPlayerCss]) {
  if (!initialJs.includes(chunk)) failures.push(`主脚本未引用本次分包 ${chunk}`)
  if (home.includes(chunk)) failures.push(`首页提前加载了 ${chunk}`)
}
if (initialCss.includes('.sheet-loading-panel')) failures.push('阅读层专用样式混入首屏')
if (initialCss.includes('feed-spin')) failures.push('续页专用样式混入首屏')
if (assets.some(name => /\.(?:js|css)$/.test(name) && !Object.values(files).includes(name))) failures.push('存在未计入性能预算的脚本或样式')
if (/lightgallery|\blgId\b|lg-container/i.test(initialJs)) failures.push('首屏 JS 意外包含已移除的 LightGallery 运行时')
if (/lightgallery|font-family:\s*lg(?:[;,}])/i.test(initialCss)) failures.push('首屏 CSS 意外包含已移除的 LightGallery 样式')
if (assets.some((name) => /lightgallery|^lg-/i.test(name))) failures.push('构建目录仍包含 LightGallery 产物')

if (failures.length) {
  console.error('性能预算验证失败：')
  failures.forEach((failure) => console.error(`- ${failure}`))
  process.exit(1)
}

console.log('性能预算验证通过')
