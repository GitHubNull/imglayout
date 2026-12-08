// 拼接模式工程模型，与 Rust model_stitch.rs serde camelCase 严格一致（doc/spec/stitch-schema.md）。
// 与排版模式 LayoutDoc 完全独立：几何量静态图为输出像素，PDF 配置为毫米。
import type { CropNorm } from './layout'

export interface StitchDoc {
  version: number
  /** 数组顺序 = 拼接顺序 / 页序 */
  items: StitchItem[]
  output: OutputType
  image: ImageConfig
  pdf: PdfConfig
}

export interface StitchItem {
  id: string
  assetId: string
  /** 顺时针 90° 步进：0 / 90 / 180 / 270 */
  rotation: 0 | 90 | 180 | 270
  flipH: boolean
  flipV: boolean
  /** 归一化裁剪窗（作用于 EXIF 方向 → 翻转 → 旋转之后） */
  crop: CropNorm | null
  /** 仅 direction=free：输出像素坐标系中的摆放框 */
  rect: RectPx | null
}

export interface RectPx {
  x: number
  y: number
  w: number
  h: number
}

export type OutputType = 'image' | 'pdf'
export type StitchDirection = 'vertical' | 'horizontal' | 'grid' | 'free'
export type SizeMode = 'uniform' | 'original'
export type SpacingUnit = 'px' | 'percent'

export interface Spacing {
  value: number
  unit: SpacingUnit
}

export interface ImageConfig {
  direction: StitchDirection
  sizeMode: SizeMode
  /** direction=grid：行×列网格 */
  rows: number
  cols: number
  border: Spacing
  gap: Spacing
  background: string
}

export type PaperKind = 'a3' | 'a4' | 'a5'
export type PdfStitchMode = 'paged' | 'template'
export type PdfExportMode = 'merged' | 'perPage'

export interface PdfConfig {
  mode: PdfStitchMode
  paper: PaperKind
  landscape: boolean
  marginMm: number
  /** mode=template：每页行×列格数 */
  rows: number
  cols: number
  /** 重编码 JPEG 质量（未变换的 JPEG 原图直通不受影响） */
  quality: number
  exportMode: PdfExportMode
}

/** 竖版纸张毫米尺寸（宽×高）。与后端 model_stitch.rs PaperKind::mm / presets.rs 同源。 */
export const PAPER_MM: Record<PaperKind, { w: number; h: number }> = {
  a3: { w: 297, h: 420 },
  a4: { w: 210, h: 297 },
  a5: { w: 148, h: 210 },
}

export const PAPER_NAMES: Record<PaperKind, string> = { a3: 'A3', a4: 'A4', a5: 'A5' }

export function defaultImageConfig(): ImageConfig {
  return {
    direction: 'vertical',
    sizeMode: 'uniform',
    rows: 1,
    cols: 1,
    border: { value: 0, unit: 'px' },
    gap: { value: 0, unit: 'px' },
    background: '#FFFFFF',
  }
}

export function defaultPdfConfig(): PdfConfig {
  return {
    mode: 'paged',
    paper: 'a4',
    landscape: false,
    marginMm: 10,
    rows: 2,
    cols: 2,
    quality: 95,
    exportMode: 'merged',
  }
}

export function emptyStitchDoc(): StitchDoc {
  return { version: 1, items: [], output: 'image', image: defaultImageConfig(), pdf: defaultPdfConfig() }
}

export function newStitchItem(id: string, assetId: string): StitchItem {
  return { id, assetId, rotation: 0, flipH: false, flipV: false, crop: null, rect: null }
}
