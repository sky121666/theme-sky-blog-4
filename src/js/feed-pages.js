// 只跟随当前列表实际给出的链接。瞬间插件的分页链接可能省略正在筛选的 tag。
export function continuation(href, base, moments) {
  if (!href) return
  let url
  try {
    url = new URL(href, base)
  } catch {
    return
  }
  if (url.origin !== base.origin || url.username || url.password) return
  url.hash = ''
  if (moments) {
    if (!/^\/moments(?:\/page\/[1-9]\d*)?\/?$/.test(url.pathname)) return
    const tags = base.searchParams.getAll('tag')
    const next = url.searchParams.getAll('tag')
    if (!next.length) {
      for (const tag of tags) url.searchParams.append('tag', tag)
    } else if (JSON.stringify(tags.sort()) !== JSON.stringify(next.sort())) return
  }
  return url.href
}

// 首页首批数量和插件页长独立。沿服务端提供的页链走过重叠区，不按首批条数猜页码。
export function freshCards(cards, known) {
  const batch = new Set()
  const unique = []
  for (const card of cards) {
    const key = cardKey(card)
    if (!key) throw new Error('缺少卡片标识')
    if (!known.has(key) && !batch.has(key)) {
      batch.add(key)
      unique.push(card)
    }
  }
  return unique
}

export function cardKey(card) {
  return card.dataset.momentUrl || card.dataset.postName || card.getAttribute?.('href') || card.querySelector('a[data-open-post]')?.getAttribute('href')
}
