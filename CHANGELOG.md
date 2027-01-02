# 更新日志

## 1.0.11 - 2027-01-02

- **运行时热点路径深度性能优化**：
  - 瀑布流与瞬间标签同步（`masonry.js` + `moment-tags.js`）重构为两阶段 Read-All → Write-All 批处理（`batchSyncCardTags`），120 张带行内标签卡片实测强制回流由 120 次降至 0 次（12.25× 提速）；卡片定位由 `left`/`top` 升级为 CSS 独立 GPU 合成属性 `translate`（与 `hover`/`active` `transform` 零冲突）。
  - 音乐播放器（`music-player.js`）将 60–120Hz 持续 `requestAnimationFrame` 改为按下一整秒/下一句歌词/可见进度步进的精准事件调度与脏值比对，活跃播放期 CPU 唤醒降低 95.1%（61→3 次/秒）、DOM 写入降低 95.9%（244→10 次/秒）。
  - 移动端底栏滚动热路径（`mobile-dock.js`）以媒体查询与 `ResizeObserver` 缓存替代同步 `offsetWidth`/`scrollHeight` 读取，实现滚动回调零强制回流。
  - 评论弹层聚焦等待（`comment-invite.js`、`sheet.js`）以递归 Shadow DOM `MutationObserver` + 单次 600ms 兜底取代 40ms/50ms 盲轮询，实现同微任务即时响应。
  - 将仅用于手机瞬间弹层的 `comment-invite.js` 从 `main.js` 迁入按需 `detail.js`（首屏 `main.js` 预算收紧至 `16.5 KiB`）；补齐默认中文兜底词条后，在 `layout.html` 对 `zh`/`zh_CN` 省略内联 `window.skyblog4I18n` 脚本（每页 SSR 与 PJAX 减少约 4.5–7.3 KB 传输，英文等非中文环境完整保留）。
- **Halo 契约印章对齐与防漂移校验**：对齐 Halo `2.28.2`、`PluginMoments 1.20.1`、`plugin-ncm 1.0.13`、`seo-tools 1.12.1`、`plugin-katex 3.1.1` 全仓 28 处 `@halo-contract` 印章，并在 `scripts/contracts.test.mjs` 新增全仓源码印章自动防漂移单测。

## 1.0.10 - 2026-12-31

- **适配 `PluginMoments 1.20.1`**：瞬间详情页与阅读弹层新增安全判空的 `spec.emotion`（心情/位置/天气，支持 `open-meteo` 来源提示）与 `spec.followUps`（纯文本 `th:text` 转义时间轴 + ISO-8601 `<time datetime>`），瀑布流列表卡片保持极简零噪声，全量 `@halo-contract` 印章升级至 `1.20.1`。
- **全量深度体检修复 21 个真实缺陷**：重构 `shiki.js` 配置为平衡花括号提取 + 白名单 `JSON.stringify` 序列化与按批次自清理（消除原始配置拼接注入与并发竞态）；修复 `plugin-widgets.js` 内联 module `try/catch/finally` 自清理；修复 `main.js` PJAX 加载态与 `#app-status` 卡死、`detail-loader.js` 桥接覆盖与延迟转发、`sheet.js` 空指针判反与隐藏锚点；修复 `moment-gallery.js` 滑动残留 `dragNeighbor`、`moment-tags.js` `%XX` 二次解码、`music-player.js` 暂停恢复 +1s 跳变/间奏动画/ARIA `role="region"`、`mobile-dock.js` `aria-expanded`；修复无图文章卡片水平 padding 冲突、文章封面键盘焦点环、`prefers-reduced-motion` 漏项、上下篇 `<nav>` 守卫、作者头像 `alt` 判空、`finalize-package.mjs` 扁平排序与 `runtime-contracts.test.mjs` ESM 缓存污染。
- **清理 42 项垃圾代码并补强行为单测**：删除无用单调用方 partial `archive-chart.html`、`.sheet-actions` / `[data-reset-filter]` / `--color-cream` / `--animate-heart-pop` / `-ms-overflow-style` / 重复 `-webkit-tap-highlight-color` / 死 `data-masonry-featured` / 不可达分支 / 3 项零消费 i18n 键；抽取共享 `queryScope` 消除 5 处重复；清理源码镜像测试并补齐 `shiki`、`moment-tags`、`detail-loader`、`music-player` 与 `PluginMoments 1.20.1` 真实行为单测。

## 1.0.9 - 2026-12-29

- 修复 Swup PJAX 切页与阅读弹层（Sheet）场景下 Halo 默认 `/halo-tracker.js` 阅读量漏计及错记问题：新增 `src/js/halo-tracker.js` 解除冷加载后对 `history.pushState` / `replaceState` 的自有属性劫持（保留首屏原生上报），并在 PJAX 切页（排除 `?comment-page=` 同页评论翻页）与打开阅读弹层时统一解析目标 `<head>` 统计脚本并上报 `POST /apis/api.halo.run/v1alpha1/trackers/counter`（遵循 `data-auto-track`、`haloTracker.disabled`、DNT、`data-domains` 守卫，关闭弹层不重复上报），补充单元测试与无头 Chrome Network 实测验收。

## 1.0.8 - 2026-12-28

- **SEO 与 GEO 全面升级**：补齐瞬间详情页差异化 `<title>` / `<h1>` / `meta description` 与 `<section>` 正文语义（消除 `<aside>` 误判）；无条件输出瞬间详情 `SocialMediaPosting` 与瞬间列表 `CollectionPage` JSON-LD，新增 `seo-fallback.html` 为未安装 `seo-tools` 站点提供 `canonical` / OG / Twitter 与轻量 JSON-LD 兜底（严格 RFC 8259 转义与 `//` 协议相对 URL 保护）；PJAX 与阅读弹层 Sheet 完整同步及恢复 `application/ld+json` 与 `article:*`；补齐 4 个错误页 `noindex, nofollow`、分页与瞬间标签筛选页标题差异化及 `rel="prev"/"next"`、分类/标签/归档/瞬间 `meta description`、文章/单页/瞬间 ISO-8601 `<time datetime>` 与更新日期、作者影集爬虫 `<a href="/moments">` 兜底；压缩 `theme-mode.html` 内联脚本并迁出 3 处页面内联 `<style>` 至 `halo-pages.css`，清理外泄 HTML 注释与空 `<time>` 标签。
- **依赖瘦身与工程清理**：全量升级开发依赖至最新稳定版，移除 `vue` / `@formkit/*` / `@halo-dev/theme-package-cli` / `@iconify/*` 等冗余依赖（传递依赖净减 46.6%，`pnpm-lock.yaml` 缩减 42.5%），改用单次确定性打包脚本与原生内联 SVG，清理死代码与未用样式。

## 1.0.7 - 2026-12-28

- 深度适配 `plugin-ncm 1.0.10` 并新增按需懒加载的主题定制「黑胶歌词胶囊播放器」：服务端声明 `[data-ncm-floating-owner="theme"]` 零闪烁接管默认悬浮球；桌面端默认右下角毛玻璃黑胶歌词胶囊、移动端默认底栏上方 `48×48` 黑胶圆章（距底栏 16px 无遮挡），展开态提供「歌词 / 队列」双页签控制面板（支持 YRC/LRC 时间轴歌词点击跳转、手动浏览与回到当前、队列切歌、红心收藏、暂停进度拖动、循环模式、音量调节与 `/music` 音乐馆弹窗续播），打开阅读弹层 `#sheet-root` 时自动置为 `inert` 且音频不断流。
- 在后台「功能 → 互动」新增官方 `$formkit: switch` 开关 `show_music_player`（主题播放器，默认开启，关闭自动回退插件原生小播放器）；在 `base.css` 映射 `--ncm-player-accent` 与文章音乐卡片 `--ncm-card-*` 动态品牌色及暗色变量，并补齐 36 项中英文播放器词条与单元测试。

## 1.0.6 - 2026-12-28

- 工程维护与脚本精简：移除 17 个冗余的本地浏览器与运行时验收脚本（`verify-browser.mjs`、`verify-runtime.mjs` 及 `scripts/lib/*` 等，净删 3,336 行）与 11 个对应 npm scripts，更新 `docs/runtime-e2e.md` 与测试断言；主题运行时产物与 `v1.0.5` 保持兼容稳定，CI 轻量门禁更精简。

## 1.0.5 - 2026-12-25

- Halo 2.28.1 Console 浅/暗双模式后台设置全面适配：切换至 `--ui-color-*` 语义令牌与 `[data-theme="dark"]`、优化 15 枚设置预览与图标 SVG；将首页、功能、备案共 9 处布尔开关统一升级为 Halo 官方 `$formkit: switch`，优化功能区 CSS Grid 与备案分组布局。
- 性能与前端架构优化：拆分搜索与分享逻辑至按需加载模块 `utilities.js`（首屏 JS 降至 15.87 KiB gzip），外置作者页内联样式为可缓存 `profile.css`，移除未使用的 `daisyui` 依赖与 `dui-dock*` 残留类名，并补充核心模块 JSDoc 契约注释。
- 模板、国际化与工程质量加固：补齐 `404.html` `viewport-fit=cover`，消除 `error.html` 与 `post.html` 硬编码中文并对齐评论开关判空，清理 14 个冗余 i18n key 并规范英文大小写与单复数；清理 `cd.yaml` 与发布文档中的 `v1.0.2` 遗留特判，扩展 `lint.mjs` 覆盖 `vite.config.ts`、workflow YAML 与 `.node-version` 一致性校验。

## 1.0.4 - 2026-12-21

- 面向 Halo `>=2.28.1` 全新基线，彻底移除 2.27 / 2.28.0 旧版兼容分支：直接读取 `site.darkLogo`、仅保留 Halo 2.28 原生导航数组 `button` 选择器，清理 4 处过时 `halo-comment` 选择器及未集成插件（`vote-block`、`lottery-card`、`contact-form`）样式存根。
- `PluginCommentWidget 3.6.0`：新增 `?comment-page=` 冷加载页面顶部同步单实例挂载，收紧 PJAX 评论脚本重放为严格全串白名单解析、作用域限定与最小模块重构。
- 补充独立 Halo 2.28.1 隔离站全功能写入实测（`site.darkLogo` 明暗切图、Console 2.28 导航数组与 44×44 触屏保存、真实评论/点赞写入与 `?comment-page=2` 冷加载）。

## 1.0.3 - 2026-12-21

- 适配 Halo 2.28.1（最低要求仍保持 `>=2.27.0`）：新增 `site.darkLogo` 跨版本短路兼容与深浅图片切换、全站富文本 SSR 图片懒加载（跳过 `script/style/textarea/template/noscript` 并保留首图立即加载）及 Halo 2.28 后台导航数组按钮 DOM 与触屏热区。
- 更新已集成插件契约至 `PluginCommentWidget 3.6.0`（亮暗 `--halo-cw-mark-bg-color`、`?comment-page=` 分页历史保护与原文回退）、`PluginLinks 2.6.0`、`plugin-ncm 1.0.7`（Swup 4 `ncm:swup-ready` 续播握手与弹窗底层页保护），并规范 `shiki 1.5.2` 源码印章。
- 新增 `plugin-katex` 块级公式横向滚动防护与客户端正文图片懒加载兜底，详见[适配记录](docs/plugin-adaptation.md)。

## 1.0.2 - 2026-12-14

- 将 Halo 后台的主题名称更正为 `sky blog4`。主题标识和已有设置保持不变。

## 1.0.1 - 2026-12-14

- 最低要求提升至 Halo 2.27.0。在 Halo Pro 2.27.4 核对瞬间 1.19.0、评论 3.5.2、搜索 1.8.0、Shiki 1.5.2、链接 2.5.0、plugin-ncm 1.0.5 与 LightGallery 1.2.1 的[适配范围](docs/plugin-adaptation.md)。
- 修复预览时手机评论入口不展开、作者影集续页去重不一致、暗色插件样式覆盖主题配色的问题。首屏评论由插件初始化，局部导航只使用目标页的高亮配置。
- 标识与布局仅使用外观分区。优化首页资源、侧栏备案提示和音乐卡片切页，更新六张演示截图。

## 1.0.0 - 2026-12-14

- sky blog4 首个正式版。支持文章首页、按日期浏览归档和沉浸阅读。启用「瞬间」后，可切换日常与影集，在作者页筛选照片和视频。
- 桌面侧栏和手机底栏共用最多四个栏目，可拖动排序或使用站点菜单。统一侧栏图标和文字的对齐方式，窄屏下过长的栏目名单行省略。
- 核对外观、首页、导航、功能和备案五组设置。关闭明暗切换后遵循后台配色，ICP 备案和公网安备可分别使用内置图标或 Iconify 自定义图标。
- 更新安装说明、插件兼容范围和首次上架资料，明确可选插件与浏览器本地存储的用途。
