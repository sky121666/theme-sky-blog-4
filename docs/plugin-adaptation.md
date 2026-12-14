# Halo 插件适配契约

主题 `1.0.1` 要求 Halo `>=2.27.0`。2026-12-14 在 Halo Pro 2.27.4（8090）使用已有公开内容、插件资源和无头 Chrome 只读复核。版本号按实装清单记录，页面未暴露版本号的插件不以资源文件名推断版本。主题可独立展示文章。

| Plugin | Surface | Contract version | Tested version | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| `PluginMoments` | Finder、标签、详情、作者公开接口 | 1.19.0 | 1.19.0 | partial | 28 条公开瞬间。日常与影集切换、标签筛选、多图翻页、视频和音频、纯文及弹层返回。缺少 POST 附件和单作者超过 60 条的真站样本。 |
| `PluginCommentWidget` | `halo:comment`、懒挂载、公开 CSS 变量 | 3.5.2 | 3.5.2 | read-only | 390 / 1440px 明暗模式下，文章、单页、瞬间和两类弹层各创建并挂载一个组件。手机展开后焦点进入正文，Tab 与 Shift+Tab 可往返。未提交表单。 |
| `PluginSearchWidget` | `SearchWidget.open()`、开放 Shadow DOM | 1.8.0 | 1.8.0 | read-only | 桌面侧栏与手机顶栏打开后，search-modal 和 search-form 各有一份适配样式。输入框聚焦，Esc 返回入口，390px 两侧各留 8px。 |
| `Shiki` | 服务端组件、局部导航 | 1.5.2 | 1.5.2 | read-only | 文章、单页、Swup 切页和文章弹层保留服务端 shiki-code，明暗模式下没有嵌套。瞬间脚本参数按下文核对，公开瞬间无代码样本。 |
| `PluginLinks` | Halo 2.27 标准布局 | 2.5.0 | 2.5.0 | confirmed-layout | /links 在 320、390、1440px 四个导航项均可命中，可返回首页。未提交链接。 |
| `plugin-ncm` | 小播放器默认位置 | 1.0.5 | 1.0.5 | confirmed-position | 320 / 390px 播放器距底栏 16px，1440px 右下角显示。使用 --ncm-player-bottom。部分歌词与歌曲搜索请求失败。未验证歌曲卡片和播放。 |
| `PluginLightGallery` | 直达页注入与弹层隔离 | 1.2.1 | 1.2.1 | isolated | 直达瞬间加载插件 CSS、JS 和 zoom 脚本。从首页打开瞬间不复制灯箱脚本，主题图库独立翻页。未验证插件所有灯箱操作。 |

## 局部导航和配色

- plugin-ncm 1.0.5 监听 Swup 4 在页面挂载后自动派发的 `swup:page:view`，主题不重复派发。目标含 `[data-music-card]` 或 `[data-ncm-card]` 且 `window.__haloMusicCard` 不是函数时，整页打开并保留锚点。文章阅读层隐藏未初始化卡片，提示打开原文。卡片分支由本地样本测试覆盖，未验证真实播放。
- Shiki 1.5.2 的 `renderCodeBlock` 全页扫描 `pre > code`，监听 DOMContentLoaded 和 pjax:complete。局部导航只读目标页配置，跳过已有组件、卡片摘要和 excludedLanguages。映射 lightTheme、darkTheme、variant、fontSize。未发现 showLineNumbers、collapse、copy、defaultColor 或 theme 配置。插件自行观察根节点的 class 与 data-color-scheme。
- 评论插件的 init 先注册可见性观察器。首屏交给原生模块，局部插入时才重放挂载脚本。手机主动展开后最多等待 600ms，沿 comment-widget → comment-form → base-form → comment-editor 查找可写框。挂载点持续为空 2.5 秒时提供原文入口。
- 搜索和评论的暗色变量由主题根节点提供，避免后加载的插件 .dark 规则覆盖配色。搜索插件内部选择器变更时需复验安全区和键盘焦点。
- 作者影集初次由 momentFinder.list 渲染，续页按作者和发布时间查询公开接口。已有封面和追加封面均按 pathname 去重。作者页实测 26 条中展示 23 个封面，按每页 10 条查询第 2 页返回 10 条，每页 60 条的第 2 页为空。60 条边界见 `scripts/profile-album.test.mjs`。

## 补充样本

仅在 Chrome 内修改一次瞬间弹层的响应，加入 JS 代码、排除语言和关联文章链接。实测仅包装一个代码块，保留全部四个属性，关联文章在 390px 可打开。Swup 测试在浏览器内把归档中的文章链接临时切换为 data-pjax，确认页面未刷新且切色同步。以上操作没有写入站点，不能证明服务端已渲染 POST 附件。

## 验收边界

本轮未执行评论、回复或 Tracker 点赞写入。主题不依赖 ai-assistant（disabled）。写入流程仅在[隔离环境](runtime-e2e.md)执行。
