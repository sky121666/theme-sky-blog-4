// 同一栏目可能有子路径或多个筛选链接。选择最具体的匹配，重名或重复链接只选第一项。
export function activeNav(links, page, post) {
  const path = page.pathname.replace(/\/$/, '') || '/'
  let selected
  let best = -1
  let filters = 0
  for (const link of links) {
    if (link.origin !== page.origin || link.target || link.hash) continue
    const route = link.pathname.replace(/\/$/, '') || '/'
    const query = new URLSearchParams(link.search)
    query.delete('preview-theme')
    if ([...query].some(([key, value]) => !page.searchParams.getAll(key).includes(value))) continue

    // 先比较路径，再比较同一路径上的筛选条件，避免父栏目因参数较多盖过子栏目。
    let score = 0
    if (route === path || path.startsWith(route + '/')) score = route.length
    else if (!(post && link.dataset.nav === 'archives') &&
      !(route === '/' && /^\/moments(\/|$)/.test(path))) continue
    if (score > best || (score === best && query.size > filters)) {
      best = score
      filters = query.size
      selected = link
    }
  }
  return selected
}
