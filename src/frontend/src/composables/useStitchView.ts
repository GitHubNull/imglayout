// 拼接舞台视口 transform：屏幕像素 ⇄ 输出像素（scale=1 即 100%）。
import { computed, ref } from 'vue'

export const MIN_SCALE = 0.02
export const MAX_SCALE = 8

export function useStitchView() {
  const scale = ref(0.2)
  const originX = ref(0)
  const originY = ref(0)
  /** 自动适配态：未手动缩放/平移前为 true，容器 resize 时重新 fit */
  const isAutoFit = ref(true)

  const zoomPercent = computed(() => Math.round(scale.value * 100))

  function screenX(px: number): number {
    return originX.value + px * scale.value
  }
  function screenY(px: number): number {
    return originY.value + px * scale.value
  }
  function contentX(screen: number): number {
    return (screen - originX.value) / scale.value
  }
  function contentY(screen: number): number {
    return (screen - originY.value) / scale.value
  }

  function clampScale(v: number): number {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, v))
  }

  function zoomAt(screenPxX: number, screenPxY: number, factor: number) {
    isAutoFit.value = false
    const next = clampScale(scale.value * factor)
    const applied = next / scale.value
    originX.value = screenPxX - (screenPxX - originX.value) * applied
    originY.value = screenPxY - (screenPxY - originY.value) * applied
    scale.value = next
  }

  function panBy(dxPx: number, dyPx: number) {
    isAutoFit.value = false
    originX.value += dxPx
    originY.value += dyPx
  }

  /** 纯平移补偿（容器 resize 居中用）：只动原点，不退出自动适配态 */
  function recenterBy(dxPx: number, dyPx: number) {
    originX.value += dxPx
    originY.value += dyPx
  }

  function fit(viewW: number, viewH: number, contentW: number, contentH: number) {
    if (contentW <= 0 || contentH <= 0) return
    isAutoFit.value = true
    const margin = 48
    const s = Math.min((viewW - margin * 2) / contentW, (viewH - margin * 2) / contentH)
    scale.value = clampScale(s)
    originX.value = (viewW - contentW * scale.value) / 2
    originY.value = (viewH - contentH * scale.value) / 2
  }

  function zoomTo(viewW: number, viewH: number, level: number) {
    zoomAt(viewW / 2, viewH / 2, level / scale.value)
  }

  return {
    scale,
    originX,
    originY,
    isAutoFit,
    zoomPercent,
    screenX,
    screenY,
    contentX,
    contentY,
    zoomAt,
    panBy,
    recenterBy,
    fit,
    zoomTo,
  }
}
