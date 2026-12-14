# Halo 插件适配契约

主题可单独展示文章。表中记录各功能最近一次完整验证的基线。升级插件后应重新核对对应功能，特别是搜索组件的内部结构和评论组件的初始化。

| Plugin | Surface | Contract version | Tested version | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| `PluginLinks` | Halo 2.26+ 标准布局与主题导航 | `layout.html` | 2.5.0 | confirmed-layout | 2026-12-14 在共享开发站以 320、390、1440px 浏览 `/links`，检查栏目图标、选中态、完整导航和返回。未改动插件配置或提交链接。 |
| `plugin-ncm` | `css-vars` · 小播放器默认位置 | 1.0.2 | 1.0.5 | confirmed-position | `src/css/layout/mobile-dock.css` 使用公开变量 `--ncm-player-bottom`。2026-12-14 在 Halo Pro 2.27.4 的主题四预览中核对 320、390、844px 视口，播放器与底栏相隔 16px，四项均能命中。1440px 保留原底距 22px。未测试播放和用户手动拖动。 |
| `PluginSearchWidget` | 桌面侧边栏及移动 Header 搜索入口；`pluginFinder.available('PluginSearchWidget')` 与 `SearchWidget.open()`；按 1.7.1 的 `search-modal` / `search-form` Shadow DOM 契约幂等注入响应式样式 | 1.7.1 | 1.7.1 | confirmed | `src/partials/layout.html`、`src/js/main.js`；移动端贴合安全区并隐藏桌面键盘提示，无法匹配内部节点时自动退回插件原样式；共享插件契约 `halo-plugin-search-widget`（基线 1.7.1） |
| `PluginCommentWidget`（渲染与重初始化） | 文章、单页、文章弹层与瞬间详情中的 `<halo:comment>`；首屏、PJAX/AJAX 注入后仅兜底执行插件自身的 `data-pjax` module 初始化脚本，并检测挂载目标避免重复实例；颜色与圆角只使用插件公开 CSS 变量适配 | 3.1.2 | 3.1.2 | confirmed | `src/post.html`、`src/page.html`、`src/moment.html`、`src/js/plugin-widgets.js`、`src/js/sheet.js`、`src/css/foundation/base.css`、`src/css/runtime/interaction.css`；2026-08-09 在 Halo 2.25.4 直达瞬间详情实测只生成 1 个 `comment-widget`，配置、评论列表、验证码与异步块均返回 200，输入区和提交按钮可访问；共享插件契约 `halo-plugin-comment-widget`（基线 3.1.2） |
| `PluginCommentWidget`（评论、回复、点赞写入） | 登录、发表评论 / 回复及对评论点赞；主题不接管写入接口 | 3.1.2 | 3.1.2 | isolated-write-confirmed | 隔离 Halo 2.25.4 使用固定 Comment/Reply 样本；AJAX 详情组件展示评论，公开接口可见 1 条回复，评论点赞写入后刷新计数增长。目标站点自己的审核、验证码与登录策略仍需部署验收。 |
| `PluginMoments` | 首页与列表使用 `content.medium[0]` 作为单一笔记封面，移动首页从第一张卡片起统一进入双栏瀑布流；普通点击通过 AJAX 获取 `/moments/{name}`，在覆盖层内以 `content.medium[]` 原生逐项切换；详情图片与视频按原始比例完整放入媒体舞台，不复用首页封面的裁剪规则；评论主体使用插件注册的 `moment.halo.run / Moment`；`momentFinder.list()` | 1.16.1 | 1.16.1 | confirmed-all-media-boundaries | `PluginMoments-1.16.1.jar` 的 `plugin.yaml` 已核对；隔离 E2E 覆盖 PHOTO、VIDEO、AUDIO、POST、12 图、纯文本、缺失作者、标签筛选、RSS 和详情路由。共享插件契约 `halo-plugin-moments`（基线 1.16.1）。 |
| `Shiki` | 文章、单页和瞬间正文代码块；首屏沿用插件初始化，PJAX/AJAX 后复用插件同源运行时与页面配置，仅包装新插入且尚未位于 `shiki-code` 内的代码块 | 1.4.1 | 1.4.1 | confirmed | `src/js/shiki.js`、`src/js/main.js`、`src/js/sheet.js`；运行时资源路径带 `version=1.4.1`，增量桥接限制为同源，不重放任意正文脚本，也不会重复套娃代码块。 |
| `PluginLightGallery` | Halo 普通内容页自动注入型灯箱插件 | 1.2.1 | — | isolated | 主题不再内置 LightGallery。普通直达页仍由插件自行工作；PJAX/AJAX 详情层不会重放正文脚本或复制全局样式，未适配组件统一回退到“打开原文”，避免重复初始化。基线来自共享契约 `halo-plugin-lightgallery`。 |
| `ai-assistant` | 无主题依赖 | 无 | 2.2.3 disabled | isolated-disabled | 主题不加载此插件，站点插件的启停由管理员维护。 |
| Halo Tracker（核心 API，不是插件） | 文章与瞬间点赞；`POST /apis/api.halo.run/v1alpha1/trackers/upvote`，主体分别为 `content.halo.run / posts / Post` 与 `moment.halo.run / moments / Moment` | `v1alpha1` | Halo 2.25.4 | isolated-write-confirmed | `src/js/upvote.js`、`src/post.html`、`src/moment.html`、`src/partials/moment-card.html`；按钮、计数同步、失败回滚和浏览器去重键通过契约，隔离瞬间与评论点赞均在刷新后确认计数增长。 |

## 续页与评论

- 作者影集初次由 `momentFinder.list` 渲染，续页从公开接口按作者、发布时间查询，核对公开状态和首个附件类型。影集计数只统计已加载的封面。
- 在 3.3.2 的移动评论区，用户主动展开后最多等待 600ms 聚焦可写编辑框。挂载点持续为空 2.5 秒时提供原文入口。插件已显示内容时，加载及提交由插件处理。
- 复核步骤见[隔离环境测试](runtime-e2e.md)。评论、回复及点赞写入仅可在专用测试内容上执行。
