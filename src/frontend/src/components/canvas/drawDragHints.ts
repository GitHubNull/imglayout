// 画布拖动提示层：吸附对齐线（smart guides）与强制最小间隔闪烁带。
import type { useCanvasView } from '../../composables/useCanvasView'
import type { CanvasSpec } from '../../types/layout'
import type { CanvasPalette } from '../../lib/canvasTheme'
import type { GapHint } from '../../lib/layout/gap'

type View = ReturnType<typeof useCanvasView>

/** 拖动对齐提示线（PS smart guides 语义）：吸附命中的目标轴线画品红贯穿线 */
export function drawAlignLines(
  ctx: CanvasRenderingContext2D,
  view: View,
  c: CanvasSpec,
  lines: { v: number[]; h: number[] },
  pal: CanvasPalette,
) {
  const b = c.bleedMm
  const x0 = view.screenX(-b, b)
  const x1 = view.screenX(c.widthMm + b, b)
  const y0 = view.screenY(-b, b)
  const y1 = view.screenY(c.heightMm + b, b)
  ctx.save()
  ctx.strokeStyle = pal.alignLine
  ctx.lineWidth = 1
  ctx.beginPath()
  for (const v of lines.v) {
    const x = Math.round(view.screenX(v, b)) + 0.5
    ctx.moveTo(x, y0)
    ctx.lineTo(x, y1)
  }
  for (const v of lines.h) {
    const y = Math.round(view.screenY(v, b)) + 0.5
    ctx.moveTo(x0, y)
    ctx.lineTo(x1, y)
  }
  ctx.stroke()
  ctx.restore()
}

/** 强制最小间隔受阻指示：走廊填充 + 双虚线描边，alpha 呼吸闪烁 */
export function drawGapHints(
  ctx: CanvasRenderingContext2D,
  view: View,
  c: CanvasSpec,
  hits: GapHint[],
  pal: CanvasPalette,
  alpha: number,
) {
  if (!hits.length) return
  const b = c.bleedMm
  const s = view.pxPerMm.value
  ctx.save()
  ctx.globalAlpha = alpha
  for (const hit of hits) {
    const x = view.screenX(hit.band.xMm, b)
    const y = view.screenY(hit.band.yMm, b)
    const w = Math.max(hit.band.wMm * s, 1)
    const h = Math.max(hit.band.hMm * s, 1)
    ctx.fillStyle = pal.gapBand
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = pal.gapLine
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    ctx.beginPath()
    if (hit.axis === 'x') {
      ctx.moveTo(x, y)
      ctx.lineTo(x, y + h)
      ctx.moveTo(x + w, y)
      ctx.lineTo(x + w, y + h)
    } else {
      ctx.moveTo(x, y)
      ctx.lineTo(x + w, y)
      ctx.moveTo(x, y + h)
      ctx.lineTo(x + w, y + h)
    }
    ctx.stroke()
  }
  ctx.restore()
}
