<script setup lang="ts">
// 拼接舞台：静态拼接场景 / PDF 纸张分页预览。绘制纯函数在 drawStitch.ts。
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { setAssetImageListener, useAssetsStore } from '../../stores/assets'
import { useSettingsStore } from '../../stores/settings'
import { useStitchStore } from '../../stores/stitch'
import { useStitchView } from '../../composables/useStitchView'
import { canvasPalette, type CanvasPalette } from '../../lib/canvasTheme'
import {
  drawImageScene,
  drawPdfScene,
  pdfPreviewSize,
  type DrawSceneOpts,
  type StitchAssetsLike,
} from './drawStitch'
import type { PlacedItem } from '../../lib/stitch/geom'

const props = defineProps<{
  view: ReturnType<typeof useStitchView>
  /** 静态拼接场景（输出像素）；output=pdf 时仅用于状态栏估算 */
  scene: { w: number; h: number; placed: PlacedItem[] }
  /** PDF 预览当前页（0 基） */
  pageIndex: number
}>()

const stageEl = ref<HTMLDivElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)

const stitch = useStitchStore()
const assets = useAssetsStore()
const settings = useSettingsStore()
const view = props.view

let ctx: CanvasRenderingContext2D | null = null
let pal: CanvasPalette = canvasPalette(settings.theme)
let rafPending = false

function scheduleDraw() {
  if (rafPending) return
  rafPending = true
  requestAnimationFrame(() => {
    rafPending = false
    draw()
  })
}

function contentSize(): { w: number; h: number } {
  if (stitch.doc.output === 'pdf') return pdfPreviewSize(stitch.doc)
  return { w: props.scene.w, h: props.scene.h }
}

function fitView() {
  const el = stageEl.value
  if (!el || el.clientWidth === 0 || el.clientHeight === 0) return
  const { w, h } = contentSize()
  if (w > 0 && h > 0) view.fit(el.clientWidth, el.clientHeight, w, h)
  scheduleDraw()
}

function zoomStep(factor: number) {
  const el = stageEl.value
  if (!el) return
  view.zoomTo(el.clientWidth, el.clientHeight, view.scale.value * factor)
  scheduleDraw()
}

defineExpose({ fitView, zoomStep })

function draw() {
  const el = stageEl.value
  const canvas = canvasEl.value
  if (!el || !canvas || !ctx) return
  const dpr = window.devicePixelRatio || 1
  const w = el.clientWidth
  const h = el.clientHeight
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
  }
  pal = canvasPalette(settings.theme)
  const o: DrawSceneOpts = {
    ctx,
    view: { scale: view.scale.value, originX: view.originX.value, originY: view.originY.value },
    dpr,
    viewW: w,
    viewH: h,
    pal,
    assets: assets as unknown as StitchAssetsLike,
  }
  if (stitch.doc.output === 'pdf') {
    drawPdfScene(o, stitch.doc, props.pageIndex, (assetId) => {
      const e = assets.entries.get(assetId)
      return e ? [e.widthPx, e.heightPx] : null
    }, stitch.selectedId)
  } else {
    drawImageScene(o, stitch.doc, props.scene.placed, props.scene.w, props.scene.h, stitch.selectedId)
  }
}

// ---- 交互：滚轮缩放、空白拖动平移、点击选图、自由布局拖动移动 ----
let panning = false
let lastX = 0
let lastY = 0
/** 自由布局拖动：首次移动前记一次快照，纯点击不产生空历史 */
let dragItemId: string | null = null
let dragStartRect: { x: number; y: number; w: number; h: number } | null = null
let dragOrigin: { x: number; y: number } | null = null
let dragMoved = false

function onWheel(e: WheelEvent) {
  e.preventDefault()
  const el = stageEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  view.zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.15 : 1 / 1.15)
  scheduleDraw()
}

function hitItem(contentX: number, contentY: number): string | null {
  if (stitch.doc.output !== 'image') return null
  for (let i = props.scene.placed.length - 1; i >= 0; i--) {
    const p = props.scene.placed[i]
    if (contentX >= p.x && contentX <= p.x + p.w && contentY >= p.y && contentY <= p.y + p.h) {
      return stitch.doc.items[p.index]?.id ?? null
    }
  }
  return null
}

function onPointerDown(e: PointerEvent) {
  const el = stageEl.value
  if (!el) return
  el.setPointerCapture(e.pointerId)
  const rect = el.getBoundingClientRect()
  const sx = e.clientX - rect.left
  const sy = e.clientY - rect.top
  const cx = view.contentX(sx)
  const cy = view.contentY(sy)
  const id = hitItem(cx, cy)
  stitch.select(id)
  if (id && stitch.doc.output === 'image' && stitch.doc.image.direction === 'free') {
    const item = stitch.doc.items.find((i) => i.id === id)
    if (item?.rect) {
      dragItemId = id
      dragStartRect = { ...item.rect }
      dragOrigin = { x: cx, y: cy }
      dragMoved = false
      scheduleDraw()
      return
    }
  }
  panning = true
  lastX = sx
  lastY = sy
  scheduleDraw()
}

function onPointerMove(e: PointerEvent) {
  const el = stageEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const sx = e.clientX - rect.left
  const sy = e.clientY - rect.top
  if (dragItemId && dragStartRect && dragOrigin) {
    const dx = view.contentX(sx) - dragOrigin.x
    const dy = view.contentY(sy) - dragOrigin.y
    if (!dragMoved && Math.abs(dx) < 1 && Math.abs(dy) < 1) return
    if (!dragMoved) stitch.snapshot()
    dragMoved = true
    stitch.setItemRect(dragItemId, {
      ...dragStartRect,
      x: Math.round(dragStartRect.x + dx),
      y: Math.round(dragStartRect.y + dy),
    })
    scheduleDraw()
    return
  }
  if (!panning) return
  view.panBy(sx - lastX, sy - lastY)
  lastX = sx
  lastY = sy
  scheduleDraw()
}

function onPointerUp(e: PointerEvent) {
  panning = false
  dragItemId = null
  dragStartRect = null
  dragOrigin = null
  stageEl.value?.releasePointerCapture(e.pointerId)
}

// 容器 resize：自动适配态重新 fit，手动视图态保持缩放居中
let lastW = 0
let lastH = 0
const observer = new ResizeObserver(() => {
  const el = stageEl.value
  if (!el) return
  const w = el.clientWidth
  const h = el.clientHeight
  if (w === 0 || h === 0) {
    lastW = w
    lastH = h
    return
  }
  if (view.isAutoFit.value) fitView()
  else if (lastW > 0 && lastH > 0 && (w !== lastW || h !== lastH)) {
    view.recenterBy((w - lastW) / 2, (h - lastH) / 2)
    scheduleDraw()
  }
  lastW = w
  lastH = h
})

watch(
  () => [stitch.doc, stitch.selectedId, props.scene.w, props.scene.h, props.pageIndex, settings.theme],
  () => {
    if (view.isAutoFit.value) fitView()
    else scheduleDraw()
  },
  { deep: true },
)

onMounted(() => {
  ctx = canvasEl.value?.getContext('2d') ?? null
  setAssetImageListener(scheduleDraw)
  if (stageEl.value) observer.observe(stageEl.value)
  fitView()
})
onBeforeUnmount(() => {
  setAssetImageListener(() => {})
  observer.disconnect()
})
</script>

<template>
  <div
    ref="stageEl"
    class="stitch-stage"
    @wheel="onWheel"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <canvas ref="canvasEl" />
  </div>
</template>

<style scoped>
.stitch-stage {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
}
.stitch-stage:active {
  cursor: grabbing;
}
.stitch-stage canvas {
  display: block;
}
</style>
