# sky blog4 发布流程

当前正式版为 `1.0.3`，最低要求为 Halo `>=2.27.0`。插件版本与只读验证范围见[适配记录](plugin-adaptation.md)。

发布 GitHub Release 才会触发 `Publish theme`。首次审核期间，`v1.0.2` 只上传 GitHub 附件，由开发者在 Halo 应用市场 `app-cnlahebh` 手动更新安装包。后续版本自动发布市场版本并同步 README。

## 发布前

1. 核对主题作者、仓库、许可证和问题反馈地址。对外只使用经过检查的主题源码，排除本机验收目录、历史资料、演示数据和私有配置。公开前确认演示图片的使用权。
2. 使用 Node.js 22、pnpm 10.12.1，执行 `pnpm install --frozen-lockfile` 和 `pnpm verify`。核对 `theme.yaml` 与 `package.json` 的版本，以及唯一 ZIP 的 SHA-256。
3. 在独立 Halo 环境验证全新安装、后台保存、重载、切换和卸载。覆盖文章首页、启用和停用瞬间、手机与桌面、直接打开和无刷新导航。插件版本与写入范围见[插件契约](plugin-adaptation.md)和[隔离测试](runtime-e2e.md)。
4. 在 [Halo 个人访问令牌页面](https://www.halo.run/uc/profile?tab=pat) 创建 PAT，勾选「应用市场开发者版本管理」和「同步 GitHub README」权限。在 GitHub 仓库 Settings → Secrets and variables → Actions 中添加仓库 Secret `HALO_PAT`。配置完成前不要发布新 Release。

## GitHub Release

1. 确认仓库对外可访问，分支检查通过。核对新标签 `v<版本号>` 指向已验证的提交，再使用[更新日志](../CHANGELOG.md)撰写 Release。
2. 发布 Release 后，`verify` 校验主题与安装包，`publish` 调用 Halo 复用工作流上传 GitHub 附件、发布市场版本并同步 README。最后 `verify-upload` 下载 GitHub 附件，核对 SHA-256。若校验失败，先检查两端发布状态，避免重复提交。
3. 未登录访问 README、许可证、问题反馈和下载页。核对附件名与本次版本一致，使用发布附件做一次安装检查。

## Halo 应用市场

1. 开发者本人阅读并确认所需协议。核对开发者身份和现有草稿，沿用已有条目 `app-cnlahebh`。
2. 使用[市场资料](marketplace.md)填写图标、截图、版本说明、兼容范围和可选插件，版本填写本次版本号（不带 v）。如实说明 AI 辅助范围、人工复核和维护安排。
3. 选用经过回读验证的主题 ZIP。检查预览与隐私信息，获得提交授权后送审。审核期间在同一条目更新材料。

## 回退

升级前保留 Halo 数据、主题配置和旧包。异常时先切回已验证的备用主题，在副本中恢复配置与旧包。修复后使用新版本号，保留原发布记录和校验值。

## 官方依据

- [主题发布检查](https://docs.halo.run/developer-guide/theme/release-checklist)
- [发布应用](https://docs.halo.run/developer-guide/app-store/publish-app)
- [应用审核指南](https://docs.halo.run/developer-guide/app-store/app-review-guidelines)
- [主题设置](https://docs.halo.run/developer-guide/theme/settings) · [表单定义](https://docs.halo.run/developer-guide/form-schema)
