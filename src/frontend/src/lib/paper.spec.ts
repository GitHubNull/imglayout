// 与后端 presets.rs 内联单测逐条镜像（同数值用例，注释互指）。
import { describe, expect, it } from 'vitest'
import { matchPdfPaper, pdfPaperNames, PDF_MATCH_TOLERANCE_MM } from './paper'
import type { Preset } from '../types/layout'

function preset(id: string, name: string, w: number, h: number, pdf: boolean): Preset {
  return { id, name, widthMm: w, heightMm: h, landscapeWidthMm: h, landscapeHeightMm: w, pdf }
}

const PRESETS: Preset[] = [
  preset('5in', '5 寸', 89, 127, false),
  preset('a5', 'A5', 148, 210, true),
  preset('a4', 'A4', 210, 297, true),
  preset('a3', 'A3', 297, 420, true),
]

describe('matchPdfPaper', () => {
  it('A4 竖版与横版均命中', () => {
    expect(matchPdfPaper(210, 297, PRESETS)?.id).toBe('a4')
    expect(matchPdfPaper(297, 210, PRESETS)?.id).toBe('a4')
  })

  it('A3/A5 命中', () => {
    expect(matchPdfPaper(297, 420, PRESETS)?.id).toBe('a3')
    expect(matchPdfPaper(148, 210, PRESETS)?.id).toBe('a5')
  })

  it('容差内命中、容差外不命中', () => {
    expect(matchPdfPaper(210.4, 297, PRESETS)?.id).toBe('a4')
    expect(matchPdfPaper(210.6, 297, PRESETS)).toBeNull()
    expect(PDF_MATCH_TOLERANCE_MM).toBe(0.5)
  })

  it('冲印尺寸与自定义尺寸不命中', () => {
    expect(matchPdfPaper(89, 127, PRESETS)).toBeNull()
    expect(matchPdfPaper(300, 400, PRESETS)).toBeNull()
  })

  it('空预设表恒不命中', () => {
    expect(matchPdfPaper(210, 297, [])).toBeNull()
  })
})

describe('pdfPaperNames', () => {
  it('只拼接 pdf 标记的纸张名', () => {
    expect(pdfPaperNames(PRESETS)).toBe('A5、A4、A3')
    expect(pdfPaperNames([])).toBe('')
  })
})
