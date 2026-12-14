import assert from 'node:assert/strict'
import test from 'node:test'
import { photoFrame } from '../src/js/photo-motion.js'

const image = { naturalWidth: 1500, naturalHeight: 1000 }

test('120px 方形裁切在照片坐标中居中，屏幕圆角仍为 3px', () => {
  const frame = photoFrame({ left: 12, top: 272, width: 120, height: 120, radius: 3 }, image)
  assert.equal(frame.transform, 'translate(-18px, 272px) scale(0.12)')
  assert.equal(frame.clipPath, 'inset(0px 250px round 25px)')
})

test('横图在 390px 手机详情中完整显示，留白上下平分', () => {
  const frame = photoFrame({ left: 0, top: 56, width: 390, height: 300 }, image, 'contain')
  assert.equal(frame.transform, 'translate(0px, 76px) scale(0.26)')
  assert.equal(frame.clipPath, 'inset(0px 0px round 0px)')
})

test('竖图从横封面打开不压扁，裁剪只作用于上下边', () => {
  const portrait = { naturalWidth: 1000, naturalHeight: 1500 }
  const rect = { left: 30, top: 80, width: 200, height: 150 }
  assert.deepEqual(photoFrame(rect, portrait), {
    transform: 'translate(30px, 5px) scale(0.2)',
    clipPath: 'inset(375px 0px round 0px)',
  })
  assert.deepEqual(photoFrame(rect, portrait, 'contain'), {
    transform: 'translate(80px, 80px) scale(0.1)',
    clipPath: 'inset(0px 0px round 0px)',
  })
})
