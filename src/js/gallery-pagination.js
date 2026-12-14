export function visibleGalleryIndexes(total, activeIndex, maximum = 7) {
  const count = Math.max(0, Number(total) || 0)
  const limit = Math.max(3, Math.min(Number(maximum) || 7, count))
  if (count <= limit) return Array.from({ length: count }, (_, index) => index)

  const active = Math.max(0, Math.min(Number(activeIndex) || 0, count - 1))
  const middleCount = limit - 2
  const middleStart = Math.max(
    1,
    Math.min(active - Math.floor(middleCount / 2), count - 1 - middleCount),
  )

  return [
    0,
    ...Array.from({ length: middleCount }, (_, index) => middleStart + index),
    count - 1,
  ]
}
