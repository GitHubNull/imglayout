<script setup lang="ts">
// 裁剪对话框：在「变换后」图像上框选归一化裁剪窗（拖动移动 / 四角缩放）。
import { computed, ref, watch } from 'vue'
import { useAssetsStore } from '../../stores/assets'
import { useStitchStore } from '../../stores/stitch'
import { transformedCanvas } from './drawStitch'
import type { CropNorm } from '../../types/layout'

const props = defineProps<{ itemId: string | null }>()
const visible = defineModel<boolean>({ required: true })

const stitch = useStitchStore()
const assets = useAssetsStore()

const BOX_W = 560
const BOX_H = 400
const HANDLE = 10
const MIN = 0.05

const canvasEl = ref<HTMLCanvasElement | null>(null)
const crop = ref<CropNorm>({ x: 0, y: 0, w: 1, h: 1 })

const item = computed(() => stitch.doc.items.find((i) => i.id === props.itemId) ?? null)
const srcCanvas = computed(() => {
  const it = item.value
  if (!it) return null
  const img = assets.image(it.assetId)
  if (!img || !img.complete || img.naturalWidth === 0) return null
  return transformedCanvas(it, img)
})
/** 图像在对话框内的显示矩形（contain 居中） */
const viewRect = computed(() => {
  const src = srcCanvas.value
  if (!src) return { x: 0, y: 0, w: 1, h: 1 }
  const s = Math.min(BOX_W / src.width, BOX_H / src.height)
  const w = src.width * s
  const h = src.height * s
  return { x: (BOX_W - w) / 2, y: (BOX_H - h) / 2, w, h }
})

watch([visible, srcCanvas], () => {
  if (!visible.value) return
  crop.value = item.value?.crop ? { ...item.value.crop } : { x: 0, y: 0, w: 1, h: 1 }
  requestAnimationFrame(draw)
})

function toScreen(): { x: number; y: number; w: number; h: number } {
  const v = viewRect.value
  const c = crop.value
  return { x: v.x + c.x * v.w, y: v.y + c.y * v.h, w: c.w * v.w, h: c.h * v.h }
}

function draw() {
  const canvas = canvasEl.value
  const src = srcCanvas.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  ctx.clearRect(0, 0, BOX_W, BOX_H)
  if (!src) {
    ctx.fillStyle = '#888'
    ctx.font = '13px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('图像不可用', BOX_W / 2, BOX_H / 2)
    return
  }
  const v = viewRect.value
  ctx.drawImage(src, v.x, v.y, v.w, v.h)
  const c = toScreen()
  // 窗外遮罩
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.beginPath()
  ctx.rect(v.x, v.y, v.w, v.h)
  ctx.rect(c.x, c.y, c.w, c.h)
  ctx.fill('evenodd')
  ctx.strokeStyle = '#3B82F6'
  ctx.lineWidth = 2
  ctx.strokeRect(c.x, c.y, c.w, c.h)
  ctx.fillStyle = '#FFFFFF'
  for (const [hx, hy] of corners(c)) {
    ctx.fillRect(hx - HANDLE / 2, hy - HANDLE / 2, HANDLE, HANDLE)
    ctx.strokeRect(hx - HANDLE / 2, hy - HANDLE / 2, HANDLE, HANDLE)
  }
}

function corners(c: { x: number; y: number; w: number; h: number }): Array<[number, number]> {
  return [
    [c.x, c.y],
    [c.x + c.w, c.y],
    [c.x, c.y + c.h],
    [c.x + c.w, c.y + c.h],
  ]
}

type DragMode = 'move' | 0 | 1 | 2 | 3
let mode: DragMode | null = null
let start = { x: 0, y: 0 }
let startCrop: CropNorm = { x: 0, y: 0, w: 1, h: 1 }

function hit(px: number, py: number): DragMode | null {
  const c = toScreen()
  const pts = corners(c)
  for (let i = 0; i < 4; i++) {
    if (Math.abs(px - pts[i][0]) <= HANDLE && Math.abs(py - pts[i][1]) <= HANDLE) return i as DragMode
  }
  if (px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h) return 'move'
  return null
}

function onDown(e: PointerEvent) {
  const p = local(e)
  mode = hit(p.x, p.y)
  if (mode === null) return
  ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  start = p
  startCrop = { ...crop.value }
}

function onMove(e: PointerEvent) {
  if (mode === null) return
  const p = local(e)
  const v = viewRect.value
  const dx = (p.x - start.x) / v.w
  const dy = (p.y - start.y) / v.h
  const c = { ...startCrop }
  if (mode === 'move') {
    c.x = clamp(startCrop.x + dx, 0, 1 - startCrop.w)
    c.y = clamp(startCrop.y + dy, 0, 1 - startCrop.h)
  } else {
    // 角 0=左上 1=右上 2=左下 3=右下：对边固定，拖角改窗
    const right = startCrop.x + startCrop.w
    const bottom = startCrop.y + startCrop.h
    let [x1, y1, x2, y2] = [startCrop.x, startCrop.y, right, bottom]
    if (mode === 0) [x1, y1] = [x1 + dx, y1 + dy]
    if (mode === 1) [x2, y1] = [x2 + dx, y1 + dy]
    if (mode === 2) [x1, y2] = [x1 + dx, y2 + dy]
    if (mode === 3) [x2, y2] = [x2 + dx, y2 + dy]
    x1 = clamp(x1, 0, x2 - MIN)
    y1 = clamp(y1, 0, y2 - MIN)
    x2 = clamp(x2, x1 + MIN, 1)
    y2 = clamp(y2, y1 + MIN, 1)
    c.x = x1
    c.y = y1
    c.w = x2 - x1
    c.h = y2 - y1
  }
  crop.value = c
  draw()
}

function onUp() {
  mode = null
}

function local(e: PointerEvent): { x: number; y: number } {
  const r = (e.target as HTMLElement).getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function apply() {
  if (props.itemId) {
    const c = crop.value
    // 全图 = 清除裁剪
    const full = c.x <= 0.001 && c.y <= 0.001 && c.w >= 0.999 && c.h >= 0.999
    stitch.setItemCrop(props.itemId, full ? null : { ...c })
  }
  visible.value = false
}

function clearCrop() {
  if (props.itemId) stitch.setItemCrop(props.itemId, null)
  visible.value = false
}
</script>

<template>
  <Dialog v-model:visible="visible" header="裁剪" :modal="true" :style="{ width: '600px' }">
    <div class="crop-body">
      <canvas
        ref="canvasEl"
        :width="BOX_W"
        :height="BOX_H"
        class="crop-canvas"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      />
      <p class="hint">拖动选区移动，拖动四角调整大小；选区作用于旋转/翻转后的图像</p>
      <div class="row">
        <Button label="应用" icon="pi pi-check" @click="apply" />
        <Button v-if="item?.crop" label="清除裁剪" text @click="clearCrop" />
        <Button label="取消" text @click="visible = false" />
      </div>
    </div>
  </Dialog>
</template>

<style scoped>
.crop-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.crop-canvas {
  display: block;
  margin: 0 auto;
  background: var(--p-content-background);
  touch-action: none;
  cursor: crosshair;
}
.hint {
  font-size: 12px;
  color: var(--p-text-muted-color);
}
.row {
  display: flex;
  gap: 8px;
}
</style>
