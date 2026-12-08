import { describe, expect, it } from 'vitest'
import { emptyStitchDoc, newStitchItem, type StitchDoc } from '../../types/stitch'
import { pageOfItem } from './drawStitch'

function pdfDoc(mode: 'paged' | 'template', rows: number, cols: number, count: number): StitchDoc {
  const d = emptyStitchDoc()
  d.output = 'pdf'
  d.pdf.mode = mode
  d.pdf.rows = rows
  d.pdf.cols = cols
  d.items = Array.from({ length: count }, (_, i) => newStitchItem(`i${i}`, `a${i}`))
  return d
}

describe('pageOfItem：缩略图（图序）到 PDF 页的折算', () => {
  it('分页模式：第 N 张即第 N 页', () => {
    const d = pdfDoc('paged', 2, 2, 6)
    expect(pageOfItem(d, 0)).toBe(0)
    expect(pageOfItem(d, 3)).toBe(3)
  })

  it('模板 2×2：每页 4 格依次折页', () => {
    const d = pdfDoc('template', 2, 2, 10)
    expect([0, 3, 4, 7, 8, 9].map((i) => pageOfItem(d, i))).toEqual([0, 0, 1, 1, 2, 2])
  })

  it('模板 3×2：每页 6 格', () => {
    const d = pdfDoc('template', 3, 2, 13)
    expect(pageOfItem(d, 5)).toBe(0)
    expect(pageOfItem(d, 6)).toBe(1)
    expect(pageOfItem(d, 12)).toBe(2)
  })

  it('rows/cols 为 0 时按 1 兜底，不除零', () => {
    const d = pdfDoc('template', 0, 0, 3)
    expect(pageOfItem(d, 0)).toBe(0)
    expect(pageOfItem(d, 2)).toBe(2)
  })
})
