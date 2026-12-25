import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { JSDOM } from 'jsdom'
import test from 'node:test'
import assert from 'node:assert/strict'

const { window } = new JSDOM('<div id="app"></div>')
for (const key of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'SVGElement', 'getComputedStyle', 'MutationObserver', 'HTMLInputElement']) globalThis[key] = window[key]
const { createApp, h, nextTick } = await import('vue')
const { FormKit, FormKitSchema, plugin, defaultConfig } = await import('@formkit/vue')
const { getNode } = await import('@formkit/core')
const forms = parse(readFileSync('settings.yaml', 'utf8')).spec.forms
const schema = forms[0].formSchema
// Halo 扩展输入在这里仅模拟提交值，分组、条件渲染、序列化都由 FormKit 执行。
function adapt(fields) {
  fields.forEach(field => {
    if (['attachment', 'iconify', 'code', 'color'].includes(field.$formkit)) field.$formkit = 'text'
    if (field.$formkit === 'switch') field.$formkit = 'checkbox'
    if (field.$formkit === 'group') adapt(field.children)
  })
}
adapt(schema)
async function mount(value = {}, schema = forms[0].formSchema) {
  const app = createApp({ render: () => h(FormKit, { type: 'form', id: 'form', actions: false, value }, () => h(FormKitSchema, { schema })) })
  app.use(plugin, defaultConfig)
  app.mount('#app')
  await nextTick()
  const form = getNode('form')
  const save = () => JSON.parse(JSON.stringify(form.value))
  async function change(path, value) {
    await (path === 'tab' ? getNode('sky4_section') : form.at(path)).input(value)
    await nextTick()
    await form.settled
    await nextTick()
  }
  return { change, save, close: () => app.unmount() }
}

test('新装切换三个分区后保存配色，重开保留默认值', async () => {
  const a = await mount()
  await a.change('tab', 'brand')
  await a.change('tab', 'layout')
  await a.change('tab', 'colors')
  await a.change('palette', 'pine')
  const saved = a.save()
  a.close()
  assert.equal(saved.palette, 'pine')
  assert.equal(saved.brand.display, 'text')
  assert.deepEqual(saved.layout, { sidebar_density: 'balanced', feed_density: 'balanced' })
  const b = await mount(saved)
  await b.change('tab', 'brand')
  await b.change('tab', 'layout')
  assert.deepEqual(b.save(), saved)
  b.close()
})

for (const [path, next, display = 'text', source = 'iconify'] of [
  ['brand.text.title', '主页'], ['brand.text.subtitle', '记录生活'],
  ['brand.display', 'image'], ['brand.image.url', '/logo.png', 'image'],
  ['brand.logo.source', 'svg', 'logo'], ['brand.logo.icon', '<svg/>', 'logo'],
  ['brand.logo.svg', '<svg/>', 'logo', 'svg'],
  ['layout.sidebar_density', 'compact'], ['layout.feed_density', 'compact'],
]) {
  test(`FormKit 深层修改、切分区、再保存配色和只读重开 ${path}`, async () => {
    const [panel, ...keys] = path.split('.')
    const a = await mount({ brand: { display, logo: { source, icon: '', svg: '' } } })
    await a.change('tab', panel)
    await a.change(path, next)
    await a.change('tab', 'colors')
    const saved = a.save()
    a.close()
    assert.ok(!('edited' in saved[panel]))
    assert.equal(keys.reduce((data, key) => data[key], saved[panel]), next)
    const b = await mount(saved)
    await b.change('color_scheme', 'dark')
    assert.deepEqual(b.save()[panel], saved[panel])
    await b.change('tab', panel)
    await b.change('tab', 'colors')
    assert.deepEqual(b.save()[panel], saved[panel])
    b.close()
  })
}

test('两种备案独立开关，收起后保存仍保留号码、链接和图标', async () => {
  const fields = forms.find(form => form.group === 'footer').formSchema
  adapt(fields)
  const visibleIcons = () => document.querySelectorAll('input[name$="_icon"]').length
  const a = await mount({}, fields)
  assert.equal(visibleIcons(), 0)
  for (const key of ['record', 'public_security']) {
    await a.change('show_' + key, true)
    assert.equal(visibleIcons(), 1)
    await a.change(key + '_number', '  12345678901234  ')
    await a.change(key + '_icon', '<svg><circle r="4"/></svg>')
    await a.change(key + '_link', 'https://example.org/' + key)
    await a.change('show_' + key, false)
    assert.equal(visibleIcons(), 0)
  }
  const saved = a.save()
  a.close()
  const b = await mount(saved, fields)
  for (const key of ['record', 'public_security']) {
    await b.change('show_' + key, true)
    assert.equal(b.save()[key + '_number'].trim(), '12345678901234')
    assert.equal(b.save()[key + '_link'], 'https://example.org/' + key)
    assert.match(b.save()[key + '_icon'], /circle/)
  }
  assert.equal(visibleIcons(), 2)
  b.close()
})

test('首次填写后在图标、文字、图片和配色间切换，隐藏内容仍在', async () => {
  const a = await mount()
  await a.change('tab', 'brand')
  await a.change('brand.text.title', '标题')
  await a.change('brand.display', 'logo')
  await a.change('brand.logo.icon', '<svg id="icon"/>')
  await a.change('brand.logo.source', 'svg')
  await a.change('brand.logo.svg', '<svg id="custom"/>')
  await a.change('brand.display', 'image')
  await a.change('brand.image.url', '/logo.png')
  await a.change('tab', 'colors')
  await a.change('tab', 'layout')
  await a.change('layout.feed_density', 'compact')
  await a.change('tab', 'colors')
  await a.change('primary_color', '#123456')
  await a.change('palette', 'indigo')
  const saved = a.save()
  a.close()
  const b = await mount(saved)
  await b.change('palette', 'custom')
  await b.change('tab', 'brand')
  await b.change('brand.display', 'text')
  await b.change('brand.display', 'logo')
  await b.change('brand.logo.source', 'iconify')
  const restored = b.save()
  b.close()
  assert.equal(restored.layout.feed_density, 'compact')
  const c = await mount(restored)
  await c.change('tab', 'layout')
  await c.change('tab', 'brand')
  assert.deepEqual(c.save(), restored)
  c.close()
  assert.equal(restored.primary_color, '#123456')
  assert.equal(restored.brand.text.title, '标题')
  assert.equal(restored.brand.image.url, '/logo.png')
  assert.equal(restored.brand.logo.icon, '<svg id="icon"/>')
  assert.equal(restored.brand.logo.svg, '<svg id="custom"/>')
})
