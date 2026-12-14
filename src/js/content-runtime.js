import { initialiseCommentWidgets } from './plugin-widgets.js'
import { prepareCommentInvite } from './comment-invite.js'
import { initialiseShikiCode } from './shiki.js'
import { initialiseUpvotes } from './upvote.js'

// 只挂载主题明确支持且可重复初始化的内容能力。
// 不执行正文中的任意脚本；其他交互插件在 AJAX 详情中降级为普通内容或原文入口。
const contentAdapters = Object.freeze([
  {
    name: 'comments',
    mount: (scope, source) => initialiseCommentWidgets(scope, source),
  },
  {
    name: 'shiki',
    mount: (scope, source) => initialiseShikiCode(scope, source),
  },
  {
    name: 'upvotes',
    mount: (scope) => initialiseUpvotes(scope),
  },
])

export function initialiseContentRuntime(scope = document, source = document, momentUrl) {
  // 插件按可见性懒挂载，先确定本次手机阅读是否折起空表单。
  if (momentUrl) prepareCommentInvite(scope.querySelector('.moment-sheet-panel'), momentUrl)
  contentAdapters.forEach((adapter) => adapter.mount(scope, source))
}

export const supportedContentAdapters = contentAdapters.map((adapter) => adapter.name)
