<script setup lang="ts">
// 底部缩略图条：数组顺序 = 拼接顺序 / PDF 页序。
// 排序用 Pointer Events 而非 HTML5 拖拽：Tauri 默认 dragDropEnabled 由 wry 在
// OS 层接管拖放，Windows/WebView2 会吞掉网页内 dragstart，导致缩略图拖不动。
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useAssetsStore } from '../../stores/assets'
import { useStitchStore } from '../../stores/stitch'
import {
  DRAG_THRESHOLD_PX,
  EDGE_SCROLL_STEP_PX,
  EDGE_SCROLL_TICK_MS,
  EDGE_SCROLL_ZONE_PX,
  edgeScrollDir,
  shiftForIndex,
  slotFromPointerX,
  targetIndexForSlot,
} from './thumbDrag'

const stitch = useStitchStore()
const assets = useAssetsStore()
const emit = defineEmits<{ preview: [id: string]; select: [id: string] }>()

const stripEl = ref<HTMLElement | null>(null)
const dragId = ref<string | null>(null)
const dragSlot = ref<number | null>(null)

interface DragState {
  id: string
  from: number
  pointerId: number | undefined
  startX: number
  active: boolean
}
let drag: DragState | null = null
let capturedThumb: HTMLElement | null = null
let lastPointerX = 0
let lastDragEndAt = 0
let scrollTimer: ReturnType<typeof setInterval> | null = null
let scrollDir: -1 | 0 | 1 = 0
/** 拖动起点快照：命中项中点（槽位换算基准，不受本项让位平移影响）与抓取偏移 */
let baseMids: number[] = []
let baseScrollLeft = 0
let step = 80
let grabDX = 0
let grabDY = 0
/** 跟随鼠标的浮动缩略图（fixed 挂 body，不被条裁剪） */
let ghost: HTMLElement | null = null

/** 当前各缩略图中点：起点中点整体随条滚动平移（让位平移不改变基准） */
function currentMids(): number[] {
  const delta = (stripEl.value?.scrollLeft ?? 0) - baseScrollLeft
  return baseMids.map((m) => m - delta)
}

function removeGhost() {
  ghost?.remove()
  ghost = null
}

function createGhost(thumb: HTMLElement) {
  const g = thumb.cloneNode(true) as HTMLElement
  g.classList.add('drag-ghost')
  Object.assign(g.style, {
    position: 'fixed',
    left: '0px',
    top: '0px',
    margin: '0',
    pointerEvents: 'none',
    zIndex: '10000',
    boxShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
    transform: 'scale(1.06)',
    transition: 'none',
  })
  document.body.appendChild(g)
  ghost = g
}

function positionGhost(x: number, y: number) {
  if (!ghost) return
  ghost.style.left = `${x - grabDX}px`
  ghost.style.top = `${y - grabDY}px`
}

/** 拖动中的逐项样式：本体隐藏留位、其余项平移到目标缺口两侧 */
function thumbStyle(idx: number): Record<string, string> | undefined {
  if (!drag?.active || dragSlot.value === null) return undefined
  if (idx === drag.from) return { opacity: '0' }
  const to = targetIndexForSlot(dragSlot.value, drag.from, stitch.doc.items.length)
  const s = shiftForIndex(idx, drag.from, to)
  if (s === 0) return undefined
  return { transform: `translateX(${s * step}px)`, transition: 'transform 150ms ease' }
}

function stopAutoScroll() {
  if (scrollTimer !== null) {
    clearInterval(scrollTimer)
    scrollTimer = null
  }
  scrollDir = 0
}

function tickAutoScroll() {
  const el = stripEl.value
  if (!el || !drag?.active) {
    stopAutoScroll()
    return
  }
  const before = el.scrollLeft
  el.scrollLeft = before + scrollDir * EDGE_SCROLL_STEP_PX
  if (el.scrollLeft === before) {
    stopAutoScroll()
    return
  }
  dragSlot.value = slotFromPointerX(lastPointerX, currentMids())
}

function updateAutoScroll(x: number) {
  const el = stripEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const dir = edgeScrollDir(x, r.left, r.right, EDGE_SCROLL_ZONE_PX)
  if (dir === scrollDir) return
  stopAutoScroll()
  if (dir !== 0) {
    scrollDir = dir
    scrollTimer = setInterval(tickAutoScroll, EDGE_SCROLL_TICK_MS)
  }
}

function resetDrag() {
  stopAutoScroll()
  removeGhost()
  if (capturedThumb && drag && drag.pointerId !== undefined) {
    try {
      capturedThumb.releasePointerCapture?.(drag.pointerId)
    } catch {
      /* jsdom 等环境无指针捕获 */
    }
  }
  capturedThumb = null
  drag = null
  dragId.value = null
  dragSlot.value = null
}

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0 || e.isPrimary === false || drag) return
  const thumb = (e.target as HTMLElement).closest<HTMLElement>('.thumb')
  const id = thumb?.dataset.id
  if (!thumb || !id) return
  const from = stitch.doc.items.findIndex((i) => i.id === id)
  if (from < 0) return
  stitch.select(id)
  // 每次按下都发 select：点已选中的图也能让舞台跳到该图所在页
  emit('select', id)
  const strip = stripEl.value
  baseMids = Array.from(strip?.querySelectorAll<HTMLElement>('.thumb') ?? []).map((el) => {
    const r = el.getBoundingClientRect()
    return r.left + r.width / 2
  })
  baseScrollLeft = strip?.scrollLeft ?? 0
  step = baseMids.length >= 2 ? Math.max(10, baseMids[1] - baseMids[0]) : 80
  const rect = thumb.getBoundingClientRect()
  grabDX = e.clientX - rect.left
  grabDY = e.clientY - rect.top
  drag = { id, from, pointerId: e.pointerId, startX: e.clientX, active: false }
  capturedThumb = thumb
  try {
    thumb.setPointerCapture?.(e.pointerId)
  } catch {
    /* jsdom 等环境无指针捕获 */
  }
}

function onPointerMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointerId) return
  lastPointerX = e.clientX
  if (!drag.active) {
    if (stitch.doc.items.length < 2) return
    if (Math.abs(e.clientX - drag.startX) < DRAG_THRESHOLD_PX) return
    drag.active = true
    dragId.value = drag.id
    if (capturedThumb) createGhost(capturedThumb)
  }
  e.preventDefault()
  positionGhost(e.clientX, e.clientY)
  dragSlot.value = slotFromPointerX(e.clientX, currentMids())
  updateAutoScroll(e.clientX)
}

function onPointerUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointerId) return
  const { active, id, from } = drag
  // 自动滚动会平移缩略图，槽位必须按松手时的坐标重算
  const slot = active ? slotFromPointerX(e.clientX, currentMids()) : null
  resetDrag()
  if (active && slot !== null) {
    lastDragEndAt = Date.now()
    stitch.moveItem(id, targetIndexForSlot(slot, from, stitch.doc.items.length))
  }
}

function onPointerCancel(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointerId) return
  resetDrag()
}

function onWindowBlur() {
  resetDrag()
}

function onDblClick(e: MouseEvent) {
  if (Date.now() - lastDragEndAt < 400) return
  const thumb = (e.target as HTMLElement).closest<HTMLElement>('.thumb')
  if (thumb?.dataset.id) emit('preview', thumb.dataset.id)
}

onMounted(() => {
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerCancel)
  window.addEventListener('blur', onWindowBlur)
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerCancel)
  window.removeEventListener('blur', onWindowBlur)
  resetDrag()
})
</script>

<template>
  <div
    ref="stripEl"
    class="thumb-strip"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="resetDrag"
    @dblclick="onDblClick"
  >
    <div v-if="stitch.doc.items.length === 0" class="empty">
      <i class="pi pi-images" /> 尚未添加图片，点击左上角「导入照片」
    </div>
    <div
      v-for="(item, idx) in stitch.doc.items"
      :key="item.id"
      class="thumb"
      :data-id="item.id"
      title="拖动缩略图调整顺序；双击查看大图"
      :style="thumbStyle(idx)"
      :class="{
        selected: item.id === stitch.selectedId,
        dragging: item.id === dragId,
      }"
    >
      <span class="badge">{{ idx + 1 }}</span>
      <img v-if="assets.thumbUrl(item.assetId)" :src="assets.thumbUrl(item.assetId)!" alt="" />
      <span v-else class="missing">缺失</span>
    </div>
    <div v-if="stitch.doc.items.length > 1" class="strip-hint">拖动缩略图调整顺序 · 双击查看大图</div>
  </div>
</template>

<style scoped>
.thumb-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  overflow-x: auto;
  overflow-y: hidden;
  border-top: 1px solid var(--p-content-border-color);
  background: var(--p-content-background);
  min-height: 96px;
}
.empty {
  color: var(--p-text-muted-color);
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 auto;
}
.thumb {
  position: relative;
  width: 72px;
  height: 72px;
  flex-shrink: 0;
  border: 2px solid var(--p-content-border-color);
  border-radius: 6px;
  overflow: hidden;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
  background: var(--p-content-background);
  display: flex;
  align-items: center;
  justify-content: center;
}
.thumb.selected {
  border-color: var(--p-primary-color);
}
.thumb.dragging {
  cursor: grabbing;
}
.thumb img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  pointer-events: none;
}
.badge {
  position: absolute;
  top: 2px;
  left: 2px;
  min-width: 16px;
  height: 16px;
  line-height: 16px;
  text-align: center;
  font-size: 10px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  z-index: 1;
}
.missing {
  font-size: 11px;
  color: var(--p-text-muted-color);
}
.strip-hint {
  margin-left: auto;
  flex: 0 0 auto;
  padding-left: 12px;
  font-size: 11px;
  color: var(--p-text-muted-color);
  white-space: nowrap;
  user-select: none;
}
</style>
