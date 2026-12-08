// 拼接舞台 2D 绘制（纯函数，状态由 StitchStage 传入）：
// 静态拼接场景 + PDF 纸张分页预览。几何与后端 render/stitch 同源（lib/stitch/geom 镜像）。
import { effectiveSize, templatePages } from '../../lib/stitch/geom'
import type { CanvasPalette } from '../../lib/canvasTheme'
import { PAPER_MM, type StitchDoc, type StitchItem } from '../../types/stitch'

/** PDF 预览内部换算：1mm = 4 内容像素（视图 scale 再叠加） */
export const PDF_PREVIEW_PX_PER_MM = 4

export interface StitchAssetsLike {
  image(assetId: string): HTMLImageElement | null
  missing: Set<string>
}

export interface DrawView {
  scale: number
  originX: number
  originY: number
}

/** 旋转/翻转后的离屏图缓存（缩略图分辨率，裁剪再取样），key 含变换与图源 */
const itemCache = new Map<string, { key: string; canvas: HTMLCanvasElement }>()

/** 变换后整图（供舞台绘制与裁剪对话框共用） */
export function transformedCanvas(item: StitchItem, img: HTMLImageElement): HTMLCanvasElement {
  const key = `${item.rotation}:${item.flipH}:${item.flipV}:${img.src}`
  const hit = itemCache.get(item.id)
  if (hit && hit.key === key) return hit.canvas
  const swap = item.rotation % 180 === 90
  const w = Math.max(1, swap ? img.naturalHeight : img.naturalWidth)
  const h = Math.max(1, swap ? img.naturalWidth : img.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  // 先翻转后旋转（与后端 prepare_stitch_photo 顺序一致）
  c.translate(w / 2, h / 2)
  c.rotate((item.rotation * Math.PI) / 180)
  c.scale(item.flipH ? -1 : 1, item.flipV ? -1 : 1)
  c.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)
  itemCache.set(item.id, { key, canvas })
  return canvas
}

/** 裁剪窗口（作用于变换后整图，归一化）→ 源取样矩形 */
function sourceRect(item: StitchItem, canvas: HTMLCanvasElement) {
  if (!item.crop) return { sx: 0, sy: 0, sw: canvas.width, sh: canvas.height }
  return {
    sx: item.crop.x * canvas.width,
    sy: item.crop.y * canvas.height,
    sw: Math.max(1, item.crop.w * canvas.width),
    sh: Math.max(1, item.crop.h * canvas.height),
  }
}

/** 画单张图：contain 进内容坐标系矩形 (x,y,w,h)。 */
export function drawItemContent(
  ctx: CanvasRenderingContext2D,
  item: StitchItem,
  x: number,
  y: number,
  w: number,
  h: number,
  assets: StitchAssetsLike,
  pal: CanvasPalette,
  scale: number,
) {
  const img = assets.image(item.assetId)
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  if (!img || !img.complete || img.naturalWidth === 0) {
    ctx.fillStyle = pal.thumbPlaceholder
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = pal.outStroke
    ctx.font = `${Math.max(10 / scale, 10)}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(assets.missing.has(item.assetId) ? '缺失' : '加载中…', x + w / 2, y + h / 2)
    ctx.restore()
    return
  }
  const src = transformedCanvas(item, img)
  const { sx, sy, sw, sh } = sourceRect(item, src)
  const s = Math.min(w / sw, h / sh)
  const dw = sw * s
  const dh = sh * s
  ctx.drawImage(src, sx, sy, sw, sh, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  ctx.restore()
}

export interface DrawSceneOpts {
  ctx: CanvasRenderingContext2D
  view: DrawView
  dpr: number
  viewW: number
  viewH: number
  pal: CanvasPalette
  assets: StitchAssetsLike
}

function beginContent(o: DrawSceneOpts) {
  const { ctx, view, dpr } = o
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = o.pal.workbenchBg
  ctx.fillRect(0, 0, o.viewW, o.viewH)
  ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.originX, dpr * view.originY)
}

/** 静态拼接场景：输出底 + 各图摆放 + 选中框。placed 为输出像素坐标。 */
export function drawImageScene(
  o: DrawSceneOpts,
  doc: StitchDoc,
  placed: Array<{ index: number; x: number; y: number; w: number; h: number }>,
  sceneW: number,
  sceneH: number,
  selectedId: string | null,
) {
  const { ctx, view, pal } = o
  beginContent(o)
  ctx.fillStyle = doc.image.background
  ctx.fillRect(0, 0, sceneW, sceneH)
  ctx.strokeStyle = pal.outStroke
  ctx.lineWidth = 1 / view.scale
  ctx.strokeRect(0, 0, sceneW, sceneH)
  for (const p of placed) {
    const item = doc.items[p.index]
    if (item) drawItemContent(ctx, item, p.x, p.y, p.w, p.h, o.assets, pal, view.scale)
  }
  const selIdx = doc.items.findIndex((i) => i.id === selectedId)
  const sel = placed.find((p) => p.index === selIdx)
  if (sel) {
    ctx.strokeStyle = pal.selPrimary
    ctx.lineWidth = 2 / view.scale
    ctx.strokeRect(sel.x, sel.y, sel.w, sel.h)
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

/** PDF 纸张预览尺寸（内容像素）。 */
export function pdfPreviewSize(doc: StitchDoc): { w: number; h: number } {
  const p = PAPER_MM[doc.pdf.paper]
  const [wMm, hMm] = doc.pdf.landscape ? [p.h, p.w] : [p.w, p.h]
  return { w: wMm * PDF_PREVIEW_PX_PER_MM, h: hMm * PDF_PREVIEW_PX_PER_MM }
}

/** PDF 总页数：分页=每图一页；模板=按行×列分块。 */
export function pdfPageCount(doc: StitchDoc): number {
  if (doc.items.length === 0) return 0
  if (doc.pdf.mode === 'paged') return doc.items.length
  return templatePages(doc.items.length, doc.pdf.rows, doc.pdf.cols).length
}

/** 当前页的图下标块（分页 = [pageIndex]）。 */
export function pdfPageChunk(doc: StitchDoc, pageIndex: number): number[] {
  if (doc.pdf.mode === 'paged') {
    return pageIndex < doc.items.length ? [pageIndex] : []
  }
  return templatePages(doc.items.length, doc.pdf.rows, doc.pdf.cols)[pageIndex] ?? []
}

/** 第 itemIndex 张图落在 PDF 预演的哪一页（0 基）：分页=图序；模板=按每页格数折算。 */
export function pageOfItem(doc: StitchDoc, itemIndex: number): number {
  if (doc.pdf.mode === 'paged') return itemIndex
  const perPage = Math.max(1, doc.pdf.rows) * Math.max(1, doc.pdf.cols)
  return Math.floor(itemIndex / perPage)
}

/** PDF 分页预览：纸张 + 页边距虚线 + 模板格线 + 当前页各图（contain 进格，选中图带蓝框）。 */
export function drawPdfScene(
  o: DrawSceneOpts,
  doc: StitchDoc,
  pageIndex: number,
  assetDims: (assetId: string) => [number, number] | null,
  selectedId: string | null,
) {
  const { ctx, view, pal } = o
  beginContent(o)
  const { w: pageW, h: pageH } = pdfPreviewSize(doc)
  const margin = Math.max(0, doc.pdf.marginMm) * PDF_PREVIEW_PX_PER_MM
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, pageW, pageH)
  ctx.strokeStyle = pal.outStroke
  ctx.lineWidth = 1 / view.scale
  ctx.strokeRect(0, 0, pageW, pageH)
  ctx.setLineDash([6 / view.scale, 4 / view.scale])
  ctx.strokeRect(margin, margin, pageW - 2 * margin, pageH - 2 * margin)
  ctx.setLineDash([])
  const cols = doc.pdf.mode === 'template' ? Math.max(1, doc.pdf.cols) : 1
  const rows = doc.pdf.mode === 'template' ? Math.max(1, doc.pdf.rows) : 1
  const contentW = Math.max(1, pageW - 2 * margin)
  const contentH = Math.max(1, pageH - 2 * margin)
  const cellW = contentW / cols
  const cellH = contentH / rows
  if (doc.pdf.mode === 'template' && (cols > 1 || rows > 1)) {
    ctx.strokeStyle = pal.gridLine
    for (let c = 1; c < cols; c++) {
      ctx.beginPath()
      ctx.moveTo(margin + c * cellW, margin)
      ctx.lineTo(margin + c * cellW, margin + contentH)
      ctx.stroke()
    }
    for (let r = 1; r < rows; r++) {
      ctx.beginPath()
      ctx.moveTo(margin, margin + r * cellH)
      ctx.lineTo(margin + contentW, margin + r * cellH)
      ctx.stroke()
    }
  }
  for (const [slot, idx] of pdfPageChunk(doc, pageIndex).entries()) {
    const item = doc.items[idx]
    if (!item) continue
    const dims = assetDims(item.assetId)
    if (!dims) continue
    const eff = effectiveSize(dims[0], dims[1], item)
    const cellX = margin + (slot % cols) * cellW
    const cellY = margin + Math.floor(slot / cols) * cellH
    // 与后端 contain_rect 同式：等比进格居中（pt 域等比，预览 px 域等价）
    const s = Math.min(cellW / eff.w, cellH / eff.h)
    const w = eff.w * s
    const h = eff.h * s
    const px = cellX + (cellW - w) / 2
    const py = cellY + (cellH - h) / 2
    drawItemContent(ctx, item, px, py, w, h, o.assets, pal, view.scale)
    if (item.id === selectedId) {
      ctx.strokeStyle = pal.selPrimary
      ctx.lineWidth = 2 / view.scale
      ctx.strokeRect(px, py, w, h)
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}
