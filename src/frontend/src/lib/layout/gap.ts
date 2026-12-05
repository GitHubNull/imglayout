// 自由排版强制最小间隔：移动/缩放的逐轴钳制纯函数 + 闪烁相位。
// 语义：两轴对齐矩形 a、b 合法 ⇔ gapX ≥ g ∨ gapY ≥ g（可纵向/横向错开穿越）。
import type { RectMm } from '../../types/layout'
import { MIN_SIZE_MM, type HandleId } from './resize'

const EPS = 1e-9

export interface GapHint {
  /** 受阻轴：照片沿该轴被挡 */
  axis: 'x' | 'y'
  /** 受阻走廊（毫米）：照片边缘与障碍/画布外沿之间的间隔带 */
  band: RectMm
}

type Side = 'low' | 'high'

/** a 相对 b 的分离侧：'low' = a 在 b 左/上且间距 ≥ g；'high' = 右/下；null = 不足 g */
function sep(a0: number, as: number, b0: number, bs: number, g: number): Side | null {
  if (a0 + as <= b0 - g + EPS) return 'low'
  if (a0 >= b0 + bs + g - EPS) return 'high'
  return null
}

/** 一维间隙（负值 = 重叠量） */
function gap1(a0: number, as: number, b0: number, bs: number): number {
  return Math.max(b0 - (a0 + as), a0 - (b0 + bs))
}

function clampDelta(d: number, lo: number, hi: number): number {
  if (lo > hi + EPS) return 0
  return Math.min(hi, Math.max(lo, d))
}

/** 走廊带（axis='x'：竖向走廊，位于两矩形 x 之间的间隔；y 投影取重叠段，失交时取两投影间的空隙段） */
function bandX(r: RectMm, o: RectMm, g: number): GapHint | null {
  const a = r.xMm <= o.xMm ? r : o
  const b = r.xMm <= o.xMm ? o : r
  const w = b.xMm - (a.xMm + a.wMm)
  if (w <= 0 || w > g + EPS) return null
  let y0 = Math.max(r.yMm, o.yMm)
  let y1 = Math.min(r.yMm + r.hMm, o.yMm + o.hMm)
  if (y1 - y0 <= EPS) {
    const [p, q] = r.yMm + r.hMm <= o.yMm ? [r.yMm + r.hMm, o.yMm] : [o.yMm + o.hMm, r.yMm]
    y0 = Math.min(p, q)
    y1 = Math.max(p, q)
    if (y1 - y0 <= EPS) y1 = y0 + Math.min(g, 2)
  }
  return { axis: 'x', band: { xMm: a.xMm + a.wMm, yMm: y0, wMm: w, hMm: y1 - y0 } }
}

function bandY(r: RectMm, o: RectMm, g: number): GapHint | null {
  const a = r.yMm <= o.yMm ? r : o
  const b = r.yMm <= o.yMm ? o : r
  const h = b.yMm - (a.yMm + a.hMm)
  if (h <= 0 || h > g + EPS) return null
  let x0 = Math.max(r.xMm, o.xMm)
  let x1 = Math.min(r.xMm + r.wMm, o.xMm + o.wMm)
  if (x1 - x0 <= EPS) {
    const [p, q] = r.xMm + r.wMm <= o.xMm ? [r.xMm + r.wMm, o.xMm] : [o.xMm + o.wMm, r.xMm]
    x0 = Math.min(p, q)
    x1 = Math.max(p, q)
    if (x1 - x0 <= EPS) x1 = x0 + Math.min(g, 2)
  }
  return { axis: 'y', band: { xMm: x0, yMm: a.yMm + a.hMm, wMm: x1 - x0, hMm: h } }
}

/**
 * 组整体平移钳制：moving 为组员的当前（上次合法）矩形，dx/dy 为期望位移，
 * bounds 为画布外沿矩形（含出血，照片须整体落在其四边内缩 g 的区域内）。
 * 返回钳制后共享位移与实际绑定的受阻走廊。
 */
export function constrainMoveRects(
  moving: RectMm[],
  others: RectMm[],
  dx: number,
  dy: number,
  g: number,
  bounds: RectMm,
): { dx: number; dy: number; hits: GapHint[] } {
  let loX = -Infinity
  let hiX = Infinity
  let loY = -Infinity
  let hiY = Infinity
  const bR = bounds.xMm + bounds.wMm
  const bB = bounds.yMm + bounds.hMm
  for (const r of moving) {
    if (r.xMm >= bounds.xMm + g - EPS) loX = Math.max(loX, bounds.xMm + g - r.xMm)
    if (r.xMm + r.wMm <= bR - g + EPS) hiX = Math.min(hiX, bR - g - (r.xMm + r.wMm))
    for (const o of others) {
      const sx = sep(r.xMm, r.wMm, o.xMm, o.wMm, g)
      if (!sx) continue
      // 期望位移后纵向仍有间隔 → x 可自由穿越
      if (sep(r.yMm + dy, r.hMm, o.yMm, o.hMm, g)) continue
      if (sx === 'low') hiX = Math.min(hiX, o.xMm - g - (r.xMm + r.wMm))
      else loX = Math.max(loX, o.xMm + o.wMm + g - r.xMm)
    }
  }
  const cdx = clampDelta(dx, loX, hiX)
  for (const r of moving) {
    if (r.yMm >= bounds.yMm + g - EPS) loY = Math.max(loY, bounds.yMm + g - r.yMm)
    if (r.yMm + r.hMm <= bB - g + EPS) hiY = Math.min(hiY, bB - g - (r.yMm + r.hMm))
    for (const o of others) {
      const sy = sep(r.yMm, r.hMm, o.yMm, o.hMm, g)
      if (!sy) continue
      // 钳制后的 x 仍无间隔才约束 y
      if (sep(r.xMm + cdx, r.wMm, o.xMm, o.wMm, g)) continue
      if (sy === 'low') hiY = Math.min(hiY, o.yMm - g - (r.yMm + r.hMm))
      else loY = Math.max(loY, o.yMm + o.hMm + g - r.yMm)
    }
  }
  const cdy = clampDelta(dy, loY, hiY)

  const hits: GapHint[] = []
  const xBlocked = Math.abs(cdx - dx) > EPS
  const yBlocked = Math.abs(cdy - dy) > EPS
  if (!xBlocked && !yBlocked) return { dx: cdx, dy: cdy, hits }
  for (const r0 of moving) {
    const r: RectMm = { ...r0, xMm: r0.xMm + cdx, yMm: r0.yMm + cdy }
    for (const o of others) {
      const gx = gap1(r.xMm, r.wMm, o.xMm, o.wMm)
      const gy = gap1(r.yMm, r.hMm, o.yMm, o.hMm)
      if (xBlocked && Math.abs(gx - g) <= 1e-6 && gy < g) {
        const h = bandX(r, o, g)
        if (h) hits.push(h)
      }
      if (yBlocked && Math.abs(gy - g) <= 1e-6 && gx < g) {
        const h = bandY(r, o, g)
        if (h) hits.push(h)
      }
    }
    if (xBlocked) {
      if (Math.abs(r.xMm - (bounds.xMm + g)) <= 1e-6) {
        hits.push({ axis: 'x', band: { xMm: bounds.xMm, yMm: r.yMm, wMm: g, hMm: r.hMm } })
      }
      if (Math.abs(bR - g - (r.xMm + r.wMm)) <= 1e-6) {
        hits.push({ axis: 'x', band: { xMm: bR - g, yMm: r.yMm, wMm: g, hMm: r.hMm } })
      }
    }
    if (yBlocked) {
      if (Math.abs(r.yMm - (bounds.yMm + g)) <= 1e-6) {
        hits.push({ axis: 'y', band: { xMm: r.xMm, yMm: bounds.yMm, wMm: r.wMm, hMm: g } })
      }
      if (Math.abs(bB - g - (r.yMm + r.hMm)) <= 1e-6) {
        hits.push({ axis: 'y', band: { xMm: r.xMm, yMm: bB - g, wMm: r.wMm, hMm: g } })
      }
    }
  }
  return { dx: cdx, dy: cdy, hits }
}

/**
 * 缩放手柄钳制：last 为拖动起始矩形，want 为目标矩形，仅钳制被手柄拖动的边；
 * 对边固定不动；最小边长与间隙冲突时该轴回退 last。
 */
export function constrainResizeRect(
  last: RectMm,
  want: RectMm,
  handle: HandleId,
  others: RectMm[],
  g: number,
  bounds: RectMm,
): { rect: RectMm; hits: GapHint[] } {
  const east = handle.includes('e')
  const west = handle.includes('w')
  const south = handle.includes('s')
  const north = handle.includes('n')
  const rect: RectMm = { ...want }
  const bR = bounds.xMm + bounds.wMm
  const bB = bounds.yMm + bounds.hMm

  if (east || west) {
    const fixedX = east ? last.xMm : last.xMm + last.wMm
    let edge = east ? want.xMm + want.wMm : want.xMm
    const grew = east ? edge > last.xMm + last.wMm + EPS : edge < last.xMm - EPS
    if (grew) {
      for (const o of others) {
        if (sep(rect.yMm, rect.hMm, o.yMm, o.hMm, g)) continue
        const sx = sep(last.xMm, last.wMm, o.xMm, o.wMm, g)
        if (sx !== (east ? 'low' : 'high')) continue
        if (east) edge = Math.min(edge, o.xMm - g)
        else edge = Math.max(edge, o.xMm + o.wMm + g)
      }
      if (east && last.xMm + last.wMm <= bR - g + EPS) edge = Math.min(edge, bR - g)
      if (west && last.xMm >= bounds.xMm + g - EPS) edge = Math.max(edge, bounds.xMm + g)
    }
    const w = east ? edge - fixedX : fixedX - edge
    if (w >= MIN_SIZE_MM - EPS) {
      rect.xMm = east ? fixedX : edge
      rect.wMm = w
    } else {
      rect.xMm = last.xMm
      rect.wMm = last.wMm
    }
  }

  if (north || south) {
    const fixedY = south ? last.yMm : last.yMm + last.hMm
    let edge = south ? want.yMm + want.hMm : want.yMm
    const grew = south ? edge > last.yMm + last.hMm + EPS : edge < last.yMm - EPS
    if (grew) {
      for (const o of others) {
        if (sep(rect.xMm, rect.wMm, o.xMm, o.wMm, g)) continue
        const sy = sep(last.yMm, last.hMm, o.yMm, o.hMm, g)
        if (sy !== (south ? 'low' : 'high')) continue
        if (south) edge = Math.min(edge, o.yMm - g)
        else edge = Math.max(edge, o.yMm + o.hMm + g)
      }
      if (south && last.yMm + last.hMm <= bB - g + EPS) edge = Math.min(edge, bB - g)
      if (north && last.yMm >= bounds.yMm + g - EPS) edge = Math.max(edge, bounds.yMm + g)
    }
    const h = south ? edge - fixedY : fixedY - edge
    if (h >= MIN_SIZE_MM - EPS) {
      rect.yMm = south ? fixedY : edge
      rect.hMm = h
    } else {
      rect.yMm = last.yMm
      rect.hMm = last.hMm
    }
  }

  const hits: GapHint[] = []
  if (east || west) {
    const finalEdge = east ? rect.xMm + rect.wMm : rect.xMm
    const wantEdge = east ? want.xMm + want.wMm : want.xMm
    if (Math.abs(finalEdge - wantEdge) > EPS) {
      for (const o of others) {
        const gx = gap1(rect.xMm, rect.wMm, o.xMm, o.wMm)
        const gy = gap1(rect.yMm, rect.hMm, o.yMm, o.hMm)
        if (Math.abs(gx - g) <= 1e-6 && gy < g) {
          const h = bandX(rect, o, g)
          if (h) hits.push(h)
        }
      }
      if (east && Math.abs(bR - g - (rect.xMm + rect.wMm)) <= 1e-6) {
        hits.push({ axis: 'x', band: { xMm: bR - g, yMm: rect.yMm, wMm: g, hMm: rect.hMm } })
      }
      if (west && Math.abs(rect.xMm - (bounds.xMm + g)) <= 1e-6) {
        hits.push({ axis: 'x', band: { xMm: bounds.xMm, yMm: rect.yMm, wMm: g, hMm: rect.hMm } })
      }
    }
  }
  if (north || south) {
    const finalEdge = south ? rect.yMm + rect.hMm : rect.yMm
    const wantEdge = south ? want.yMm + want.hMm : want.yMm
    if (Math.abs(finalEdge - wantEdge) > EPS) {
      for (const o of others) {
        const gx = gap1(rect.xMm, rect.wMm, o.xMm, o.wMm)
        const gy = gap1(rect.yMm, rect.hMm, o.yMm, o.hMm)
        if (Math.abs(gy - g) <= 1e-6 && gx < g) {
          const h = bandY(rect, o, g)
          if (h) hits.push(h)
        }
      }
      if (south && Math.abs(bB - g - (rect.yMm + rect.hMm)) <= 1e-6) {
        hits.push({ axis: 'y', band: { xMm: rect.xMm, yMm: bB - g, wMm: rect.wMm, hMm: g } })
      }
      if (north && Math.abs(rect.yMm - (bounds.yMm + g)) <= 1e-6) {
        hits.push({ axis: 'y', band: { xMm: rect.xMm, yMm: bounds.yMm, wMm: rect.wMm, hMm: g } })
      }
    }
  }
  return { rect, hits }
}

/** 闪烁透明度：0.35~1.0 呼吸脉冲（periodMs 默认 700ms） */
export function gapFlashAlpha(nowMs: number, periodMs = 700): number {
  return 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((2 * Math.PI * nowMs) / periodMs))
}
