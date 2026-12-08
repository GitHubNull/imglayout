import type { Preset } from '../types/layout'

/** PDF 纸张匹配容差（mm）。与后端 presets.rs 的 PDF_MATCH_TOLERANCE_MM 保持一致。 */
export const PDF_MATCH_TOLERANCE_MM = 0.5

/**
 * 画布成品尺寸（不含出血）匹配可导 PDF 的标准纸张；横竖版均可。
 * 数据来自 list_presets（pdf 标记），与后端 match_pdf_paper 同逻辑——
 * 后端命令层是权威校验，此处仅做 UX 门控。
 */
export function matchPdfPaper(widthMm: number, heightMm: number, presets: Preset[]): Preset | null {
  const tol = PDF_MATCH_TOLERANCE_MM
  for (const p of presets) {
    if (!p.pdf) continue
    const portrait = Math.abs(widthMm - p.widthMm) <= tol && Math.abs(heightMm - p.heightMm) <= tol
    const landscape = Math.abs(widthMm - p.heightMm) <= tol && Math.abs(heightMm - p.widthMm) <= tol
    if (portrait || landscape) return p
  }
  return null
}

/** 可导 PDF 的纸张名列表（提示文案用，与后端 pdf_paper_names 同源数据）。 */
export function pdfPaperNames(presets: Preset[]): string {
  return presets
    .filter((p) => p.pdf)
    .map((p) => p.name)
    .join('、')
}
