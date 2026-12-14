// 日常开发使用共享站的主题预览，不改变站点当前启用的主题。
export const localPreview = 'http://localhost:8090/?preview-theme=theme-sky-blog-4'

export function pageUrl(path, base) {
  const url = new URL(path, base)
  const preview = base.searchParams.get('preview-theme')
  if (preview && url.origin === base.origin) url.searchParams.set('preview-theme', preview)
  return url
}

// 隔离套件会替换安装包、写入固定样本和点赞，不能对共享的开发挂载执行。
export function isolatedSite(address) {
  const url = new URL(address || 'http://127.0.0.1:18092')
  if (url.port === '8090') throw new Error('共享开发站 8090 仅允许只读验收，禁止隔离套件写入')
  return url
}
