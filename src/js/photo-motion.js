// 首页换列和详情共用一套裁切。所有帧等比缩放，屏幕中的圆角换算到图片坐标。
export function photoFrame({ left, top, width, height, radius = 0 }, image, fit = 'cover') {
  const { naturalWidth, naturalHeight } = image
  const scale = (fit === 'cover' ? Math.max : Math.min)(width / naturalWidth, height / naturalHeight)
  const dx = (width - naturalWidth * scale) / 2
  const dy = (height - naturalHeight * scale) / 2
  const insetX = Math.max(0, -dx / scale)
  const insetY = Math.max(0, -dy / scale)
  return {
    transform: `translate(${left + dx}px, ${top + dy}px) scale(${scale})`,
    clipPath: `inset(${insetY}px ${insetX}px round ${radius / scale}px)`,
  }
}

export function photoLayer(className, src, { naturalWidth, naturalHeight }) {
  const image = document.createElement('img')
  image.className = className
  image.alt = ''
  image.setAttribute('aria-hidden', 'true')
  image.src = src
  image.style.width = naturalWidth + 'px'
  image.style.height = naturalHeight + 'px'
  return image
}
