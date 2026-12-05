// 画布命中测试：自由排版缩放手柄/旋转手柄/照片点选。
import type { useCanvasView } from '../../composables/useCanvasView'
import type { PhotoItem, RectMm } from '../../types/layout'
import type { HandleId } from '../../lib/layout/resize'

const HANDLE_HIT_PX = 7
/** 旋转手柄位于顶边中点上方 28px */
const ROTATE_OFFSET_PX = 28

type View = ReturnType<typeof useCanvasView>

export interface HandleHit {
  handle: HandleId
  rotate: boolean
}

/** 命中选中照片的缩放手柄或旋转手柄（屏幕像素坐标） */
export function hitHandle(
  view: View,
  bleedMm: number,
  rect: RectMm,
  pxX: number,
  pxY: number,
): HandleHit | null {
  const cx = view.screenX(rect.xMm + rect.wMm / 2, bleedMm)
  const hx = view.screenX(rect.xMm + rect.wMm, bleedMm)
  const hy = view.screenY(rect.yMm + rect.hMm, bleedMm)
  const lx = view.screenX(rect.xMm, bleedMm)
  const ly = view.screenY(rect.yMm, bleedMm)
  const mx = (lx + hx) / 2
  const my = (ly + hy) / 2
  const points: [HandleId, number, number][] = [
    ['nw', lx, ly], ['n', mx, ly], ['ne', hx, ly], ['e', hx, my],
    ['se', hx, hy], ['s', mx, hy], ['sw', lx, hy], ['w', lx, my],
  ]
  for (const [handle, x, y] of points) {
    if (Math.abs(pxX - x) <= HANDLE_HIT_PX && Math.abs(pxY - y) <= HANDLE_HIT_PX) {
      return { handle, rotate: false }
    }
  }
  if (Math.abs(pxX - cx) <= HANDLE_HIT_PX && Math.abs(pxY - (ly - ROTATE_OFFSET_PX)) <= HANDLE_HIT_PX) {
    return { handle: 'n', rotate: true }
  }
  return null
}

/** 点选命中照片：从最顶层向下，跳过隐藏与缺 rect 项；rotation 反向旋转后判定 */
export function hitItem(
  items: PhotoItem[],
  rects: (RectMm | null)[],
  mmX: number,
  mmY: number,
): string | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    const rect = rects[i]
    if (!rect || !item.visible) continue
    const cx = rect.xMm + rect.wMm / 2
    const cy = rect.yMm + rect.hMm / 2
    const rad = (-(item.rotation % 360) * Math.PI) / 180
    const dx = mmX - cx
    const dy = mmY - cy
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad) + cx
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad) + cy
    if (rx >= rect.xMm && rx <= rect.xMm + rect.wMm && ry >= rect.yMm && ry <= rect.yMm + rect.hMm) {
      return item.id
    }
  }
  return null
}
