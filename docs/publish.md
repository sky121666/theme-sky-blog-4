# sky-blog-3(ins风) 发布流程

当前正式版为 `1.0.1`，最低要求为 Halo `>=2.27.0`。插件版本与只读验证范围见[适配记录](plugin-adaptation.md)。

获准发布后沿用同系列主题和插件的独立仓库、版本标签及单个可安装附件。GitHub Release 和 Halo 首次上架分别处理。当前工作流只上传 GitHub 附件。

## 发布前

1. 核对主题作者、仓库、许可证和问题反馈地址。对外只使用经过检查的主题源码，排除本机验收目录、历史资料、演示数据和私有配置。公开前确认演示图片的使用权。
2. 使用 Node.js 22、pnpm 10.12.1，执行 `pnpm install --frozen-lockfile` 和 `pnpm verify`。核对 `theme.yaml` 与 `package.json` 的版本，以及唯一 ZIP 的 SHA-256。
3. 在独立 Halo 环境验证全新安装、后台保存、重载、切换和卸载。覆盖文章首页、启用和停用瞬间、手机与桌面、直接打开和无刷新导航。插件版本与写入范围见[插件契约](plugin-adaptation.md)和[隔离测试](runtime-e2e.md)。

## GitHub Release

1. 确认仓库对外可访问，分支检查通过。核对发布标签 `v1.0.1` 指向已验证的提交，再使用[更新日志](../CHANGELOG.md)撰写 Release。
2. 发布 Release 后，工作流校验版本与附件数量，调用 Halo 复用工作流构建并上传主题。下载已上传的 ZIP，对照验证阶段的 SHA-256。若任一环节失败，暂停市场提交。
3. 未登录访问 README、许可证、问题反馈和下载页。使用发布附件做一次安装检查，确认下载到的是 `theme-sky-blog-4-1.0.1.zip`。

## Halo 应用市场

1. 开发者本人阅读并确认所需协议。核对开发者身份和现有草稿，首次上架仅建立一个主题条目。
2. 使用[市场资料](marketplace.md)填写图标、截图、版本说明、兼容范围和可选插件，版本填写 `1.0.1`。如实说明 AI 辅助范围、人工复核和维护安排。
3. 选用经过回读验证的主题 ZIP。检查预览与隐私信息，获得提交授权后送审。审核期间在同一条目更新材料。
4. 上架后若要自动同步，另行配置本主题的市场应用 ID 与仓库机密，复核权限再启用。不要沿用其他产品的 ID。

## 回退

升级前保留 Halo 数据、主题配置和旧包。异常时先切回已验证的备用主题，在副本中恢复配置与旧包。修复后使用新版本号，保留原发布记录和校验值。

## 官方依据

- [主题发布检查](https://docs.halo.run/developer-guide/theme/release-checklist)
- [发布应用](https://docs.halo.run/developer-guide/app-store/publish-app)
- [应用审核指南](https://docs.halo.run/developer-guide/app-store/app-review-guidelines)
- [主题设置](https://docs.halo.run/developer-guide/theme/settings) · [表单定义](https://docs.halo.run/developer-guide/form-schema)
