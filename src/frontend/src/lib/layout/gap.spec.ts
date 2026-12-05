import { describe, expect, it } from 'vitest'
import type { RectMm } from '../../types/layout'
import { constrainMoveRects, constrainResizeRect, gapFlashAlpha } from './gap'
import { resizeRect } from './resize'

const G = 3
const BOUNDS: RectMm = { xMm: 0, yMm: 0, wMm: 100, hMm: 100 }
/** 远边界：隔离照片间约束用例，避免画布外沿干扰 */
const FAR: RectMm = { xMm: -1000, yMm: -1000, wMm: 3000, hMm: 3000 }

function r(x: number, y: number, w: number, h: number): RectMm {
  return { xMm: x, yMm: y, wMm: w, hMm: h }
}

describe('constrainMoveRects 照片间', () => {
  it('向右推被左侧邻居挡住：位移钳到恰好 3mm 并给出走廊带', () => {
    const moving = [r(0, 0, 10, 10)]
    const others = [r(20, 0, 10, 10)]
    const res = constrainMoveRects(moving, others, 15, 0, G, FAR)
    expect(res.dx).toBe(7)
    expect(res.dy).toBe(0)
    expect(res.hits).toHaveLength(1)
    expect(res.hits[0].axis).toBe('x')
    expect(res.hits[0].band.xMm).toBe(17)
    expect(res.hits[0].band.wMm).toBe(3)
  })

  it('向左推对称钳制', () => {
    const res = constrainMoveRects([r(30, 0, 10, 10)], [r(0, 0, 10, 10)], -30, 0, G, FAR)
    expect(res.dx).toBe(-17)
    expect(res.hits[0].axis).toBe('x')
  })

  it('向下/向上推对称钳制', () => {
    const down = constrainMoveRects([r(0, 0, 10, 10)], [r(0, 20, 10, 10)], 0, 15, G, FAR)
    expect(down.dy).toBe(7)
    expect(down.hits[0].axis).toBe('y')
    const up = constrainMoveRects([r(0, 30, 10, 10)], [r(0, 0, 10, 10)], 0, -30, G, FAR)
    expect(up.dy).toBe(-17)
  })

  it('已贴住 3mm 再推为 0 位移且仍出走廊带', () => {
    const res = constrainMoveRects([r(7, 0, 10, 10)], [r(20, 0, 10, 10)], 5, 0, G, FAR)
    expect(res.dx).toBe(0)
    expect(res.hits.length).toBe(1)
  })

  it('纵向错开后 x 可自由穿越', () => {
    const res = constrainMoveRects([r(0, 0, 10, 10)], [r(20, 0, 10, 10)], 15, 20, G, FAR)
    expect(res.dx).toBe(15)
    expect(res.dy).toBe(20)
    expect(res.hits).toHaveLength(0)
  })

  it('组拖动共享同一被钳制位移', () => {
    const moving = [r(0, 0, 10, 10), r(0, 12, 10, 10)]
    const others = [r(20, 0, 10, 10)]
    const res = constrainMoveRects(moving, others, 15, 0, G, FAR)
    expect(res.dx).toBe(7)
  })

  it('起始已违规的对不传送、不阻挡', () => {
    const res = constrainMoveRects([r(0, 0, 10, 10)], [r(12, 0, 10, 10)], 5, 0, G, FAR)
    expect(res.dx).toBe(5)
    expect(res.hits).toHaveLength(0)
  })

  it('远离方向不受限', () => {
    const res = constrainMoveRects([r(7, 0, 10, 10)], [r(20, 0, 10, 10)], -5, 0, G, FAR)
    expect(res.dx).toBe(-5)
    expect(res.hits).toHaveLength(0)
  })

  it('小数间隔浮点边界稳定', () => {
    const res = constrainMoveRects([r(0, 0, 10, 10)], [r(10.5, 0, 10, 10)], 10, 0, 0.5, FAR)
    expect(res.dx).toBeCloseTo(0, 9)
  })

  it('斜向推进：x 先钳、y 随后按钳后 x 判定', () => {
    // 邻图在右上，被 x 挡后 y 仍有纵向间隔要求
    const moving = [r(5, 5, 10, 10)]
    const others = [r(20, 6, 10, 10)]
    const res = constrainMoveRects(moving, others, 10, 10, G, FAR)
    expect(res.dx).toBeCloseTo(2, 9) // right 17 → 20-3
    expect(res.hits.some((h) => h.axis === 'x')).toBe(true)
  })
})

describe('constrainMoveRects 画布外沿（含出血坐标）', () => {
  it('向左贴外沿钳制并出边界走廊带', () => {
    const res = constrainMoveRects([r(5, 5, 10, 10)], [], -10, 0, G, BOUNDS)
    expect(res.dx).toBe(-2)
    expect(res.hits[0].axis).toBe('x')
    expect(res.hits[0].band.xMm).toBe(0)
  })

  it('向右贴外沿钳制', () => {
    const res = constrainMoveRects([r(30, 5, 10, 10)], [], 100, 0, G, BOUNDS)
    expect(res.dx).toBe(57)
  })

  it('上/下外沿钳制', () => {
    const up = constrainMoveRects([r(5, 5, 10, 10)], [], 0, -10, G, BOUNDS)
    expect(up.dy).toBe(-2)
    const down = constrainMoveRects([r(5, 25, 10, 10)], [], 0, 80, G, BOUNDS)
    expect(down.dy).toBe(62)
  })

  it('起始已越过外沿的方向不回拉', () => {
    const res = constrainMoveRects([r(-10, 5, 10, 10)], [], -5, 0, G, BOUNDS)
    expect(res.dx).toBe(-5)
  })
})

describe('constrainResizeRect', () => {
  it('e 手柄右扩被邻居挡住', () => {
    const last = r(0, 0, 10, 10)
    const want = resizeRect(last, 'e', 15, 0)
    const res = constrainResizeRect(last, want, 'e', [r(20, 0, 10, 10)], G, BOUNDS)
    expect(res.rect.wMm).toBe(17)
    expect(res.hits.length).toBe(1)
    expect(res.hits[0].axis).toBe('x')
  })

  it('w 手柄左扩被邻居挡住', () => {
    const last = r(15, 0, 10, 10)
    const want = resizeRect(last, 'w', -10, 0)
    const res = constrainResizeRect(last, want, 'w', [r(0, 0, 10, 10)], G, BOUNDS)
    expect(res.rect.xMm).toBe(13)
    expect(res.rect.wMm).toBe(12)
  })

  it('s/n 手柄纵向扩被挡', () => {
    const last = r(0, 0, 10, 10)
    const res = constrainResizeRect(last, resizeRect(last, 's', 0, 15), 's', [r(0, 20, 10, 10)], G, BOUNDS)
    expect(res.rect.hMm).toBe(17)
    const res2 = constrainResizeRect(last, resizeRect(last, 'n', 0, -10), 'n', [r(0, -15, 10, 10)], G, BOUNDS)
    expect(res2.rect.yMm).toBe(-2)
    expect(res2.rect.hMm).toBe(12)
  })

  it('缩小方向不受约束', () => {
    const last = r(0, 0, 20, 20)
    const res = constrainResizeRect(last, resizeRect(last, 'e', -10, 0), 'e', [r(20, 0, 10, 10)], G, BOUNDS)
    expect(res.rect.wMm).toBe(10)
    expect(res.hits).toHaveLength(0)
  })

  it('外沿增长被钳制', () => {
    const last = r(30, 0, 10, 10)
    const res = constrainResizeRect(last, resizeRect(last, 'e', 80, 0), 'e', [], G, BOUNDS)
    expect(res.rect.xMm + res.rect.wMm).toBe(97)
    expect(res.hits.length).toBe(1)
  })

  it('最小边长与间隙冲突时该轴回退起始矩形', () => {
    const last = r(0, 0, 4, 10) // 起始宽已小于最小边长的异常值
    const res = constrainResizeRect(last, resizeRect(last, 'e', 2, 0), 'e', [r(7.5, 0, 10, 10)], G, BOUNDS)
    expect(res.rect.wMm).toBe(4)
  })
})

describe('gapFlashAlpha', () => {
  it('输出始终落在 0.35~1.0', () => {
    for (let t = 0; t < 2000; t += 37) {
      const a = gapFlashAlpha(t)
      expect(a).toBeGreaterThanOrEqual(0.35 - 1e-9)
      expect(a).toBeLessThanOrEqual(1 + 1e-9)
    }
  })
})
