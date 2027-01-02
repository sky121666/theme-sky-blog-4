# Halo 插件适配契约

主题 `1.0.10` 要求 Halo `>=2.28.1`（已静态核对兼容 Halo `2.28.2` 安全更新，包括 `HaloTrackerProcessor` 属性 HTML 转义与 `halo-tracker.js` DOM `getAttribute()` 自动反转义），直接使用 Halo `2.28.1` 的 `site.darkLogo`、全站富文本 SSR 图片懒加载与 Halo 2.28 后台数组控件 DOM（不保留 2.27 / 2.28.0 旧版兼容分支）。2026-12-21 在 Halo Pro 2.28.1（8090，`?preview-theme=theme-sky-blog-4`）使用已有公开内容、实装插件资源和 Playwright 无头 Chromium（1440×900 & 390×844）只读复核，并在独立 Halo 2.28.1 隔离站完成全功能写入闭环验证。版本号按实装清单记录，主题可独立展示文章。

| Plugin | Surface | Contract version | Tested version | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| `PluginMoments` | Finder、标签、详情（`spec.emotion`、`spec.followUps`）、作者公开接口 | 1.20.1 | 1.20.1 | partial | 详情与阅读弹层安全渲染心情/位置/天气（`open-meteo` 来源提示）与后续追加列表，列表卡片保持零噪声，全空值与 `1.19.x` 向下兼容；28 条公开瞬间双视口日常/影集切换、标签筛选、多图翻页、视频/音频、纯文及弹层返回已验证。缺少 POST 附件和单作者超过 60 条的真站样本。 |
| `PluginCommentWidget` | `halo:comment`、懒挂载、公开 CSS 变量、`comment-page` | 3.6.0 | 3.6.0 | read-only | 390 / 1440px 明暗模式下，`--halo-cw-mark-bg-color`（35% / 24%）生效，`?comment-page=2` 冷加载与反复滚动保持单实例挂载，历史记录不覆写分页查询串。未提交表单。 |
| `PluginSearchWidget` | `SearchWidget.open()`、开放 Shadow DOM | 1.8.0 | 1.8.0 | read-only | 桌面侧栏与手机顶栏打开后，search-modal 和 search-form 各有一份适配样式，圆角 16px，Esc 返回触发焦点。 |
| `shiki` | 服务端组件、局部导航 | 1.5.2 | 1.5.2 | read-only | 文章、单页、Swup 切页和文章弹层保留服务端 `shiki-code`，明暗切换无嵌套。瞬间脚本参数按下文核对，公开瞬间无代码样本。 |
| `PluginLinks` | Halo 2.28 标准布局 | 2.6.0 | 2.6.0 | confirmed-layout | `/links` 在 390、1440px 四个导航项均可命中，可返回首页，明暗无异常。未提交链接。 |
| `plugin-ncm` | 主题黑胶歌词胶囊播放器接管、Swup 4 续播桥接、文章音乐卡片配色与弹层回退 | 1.0.13 | 1.0.10 | verified-read-only | 2026-12-28 在 Halo Pro 2.28.1（8090，`?preview-theme=theme-sky-blog-4`）实装 `plugin-ncm 1.0.10` 下完成 1440×900 与 390×844 明暗双模式实测：`[data-ncm-floating-owner="theme"]` 零重复悬浮球接管、桌面胶囊/手机圆章（距底栏 16px）/展开面板（228 首队列与实时时间轴歌词）、收藏/进度/循环/音量及打开 `#sheet-root` 时 `inert` 隔离均正常；`--ncm-card-*` / `--ncm-player-accent` 映射至主题动态品牌色；`ncm:swup-ready` / `ncm:request-swup` 与 `visit.meta.ncmMusic` 保护已验证。2027-01-02 已静态核对 `1.0.10 → 1.0.13` 前台接口契约零破坏变更，待站点升至 `1.0.13` 后复核。 |
| `PluginLightGallery` | 直达页注入与弹层隔离 | 1.2.1 | 1.2.1 | isolated | 直达瞬间加载插件 CSS、JS 和 zoom 脚本，与图片懒加载协同无报错。从首页打开瞬间不复制灯箱脚本，主题图库独立翻页。未验证插件所有灯箱操作。 |
| `seo-tools` | `canonical` / OG / Twitter / JSON-LD 协同与未装插件兜底 | 1.12.1 | 1.12.0 | verified-read-only | 2026-12-28 在 Halo Pro 2.28.1（8090）实装 `seo-tools 1.12.0` 下验证：`seo-fallback.html` 按 `pluginFinder.available('seo-tools')` 自动让出主站 SEO 注入避免重复标签；瞬间详情（`SocialMediaPosting`）与瞬间列表（`CollectionPage`）由主题无条件输出 JSON-LD，PJAX 与阅读弹层 Sheet 完整同步及恢复 `application/ld+json` 与 `article:*`。2027-01-02 已静态核对 `1.12.0 → 1.12.1` 发行说明（控制台规范与 FreeBSD 兼容），因闭源发行待站点升至 `1.12.1` 后复核前台输出。 |

## 局部导航和配色

- `PluginMoments 1.20.1`：瞬间详情页与 Sheet 弹层共用 `src/moment.html`，通过 `moment.spec?.emotion` 与 `moment.spec?.followUps` 安全判空向下兼容 `1.19.x`；心情/位置/天气及后续正文全部严格使用 `th:text` 纯文本转义（配合 `white-space: pre-wrap` 保留换行），`weatherSource == 'open-meteo'` 时附加来源 `title` 提示，`followUp.createdAt` 同时兼容 `TemporalAccessor` 与 `java.util.Date`；瀑布流列表卡片（`moment-card.html`）不展示附加元信息以保持零噪声。
- `plugin-ncm 1.0.13`（实测基线 `1.0.10`）：开启后台「主题播放器」开关且插件可用时，服务端输出 `#music-player-root[data-ncm-floating-owner="theme"]` 让出默认悬浮球，按需懒加载 `music-player.js` / `music-player.css` 接入 `window.NcmThemePlayer`（`version: 1`）与 `/music/v1/lyrics/{ref}?view=timed`，提供桌面黑胶歌词胶囊、手机底栏上方圆章与展开歌词/队列面板；打开 `#sheet-root` 阅读弹层时播放器自动置为 `inert` 且音频不断流。Swup 初始化后派发 `ncm:swup-ready` 并响应 `ncm:request-swup`（销毁时解绑）；`visit.meta.ncmMusic === true` 时跳过容器替换与底层 `feed` 销毁以支持音乐弹窗续播。插件监听 Swup 4 自动派发的 `swup:page:view`，主题不重复派发；目标含 `[data-music-card]` 或 `[data-ncm-card]` 且 `window.__haloMusicCard` 未就绪时走整页导航以保留后端注入的 `data-music-page-enabled` 属性；`base.css` 映射 `--ncm-card-*` 与 `--ncm-player-accent` 跟随主题动态色板，文章阅读层隐藏未初始化卡片并提示打开原文。
- `shiki 1.5.2` 的 `renderCodeBlock` 全页扫描 `pre > code`，监听 `DOMContentLoaded` 和 `pjax:complete`。局部导航只读目标页配置，跳过已有组件、卡片摘要和 `excludedLanguages`，映射 `lightTheme`、`darkTheme`、`variant`、`fontSize`。插件自行观察根节点的 `class` 与 `data-color-scheme`。
- `PluginCommentWidget 3.6.0`：主题根节点提供 `--halo-cw-*` 含 `--halo-cw-mark-bg-color`（亮色 `rgb(250 204 21 / 35%)`、暗色 `rgb(250 204 21 / 24%)`），避免后加载的插件 `.dark` 规则覆盖配色。同文档仅 `comment-page` 或 hash 变化的历史切换交由评论插件处理，保存页面状态时不覆盖当前分页查询串。带正整数 `?comment-page=` 参数的冷加载在页面顶部即同步挂载一个 `<comment-widget>`，保留原生模块注册并升级该元素。插件 `m5()` 仅在 `childElementCount === 0` 时挂载，滚动到评论区不会重复创建。普通冷加载沿用原生懒挂载，局部插入时才重放挂载脚本；手机主动展开后最多等待 600ms 聚焦编辑框，挂载点持续为空 2.5 秒时提供原文入口。
- `PluginSearchWidget 1.8.0` 的暗色变量由主题根节点提供；内部选择器变更时需复验安全区和键盘焦点。
- 作者影集初次由 `momentFinder.list` 渲染，续页按作者和发布时间查询公开接口。已有封面和追加封面均按 pathname 去重。60 条边界见 `scripts/profile-album.test.mjs`。

## 补充样本与受限项

- 8090 共享开发站未启用图片品牌模式（当前为文字品牌），`site.darkLogo` 双视口明暗切图、Console 2.28 导航数组与 44×44 触屏保存、真实点赞/评论写入及 `?comment-page=2` 冷加载已在独立 Halo 2.28.1 隔离站（H2）实测通过。
- 已安装但未集成的 `vote`、`lottery`、`PluginContactForm`（disabled）、`text-diagram`、`online`、`restricted-reading` 和 `ai-assistant`（disabled）不保留主题 CSS/JS 存根。仅为 `plugin-katex 3.1.1` 保留 `.prose-xhs .katex-block` 横向滚动防护（与 `3.1.0+` 预渲染内联 `style="text-align: center; display: block; margin: 1em 0;"` 互不冲突）。

## 验收边界

本轮未执行评论、回复、Tracker 点赞或后台设置写入。写入流程仅在[隔离环境](runtime-e2e.md)执行。

以下 4 项属于最新契约基线对应的运行态真机确认项（待目标站点升级/造数后复核）：
- Halo `2.28.2`：核心升级后复核文章/单页 `/halo-tracker.js` 计数上报。
- `plugin-ncm 1.0.13`：插件升级后复核主题黑胶胶囊接管、Swup 切页续播与文章音乐卡片。
- `seo-tools 1.12.1`（闭源）：插件升级后复核文章/独立页/列表页 `<head>` 无重复输出与忽略大小写重定向的 PJAX 跟随。
- `PluginMoments 1.20.1`：站点写入含真实 `spec.emotion` 与 `spec.followUps` 的公开瞬间样本后做真机视觉验收。
