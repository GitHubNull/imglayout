// 拼接几何：后端 render/stitch/geom.rs 的 TS 镜像（状态行/预览实时计算用）。
// 公式文字见 doc/spec/stitch-schema.md；数值用例与 Rust 内联测试逐字相同，改动必须双端同步。
import type { ImageConfig, Spacing, StitchItem } from '../../types/stitch'

export interface PlacedItem {
  index: number
  x: number
  y: number
  w: number
  h: number
}

/** 有效像素尺寸：登记尺寸（已含 EXIF 换边）→ 90° 旋转换边 → crop 归一化缩放。 */
export function effectiveSize(
  assetW: number,
  assetH: number,
  item: Pick<StitchItem, 'rotation' | 'crop'>,
): { w: number; h: number } {
  const swap = item.rotation % 180 === 90
  const w = swap ? assetH : assetW
  const h = swap ? assetW : assetH
  if (!item.crop) return { w, h }
  return { w: Math.max(1, Math.round(w * item.crop.w)), h: Math.max(1, Math.round(h * item.crop.h)) }
}

/** 间距/边框换算为 px；base 为百分比基准（语义见 schema 文档）。 */
export function resolveSpacing(sp: Spacing, basePx: number): number {
  return sp.unit === 'px' ? sp.value : (sp.value / 100) * basePx
}

function scaledSizes(cfg: ImageConfig, sizes: Array<[number, number]>): Array<[number, number]> {
  if (cfg.sizeMode === 'original') return sizes
  // 统一尺寸：垂直/网格按最小宽、水平按最小高缩（不放大损画质）；free 不缩放
  if (cfg.direction === 'vertical' || cfg.direction === 'grid') {
    const uni = Math.max(1, Math.min(...sizes.map((s) => s[0])))
    return sizes.map(([w, h]) => [uni, Math.max(1, Math.round((h * uni) / Math.max(1, w)))])
  }
  if (cfg.direction === 'horizontal') {
    const uni = Math.max(1, Math.min(...sizes.map((s) => s[1])))
    return sizes.map(([w, h]) => [Math.max(1, Math.round((w * uni) / Math.max(1, h))), uni])
  }
  return sizes
}

/** 静态拼接布局：返回 { 输出宽, 输出高, 各图摆放 }。sizes = 各 item 的有效尺寸。 */
export function layoutStatic(
  cfg: ImageConfig,
  sizes: Array<[number, number]>,
): { w: number; h: number; placed: PlacedItem[] } {
  if (sizes.length === 0) return { w: 0, h: 0, placed: [] }
  switch (cfg.direction) {
    case 'vertical':
      return layoutStack(cfg, sizes, true)
    case 'horizontal':
      return layoutStack(cfg, sizes, false)
    case 'grid':
      return layoutGridPx(cfg, sizes)
    case 'free':
      return { w: 0, h: 0, placed: [] } // 自由布局走 layoutFree
  }
}

/** 自由布局：按 item.rect 摆放，输出 = 包围盒 + 外边框（原点平移到边框处）。 */
export function layoutFree(
  cfg: ImageConfig,
  items: StitchItem[],
): { w: number; h: number; placed: PlacedItem[] } {
  const rects = items
    .map((it, index) => ({ index, rect: it.rect }))
    .filter((e): e is { index: number; rect: NonNullable<StitchItem['rect']> } => e.rect !== null)
  if (rects.length === 0) return { w: 0, h: 0, placed: [] }
  const minX = Math.min(...rects.map((e) => e.rect.x))
  const minY = Math.min(...rects.map((e) => e.rect.y))
  const maxX = Math.max(...rects.map((e) => e.rect.x + e.rect.w))
  const maxY = Math.max(...rects.map((e) => e.rect.y + e.rect.h))
  const bw = Math.max(1, maxX - minX)
  const bh = Math.max(1, maxY - minY)
  const bl = Math.round(resolveSpacing(cfg.border, bw))
  const bt = Math.round(resolveSpacing(cfg.border, bh))
  const placed = rects.map((e) => ({
    index: e.index,
    x: e.rect.x - minX + bl,
    y: e.rect.y - minY + bt,
    w: e.rect.w,
    h: e.rect.h,
  }))
  return { w: Math.max(1, bw + 2 * bl), h: Math.max(1, bh + 2 * bt), placed }
}

/** 垂直/水平堆叠（vertical=true 为垂直）。 */
function layoutStack(
  cfg: ImageConfig,
  sizes: Array<[number, number]>,
  vertical: boolean,
): { w: number; h: number; placed: PlacedItem[] } {
  const dims = scaledSizes(cfg, sizes)
  const main = dims.map((d) => (vertical ? d[1] : d[0]))
  const cross = dims.map((d) => (vertical ? d[0] : d[1]))
  const contentCross = Math.max(...cross)
  const bCross = Math.round(resolveSpacing(cfg.border, contentCross))
  const bFirst = Math.round(resolveSpacing(cfg.border, main[0]))
  const bLast = Math.round(resolveSpacing(cfg.border, main[main.length - 1]))
  const pos: number[] = []
  let cursor = bFirst
  main.forEach((m, i) => {
    pos.push(cursor)
    cursor += m
    if (i + 1 < main.length) cursor += Math.round(resolveSpacing(cfg.gap, m))
  })
  const contentMain = cursor
  const placed = dims.map((_, i) => {
    // 与 Rust 整除一致向下取整，防双端 1px 漂移
    const off = bCross + Math.floor((contentCross - cross[i]) / 2)
    const [x, y] = vertical ? [off, pos[i]] : [pos[i], off]
    const [w, h] = vertical ? [cross[i], main[i]] : [main[i], cross[i]]
    return { index: i, x, y, w, h }
  })
  const w = vertical ? 2 * bCross + contentCross : bFirst + contentMain + bLast
  const h = vertical ? bFirst + contentMain + bLast : 2 * bCross + contentCross
  return { w: Math.max(1, w), h: Math.max(1, h), placed }
}

/** 行×列网格（px 域）：单元格 = 入版各图有效宽/高的最大值，格内 contain 居中，超容量截断。
 * uniform 尺寸模式先按最小宽统一各图（不放大），original 用原始有效尺寸。 */
function layoutGridPx(
  cfg: ImageConfig,
  sizes: Array<[number, number]>,
): { w: number; h: number; placed: PlacedItem[] } {
  const cols = Math.max(1, cfg.cols)
  const rows = Math.max(1, cfg.rows)
  const capacity = rows * cols
  const dims = scaledSizes(cfg, sizes)
  const inPage = dims.slice(0, capacity)
  const cellW = Math.max(...inPage.map((s) => s[0]))
  const cellH = Math.max(...inPage.map((s) => s[1]))
  const gx = Math.round(resolveSpacing(cfg.gap, cellW))
  const gy = Math.round(resolveSpacing(cfg.gap, cellH))
  const contentW = cols * cellW + (cols - 1) * gx
  const contentH = rows * cellH + (rows - 1) * gy
  const bx = Math.round(resolveSpacing(cfg.border, cellW))
  const by = Math.round(resolveSpacing(cfg.border, cellH))
  const placed = inPage.map(([w, h], i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const cellX = bx + col * (cellW + gx)
    const cellY = by + row * (cellH + gy)
    const c = containRect(w, h, cellW, cellH)
    return {
      index: i,
      x: cellX + Math.round(c.x),
      y: cellY + Math.round(c.y),
      w: Math.max(1, Math.round(c.w)),
      h: Math.max(1, Math.round(c.h)),
    }
  })
  return { w: contentW + 2 * bx, h: contentH + 2 * by, placed }
}

/** contain：图进 box 区域居中，返回缩放后宽高与偏移（与 box 同单位）。 */
export function containRect(
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
): { w: number; h: number; x: number; y: number } {
  const iw = Math.max(1, imgW)
  const ih = Math.max(1, imgH)
  const scale = Math.min(boxW / iw, boxH / ih)
  const w = iw * scale
  const h = ih * scale
  return { w, h, x: (boxW - w) / 2, y: (boxH - h) / 2 }
}

/** 模板拼接分块：items 按 rows×cols 切块，每块一页。 */
export function templatePages(count: number, rows: number, cols: number): number[][] {
  const cap = Math.max(1, rows) * Math.max(1, cols)
  const pages: number[][] = []
  for (let i = 0; i < count; i += cap) {
    pages.push(Array.from({ length: Math.min(cap, count - i) }, (_, k) => i + k))
  }
  return pages
}
