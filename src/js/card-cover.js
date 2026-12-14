// 卡片只保留有限预览比例，详情仍由图库使用完整媒体尺寸。
export function cardCoverShape(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 'landscape'
  const ratio = width / height
  return ratio < 0.9 ? 'portrait' : ratio > 1.1 ? 'landscape' : 'square'
}

export function prepareCardCover(media) {
  const cover = media.closest('.xhs-card .cover, .xhs-card .moment-cover')
  if (!cover) return
  // 已排进瀑布流且到过屏幕的槽位保持这次占位裁切，真实比例留到下一次重排再取。
  if (cover.closest?.('.xhs-card')?.dataset.masonryColumn && cover.getBoundingClientRect().top < window.innerHeight) return
  cover.dataset.coverShape = cardCoverShape(
    media.naturalWidth || media.videoWidth,
    media.naturalHeight || media.videoHeight,
  )
}
