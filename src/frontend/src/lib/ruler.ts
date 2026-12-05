// 标尺刻度规划与绘制：按当前缩放与标签实测宽度自动选择标签步长，
// 保证任意缩放下标签清晰、不重叠、不遮挡。
import type { useCanvasView } from '../composables/useCanvasView'
import type { CanvasSpec } from '../types/layout'
import type { RulerPalette } from './canvasTheme'

/** 标尺带宽度（屏幕像素，固定）；交互命中（拖出参考线）也用这个值 */
export const RULER_BAND_PX = 20

/** 标签步长候选档（毫米） */
const LADDER = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
/** 次刻度最小屏幕间距 */
const MIN_MINOR_PX = 4

type View = ReturnType<typeof useCanvasView>

/**
 * 刻度规划：标签步长取首个屏幕间距 ≥ pitchPx 的档；
 * 次刻度取更小一档且屏幕间距 ≥ 4px，否则为 0（只画标签刻度）。
 */
export function rulerTickPlan(
  pxPerMm: number,
  pitchPx: number,
): { labelStepMm: number; minorStepMm: number } {
  const labelStepMm = LADDER.find((s) => s * pxPerMm >= pitchPx) ?? LADDER[LADDER.length - 1]
  const smaller = LADDER.filter((s) => s < labelStepMm && s * pxPerMm >= MIN_MINOR_PX)
  const minorStepMm = smaller.length ? smaller[smaller.length - 1] : 0
  return { labelStepMm, minorStepMm }
}

function fmt(v: number): string {
  return String(Math.round(v * 10) / 10)
}

/** 标尺：X 轴在底部、Y 轴在左侧，原点 = 成品左下角（Y 从底部向上读数） */
export function drawRulers(
  ctx: CanvasRenderingContext2D,
  view: View,
  w: number,
  h: number,
  c: CanvasSpec,
  pal: RulerPalette,
) {
  const s = view.pxPerMm.value
  const b = c.bleedMm
  const R = RULER_BAND_PX

  ctx.save()
  ctx.fillStyle = pal.bandBg
  ctx.fillRect(0, 0, R, h)
  ctx.fillRect(0, h - R, w, R)
  ctx.strokeStyle = pal.bandStroke
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(R + 0.5, 0)
  ctx.lineTo(R + 0.5, h)
  ctx.moveTo(0, h - R + 0.5)
  ctx.lineTo(w, h - R + 0.5)
  ctx.stroke()

  ctx.fillStyle = pal.text
  ctx.strokeStyle = pal.tick
  ctx.font = '9px sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  // 按文档最大毫米值的位数实测标签宽，定标签/次刻度步长
  const maxMm = Math.max(c.widthMm, c.heightMm)
  const pitch = Math.ceil(ctx.measureText(String(Math.ceil(maxMm))).width) + 6
  const { labelStepMm, minorStepMm } = rulerTickPlan(s, pitch)

  // X 轴：标签 = 距成品左缘的毫米值
  if (minorStepMm > 0) {
    for (let v = Math.ceil(-b / minorStepMm) * minorStepMm; v <= c.widthMm + b + 1e-6; v += minorStepMm) {
      if (Math.abs(v / labelStepMm - Math.round(v / labelStepMm)) < 1e-6) continue
      const x = Math.round(view.screenX(v, b)) + 0.5
      ctx.beginPath()
      ctx.moveTo(x, h - R)
      ctx.lineTo(x, h - R + 4)
      ctx.stroke()
    }
  }
  for (let v = Math.ceil(-b / labelStepMm) * labelStepMm; v <= c.widthMm + b + 1e-6; v += labelStepMm) {
    const x = Math.round(view.screenX(v, b)) + 0.5
    ctx.beginPath()
    ctx.moveTo(x, h - R)
    ctx.lineTo(x, h - R + 7)
    ctx.stroke()
    if (v >= -1e-6 && v <= c.widthMm + 1e-6) {
      const txt = fmt(v)
      const tw = ctx.measureText(txt).width
      if (x - tw / 2 >= R && x + tw / 2 <= w) {
        ctx.textAlign = 'center'
        ctx.fillText(txt, x, h - R + 11)
      } else if (x + tw / 2 > w) {
        ctx.textAlign = 'right'
        ctx.fillText(txt, x - 2, h - R + 11)
      } else {
        ctx.textAlign = 'left'
        ctx.fillText(txt, x + 2, h - R + 11)
      }
    }
  }

  // Y 轴：标签 = 距成品底缘的毫米值（= heightMm − mmY），左对齐防三位数被裁
  ctx.textAlign = 'left'
  if (minorStepMm > 0) {
    for (let v = Math.ceil(-b / minorStepMm) * minorStepMm; v <= c.heightMm + b + 1e-6; v += minorStepMm) {
      if (Math.abs(v / labelStepMm - Math.round(v / labelStepMm)) < 1e-6) continue
      const y = Math.round(view.screenY(v, b)) + 0.5
      ctx.beginPath()
      ctx.moveTo(R, y)
      ctx.lineTo(R - 4, y)
      ctx.stroke()
    }
  }
  for (let v = Math.ceil(-b / labelStepMm) * labelStepMm; v <= c.heightMm + b + 1e-6; v += labelStepMm) {
    const y = Math.round(view.screenY(v, b)) + 0.5
    ctx.beginPath()
    ctx.moveTo(R, y)
    ctx.lineTo(R - 7, y)
    ctx.stroke()
    if (v >= -1e-6 && v <= c.heightMm + 1e-6) {
      ctx.fillText(fmt(c.heightMm - v), 2, y + 3)
    }
  }
  ctx.restore()
}
