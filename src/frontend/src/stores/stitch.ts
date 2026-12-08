// 拼接模式文档 store：StitchDoc + 快照撤销（镜像 project store 模式，两模式相互独立）。
import { defineStore } from 'pinia'
import { normalizeHexColor } from '../lib/hexcolor'
import { effectiveSize } from '../lib/stitch/geom'
import type { AssetEntry } from '../types/layout'
import {
  emptyStitchDoc,
  newStitchItem,
  type ImageConfig,
  type OutputType,
  type PdfConfig,
  type RectPx,
  type StitchDoc,
  type StitchItem,
} from '../types/stitch'
import { useAssetsStore } from './assets'

const HISTORY_LIMIT = 50

export const useStitchStore = defineStore('stitch', {
  state: () => ({
    doc: emptyStitchDoc(),
    selectedId: null as string | null,
    undoStack: [] as string[],
    redoStack: [] as string[],
    /** 自上次保存/打开以来是否有未保存修改 */
    dirty: false,
  }),
  getters: {
    selectedItem(state): StitchItem | null {
      return state.doc.items.find((i) => i.id === state.selectedId) ?? null
    },
  },
  actions: {
    snapshot() {
      this.dirty = true
      this.undoStack.push(JSON.stringify(this.doc))
      if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift()
      this.redoStack = []
    },
    undo() {
      const prev = this.undoStack.pop()
      if (prev == null) return
      this.dirty = true
      this.redoStack.push(JSON.stringify(this.doc))
      this.doc = JSON.parse(prev)
      this.pruneSelection()
    },
    redo() {
      const next = this.redoStack.pop()
      if (next == null) return
      this.dirty = true
      this.undoStack.push(JSON.stringify(this.doc))
      this.doc = JSON.parse(next)
      this.pruneSelection()
    },
    pruneSelection() {
      if (this.selectedId && !this.doc.items.some((i) => i.id === this.selectedId)) {
        this.selectedId = null
      }
    },
    select(id: string | null) {
      this.selectedId = id
    },
    setOutput(output: OutputType) {
      if (this.doc.output === output) return
      this.snapshot()
      this.doc.output = output
    },
    updateImageConfig(patch: Partial<ImageConfig>) {
      this.snapshot()
      if (patch.background !== undefined) {
        patch = { ...patch, background: normalizeHexColor(patch.background, '#FFFFFF') }
      }
      const enteringFree = patch.direction === 'free' && this.doc.image.direction !== 'free'
      Object.assign(this.doc.image, patch)
      if (enteringFree) this.ensureFreeRects()
    },
    updatePdfConfig(patch: Partial<PdfConfig>) {
      this.snapshot()
      Object.assign(this.doc.pdf, patch)
    },
    addAssetsAsItems(entries: AssetEntry[]) {
      if (entries.length === 0) return
      this.snapshot()
      const added: string[] = []
      for (const entry of entries) {
        const item = newStitchItem(crypto.randomUUID(), entry.assetId)
        if (this.doc.image.direction === 'free') {
          item.rect = this.defaultFreeRect(item, added.length)
        }
        this.doc.items.push(item)
        added.push(item.id)
      }
      this.selectedId = added[added.length - 1]
    },
    removeItems(ids: string[]) {
      const dead = new Set(ids)
      if (!this.doc.items.some((i) => dead.has(i.id))) return
      this.snapshot()
      this.doc.items = this.doc.items.filter((i) => !dead.has(i.id))
      this.pruneSelection()
    },
    moveItem(id: string, toIndex: number) {
      const from = this.doc.items.findIndex((i) => i.id === id)
      if (from < 0) return
      const to = Math.max(0, Math.min(this.doc.items.length - 1, toIndex))
      if (from === to) return
      this.snapshot()
      const [moved] = this.doc.items.splice(from, 1)
      this.doc.items.splice(to, 0, moved)
    },
    /** 「扩展」：复制选中图为副本插在其后 */
    duplicateItem(id: string) {
      const idx = this.doc.items.findIndex((i) => i.id === id)
      if (idx < 0) return
      this.snapshot()
      const copy: StitchItem = JSON.parse(JSON.stringify(this.doc.items[idx]))
      copy.id = crypto.randomUUID()
      if (copy.rect) copy.rect = { ...copy.rect, x: copy.rect.x + 24, y: copy.rect.y + 24 }
      this.doc.items.splice(idx + 1, 0, copy)
      this.selectedId = copy.id
    },
    rotateItem(id: string, delta: 90 | -90) {
      const item = this.doc.items.find((i) => i.id === id)
      if (!item) return
      this.snapshot()
      item.rotation = (((item.rotation + delta) % 360) + 360) % 360 as StitchItem['rotation']
      // 自由布局：旋转 90° 后有效宽高互换，rect 绕中心换边，画面位置不跳
      if (this.doc.image.direction === 'free' && item.rect) {
        const { x, y, w, h } = item.rect
        item.rect = { x: x + (w - h) / 2, y: y + (h - w) / 2, w: h, h: w }
      }
    },
    flipItem(id: string, axis: 'h' | 'v') {
      const item = this.doc.items.find((i) => i.id === id)
      if (!item) return
      this.snapshot()
      if (axis === 'h') item.flipH = !item.flipH
      else item.flipV = !item.flipV
    },
    resetItem(id: string) {
      const item = this.doc.items.find((i) => i.id === id)
      if (!item) return
      this.snapshot()
      item.rotation = 0
      item.flipH = false
      item.flipV = false
      item.crop = null
    },
    setItemCrop(id: string, crop: StitchItem['crop']) {
      const item = this.doc.items.find((i) => i.id === id)
      if (!item) return
      this.snapshot()
      item.crop = crop
    },
    /** 替换图像：换 assetId，保留自由布局摆放框，变换与裁剪归零（新图原样呈现） */
    replaceItemAsset(id: string, assetId: string) {
      const item = this.doc.items.find((i) => i.id === id)
      if (!item || item.assetId === assetId) return
      this.snapshot()
      item.assetId = assetId
      item.rotation = 0
      item.flipH = false
      item.flipV = false
      item.crop = null
    },
    /** 自由布局拖动：高频调用不 snapshot，历史由拖动方在首次改动前记录 */
    setItemRect(id: string, rect: RectPx) {
      const item = this.doc.items.find((i) => i.id === id)
      if (item) item.rect = rect
    },
    /** 切到自由布局时给无 rect 的图补默认错位摆放（有效像素尺寸） */
    ensureFreeRects() {
      const assets = useAssetsStore()
      let cascade = 0
      for (const item of this.doc.items) {
        if (item.rect) continue
        item.rect = this.defaultFreeRect(item, cascade, assets)
        cascade++
      }
    },
    defaultFreeRect(
      item: StitchItem,
      cascade: number,
      assets = useAssetsStore(),
    ): RectPx {
      const entry = assets.entries.get(item.assetId)
      const eff = entry
        ? effectiveSize(entry.widthPx, entry.heightPx, item)
        : { w: 800, h: 600 }
      return { x: 40 + cascade * 40, y: 40 + cascade * 40, w: eff.w, h: eff.h }
    },
    replaceDoc(doc: StitchDoc) {
      this.doc = doc
      this.selectedId = null
      this.undoStack = []
      this.redoStack = []
      this.dirty = false
    },
    markClean() {
      this.dirty = false
    },
  },
})
