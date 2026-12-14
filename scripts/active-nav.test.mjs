import assert from 'node:assert/strict'
import test from 'node:test'
import { activeNav } from '../src/js/active-nav.js'

const address = path => new URL(path, 'https://blog.example')
function link(path, nav = 'link', target = '') {
  return Object.assign(address(path), { dataset: { nav }, target })
}

test('两个端按菜单链接选择栏目，独立瞬间入口优先于首页，重复项只选第一个', () => {
  const home = link('/', 'home')
  const moments = link('/moments/', 'moments')
  const links = [home, moments, link('/moments'), link('/about', 'about')]
  assert.equal(activeNav(links, address('/')), home)
  assert.equal(activeNav(links, address('/moments/lake')), moments)
  assert.equal(activeNav([home], address('/moments/page/2')), home)
  assert.equal(activeNav(links, address('/about-us')), undefined)
})

test('从子栏目返回时按路径边界匹配，外站、锚点及新窗口不占用当前项', () => {
  const parent = link('/categories')
  const child = link('/categories/travel')
  const links = [link('https://other.example/categories/travel'), link('/categories/travel#map'), link('/categories/travel', 'link', '_blank')]
  assert.equal(activeNav(links, address('/categories/travel')), undefined)
  assert.equal(activeNav([parent, child], address('/categories/travel/page/2')), child)
  assert.equal(activeNav([parent, child], address('/categories/travelog')), parent)
})

test('同路径的筛选栏目按实际参数区分，预览参数不参与选中判断', () => {
  const all = link('/moments?preview-theme=theme-sky-blog-4')
  const diary = link('/moments?tag=旅行')
  const links = [all, diary]
  assert.equal(activeNav(links, address('/moments?preview-theme=theme-sky-blog-4&tag=旅行')), diary)
  assert.equal(activeNav(links, address('/moments?tag=生活')), all)
  assert.equal(activeNav([diary], address('/moments')), undefined)
})

test('父栏目筛选条件再多，也优先选中匹配的子栏目', () => {
  const parent = link('/categories?year=2026&view=all&sort=desc')
  const child = link('/categories/a')
  const page = address('/categories/a?year=2026&view=all&sort=desc')
  assert.equal(activeNav([parent, child], page), child)
  assert.equal(activeNav([child, parent], page), child)
})

test('自定义文章链接优先精确匹配，缺少对应栏目再归入文章归档', () => {
  const archive = link('/journal', 'archives')
  const direct = link('/posts/lake')
  assert.equal(activeNav([archive, direct], address('/posts/lake'), true), direct)
  assert.equal(activeNav([archive, direct], address('/posts/road'), true), archive)
  assert.equal(activeNav([archive, direct], address('/posts/road'), false), undefined)
})
