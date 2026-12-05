// 自由排版缩放手柄几何：纯函数，交互控制器与测试共用。
import type { RectMm } from '../../types/layout'

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export const MIN_SIZE_MM = 5

/** 由拖动增量得到目标矩形；last 为本次拖动起始矩形，minMm 为最小边长 */
export function resizeRect(
  last: RectMm,
  handle: HandleId,
  dxMm: number,
  dyMm: number,
  minMm = MIN_SIZE_MM,
): RectMm {
  let { xMm: x, yMm: y, wMm: w, hMm: h } = last
  if (handle.includes('e')) w = last.wMm + dxMm
  if (handle.includes('w')) w = last.wMm - dxMm
  if (handle.includes('s')) h = last.hMm + dyMm
  if (handle.includes('n')) h = last.hMm - dyMm
  w = Math.max(minMm, w)
  h = Math.max(minMm, h)
  if (handle.includes('w')) x = last.xMm + last.wMm - w
  if (handle.includes('n')) y = last.yMm + last.hMm - h
  if (handle === 'n' || handle === 's') {
    x = last.xMm
    w = last.wMm
  }
  if (handle === 'e' || handle === 'w') {
    y = last.yMm
    h = last.hMm
  }
  return { xMm: x, yMm: y, wMm: w, hMm: h }
}
