// 缩略图拖动排序的纯计算函数（ThumbStrip 专用，边界用例见 thumbDrag.spec.ts）。
export const DRAG_THRESHOLD_PX = 4
export const EDGE_SCROLL_ZONE_PX = 32
export const EDGE_SCROLL_STEP_PX = 12
export const EDGE_SCROLL_TICK_MS = 50

/** 指针 x 落在第几个插入槽（0..n）；与某中点等值时算其后（右侧）槽 */
export function slotFromPointerX(x: number, midXs: readonly number[]): number {
  let i = 0
  while (i < midXs.length && x >= midXs[i]) i++
  return i
}

/** 插入槽换算 moveItem 目标下标：槽在被拖项右侧时先移除再插，需 -1 */
export function targetIndexForSlot(slot: number, from: number, total: number): number {
  if (total <= 1) return 0
  const to = slot > from ? slot - 1 : slot
  return Math.max(0, Math.min(total - 1, to))
}

/**
 * 拖动中的让位位移（Windows 资源管理器式）：-1 左移一格、1 右移一格、0 不动。
 * 被拖项原位置由隐藏的本体留出空位，落点缺口通过其余项整体平移半开。
 */
export function shiftForIndex(i: number, from: number, to: number): -1 | 0 | 1 {
  if (to > from && i > from && i <= to) return -1
  if (to < from && i >= to && i < from) return 1
  return 0
}

/** 指针距条左右边缘 < zone 时的滚动方向；恰好等于边界不算 */
export function edgeScrollDir(
  pointerX: number,
  left: number,
  right: number,
  zone = EDGE_SCROLL_ZONE_PX,
): -1 | 0 | 1 {
  if (pointerX < left + zone) return -1
  if (pointerX > right - zone) return 1
  return 0
}
