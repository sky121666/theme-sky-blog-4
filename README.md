<p align="center"><img src="https://raw.githubusercontent.com/sky121666/theme-sky-blog-4/main/public/assets/images/theme-icon.svg" width="64" height="64" alt=""></p>
<h1 align="center">sky blog4</h1>
<p align="center">集日常图文、照片影集与长文归档于一体的 Halo 主题。</p>
<p align="center">
  <a href="https://www.5ee.net/?preview-theme=theme-sky-blog-4">在线预览</a> · <a href="https://github.com/sky121666/theme-sky-blog-4/releases/tag/v1.0.11">v1.0.11</a> · Halo ≥ 2.28.1 · Swup 4 · Tailwind CSS 4 · 简体中文 / English · <a href="LICENSE">GPL-3.0-only</a>
</p>

![浅色首页，左侧为站点导航，右侧以四栏瀑布流展示日常图文](https://raw.githubusercontent.com/sky121666/theme-sky-blog-4/main/docs/screenshots/desktop-daily.jpg)

## 基本参数

| 项目 | 规格 | 项目 | 规格 |
| --- | --- | --- | --- |
| 主题名称 | sky blog4 | 主题标识 | `theme-sky-blog-4` |
| 正式版本 | 1.0.11 | Halo 要求 | ≥ 2.28.1 |
| 必装插件 | 无，推荐「瞬间」`PluginMoments` | 无刷新引擎 | Swup 4.10.0 |
| 配色模式 | 浅色 / 深色 / 跟随系统 | 响应式布局 | 320px–1440px+ |
| 界面语言 | 简体中文 / English | 开源协议 | [GPL-3.0-only](LICENSE) |
| 首屏预算（gzip） | JS ≤ 17 KiB / CSS ≤ 17 KiB | 样式框架 | Tailwind CSS 4 |

## 界面预览

在线预览：[https://www.5ee.net/?preview-theme=theme-sky-blog-4](https://www.5ee.net/?preview-theme=theme-sky-blog-4)

| 日常瀑布流 | 方格影集 |
| :---: | :---: |
| ![图文卡片与标签](https://raw.githubusercontent.com/sky121666/theme-sky-blog-4/main/docs/screenshots/desktop-daily.jpg) | ![按方形封面浏览影集](https://raw.githubusercontent.com/sky121666/theme-sky-blog-4/main/docs/screenshots/desktop-album.jpg) |
| **图文阅读层** | **深色作者页** |
| ![左侧看大图，右侧读正文与标签](https://raw.githubusercontent.com/sky121666/theme-sky-blog-4/main/docs/screenshots/desktop-photo.jpg) | ![深色模式下的作者简介与影集](https://raw.githubusercontent.com/sky121666/theme-sky-blog-4/main/docs/screenshots/desktop-author.jpg) |

<table align="center">
  <tr><th>手机日常与收展底栏</th><th>手机方格影集</th></tr>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/sky121666/theme-sky-blog-4/main/docs/screenshots/mobile-daily.jpg" width="230" alt="双栏图文与悬浮底栏"></td>
    <td align="center"><img src="https://raw.githubusercontent.com/sky121666/theme-sky-blog-4/main/docs/screenshots/mobile-album.jpg" width="230" alt="三列方格影集"></td>
  </tr>
</table>

*截图使用示例图文与 [Unsplash 公开摄影](docs/screenshots/SOURCES.md)，主题安装包不含演示内容。*

## 首页如何切换

```mermaid
flowchart LR
    A{"启用「瞬间」？"} -->|是| B["首页 · 日常 / 影集"]
    B --> C["沉浸看图与阅读"]
    A -->|否| D["首页 · 按分类浏览文章"]
    B <--> E["Swup 无刷新导航"]
    D <--> E
    E <--> F["归档 / 分类 / 标签 / 作者页"]
```

### 后台主题设置

| 分组 | 可调整内容 |
| --- | --- |
| 外观 | 配色、站点标识、侧栏与卡片布局 |
| 首页 | 首批加载条数、日常与影集切换栏 |
| 导航 | 默认首页、文章、分类、标签 4 项，也可读取站点菜单前 4 个有效一级栏目 |
| 功能 | 搜索、登录、明暗切换等工具，评论、点赞、分享等互动 |
| 备案 | ICP 备案与公网安备号码、查询链接、内置或 Iconify 图标 |

## 页面与插件

| 页面 | 主要功能 |
| --- | --- |
| 日常与影集 | 瀑布流看图文，方格按封面找照片。打开一格可浏览整组附件。 |
| 瞬间列表与详情 | 按标签筛选，支持多图、视频、音频、纯文字与关联文章。 |
| 文章与归档 | 在阅读层或原文读长文，按年月浏览、按日期跳转。 |
| 分类与标签 | 查看各项文章数，进入对应文章列表。 |
| 作者主页 | 查看简介、文章与影集，按照片或视频筛选。 |
| 独立页面与错误页 | 支持关于、项目等单页，提供 404、其他 4xx 和 5xx 页面。 |

| 插件 | 安装建议 | 适配范围 |
| --- | --- | --- |
| [瞬间](https://www.halo.run/store/apps/app-SnwWD/releases) `PluginMoments` | 推荐可选 | 1.20.1 · 日常、影集、瞬间详情（含心情/位置/天气与后续追加） |
| 评论 `PluginCommentWidget` | 可选 | 3.6.0 · 文章、单页、瞬间与阅读层的原生评论表单、高亮与分页同步 |
| 搜索 `PluginSearchWidget` | 可选 | 1.8.0 · 桌面侧栏与手机顶栏搜索 |
| 代码高亮 `shiki` | 可选 | 1.5.2 · 原文、无刷新切页与阅读层的代码块 |
| 链接 `PluginLinks` | 可选 | 2.6.0 · Halo 2.28 标准布局与主题导航 |
| 音乐播放器 `plugin-ncm` | 可选 | 1.0.7 · 悬浮播放器避让手机底栏、Swup 4 续播桥接与音乐卡片回退 |
| 灯箱 `PluginLightGallery` | 可选 | 1.2.1 · 仅直达原文时由插件处理，瞬间图库由主题提供 |

[查看插件版本与适配记录](docs/plugin-adaptation.md)

## 三步安装

1. 下载 [theme-sky-blog-4-1.0.11.zip](https://github.com/sky121666/theme-sky-blog-4/releases/download/v1.0.11/theme-sky-blog-4-1.0.11.zip)。
2. 在 Halo 后台进入「主题 → 主题管理 → 上传安装 / 升级」，上传 ZIP 并启用 **sky blog4**。
3. 只写文章即可开始使用。想展示影集，启用「瞬间」并发布一条首个附件为照片或视频的公开瞬间。

## 开发构建

使用 Node.js 22、pnpm 10.12.1 和系统工具 `zip`、`unzip`，安装包输出到 `dist/`。

```sh
pnpm install --frozen-lockfile
pnpm verify
```

主题不接入第三方统计 · [开源许可](LICENSE) · [第三方软件声明](THIRD_PARTY_NOTICES.md) · [反馈问题](https://github.com/sky121666/theme-sky-blog-4/issues)
