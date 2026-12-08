import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useStitchStore } from './stitch'
import { newStitchItem } from '../types/stitch'
import type { AssetEntry } from '../types/layout'

function entry(assetId: string, w = 800, h = 600): AssetEntry {
  return { assetId, path: `/tmp/${assetId}.jpg`, thumbPath: '', widthPx: w, heightPx: h }
}

describe('stitch store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('addAssetsAsItems 追加并按顺序选择最后一张', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a'), entry('b')])
    expect(s.doc.items.length).toBe(2)
    expect(s.doc.items[0].assetId).toBe('a')
    expect(s.selectedId).toBe(s.doc.items[1].id)
    expect(s.dirty).toBe(true)
  })

  it('snapshot/undo/redo 恢复文档', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a')])
    const firstId = s.doc.items[0].id
    s.rotateItem(firstId, 90)
    expect(s.doc.items[0].rotation).toBe(90)
    s.undo()
    expect(s.doc.items[0].rotation).toBe(0)
    s.redo()
    expect(s.doc.items[0].rotation).toBe(90)
  })

  it('旋转步进 90° 且回绕', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a')])
    const id = s.doc.items[0].id
    s.rotateItem(id, -90)
    expect(s.doc.items[0].rotation).toBe(270)
    s.rotateItem(id, 90)
    expect(s.doc.items[0].rotation).toBe(0)
    s.rotateItem(id, 90)
    s.rotateItem(id, 90)
    expect(s.doc.items[0].rotation).toBe(180)
  })

  it('moveItem 排序并可撤销', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a'), entry('b'), entry('c')])
    const id = s.doc.items[0].id
    s.moveItem(id, 2)
    expect(s.doc.items.map((i) => i.assetId)).toEqual(['b', 'c', 'a'])
    s.undo()
    expect(s.doc.items.map((i) => i.assetId)).toEqual(['a', 'b', 'c'])
  })

  it('removeItems 后清理选中', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a'), entry('b')])
    const id = s.doc.items[1].id
    s.select(id)
    s.removeItems([id])
    expect(s.doc.items.length).toBe(1)
    expect(s.selectedId).toBeNull()
  })

  it('duplicateItem 复制副本插在原图后', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a'), entry('b')])
    const id = s.doc.items[0].id
    s.duplicateItem(id)
    expect(s.doc.items.length).toBe(3)
    expect(s.doc.items[1].assetId).toBe('a')
    expect(s.doc.items[1].id).not.toBe(id)
    expect(s.selectedId).toBe(s.doc.items[1].id)
  })

  it('resetItem 清空全部变换', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a')])
    const id = s.doc.items[0].id
    s.rotateItem(id, 90)
    s.flipItem(id, 'h')
    s.setItemCrop(id, { x: 0, y: 0, w: 0.5, h: 0.5 })
    s.resetItem(id)
    const item = s.doc.items[0]
    expect([item.rotation, item.flipH, item.flipV, item.crop]).toEqual([0, false, false, null])
  })

  it('replaceItemAsset 换图并归零变换、保留自由布局摆放框', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a', 800, 600)])
    s.updateImageConfig({ direction: 'free' })
    const id = s.doc.items[0].id
    const rect = { ...s.doc.items[0].rect! }
    s.rotateItem(id, 90)
    s.replaceItemAsset(id, 'b')
    const item = s.doc.items[0]
    expect(item.assetId).toBe('b')
    expect([item.rotation, item.flipH, item.flipV, item.crop]).toEqual([0, false, false, null])
    // rect 被旋转换边过：替换不还原 rect，只保留当前框
    expect(item.rect).toEqual({ x: rect.x + 100, y: rect.y - 100, w: 600, h: 800 })
    s.undo()
    expect(s.doc.items[0].assetId).toBe('a')
  })

  it('切到自由布局给无 rect 的图补默认摆放', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a', 800, 600)])
    s.updateImageConfig({ direction: 'free' })
    expect(s.doc.items[0].rect).toEqual({ x: 40, y: 40, w: 800, h: 600 })
  })

  it('自由布局旋转 90° 时 rect 绕中心换边', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a', 800, 600)])
    s.updateImageConfig({ direction: 'free' })
    const id = s.doc.items[0].id
    s.rotateItem(id, 90)
    // (40,40,800,600) 中心 (440,340) → 换边后 (140,-60,600,800)
    expect(s.doc.items[0].rect).toEqual({ x: 140, y: -60, w: 600, h: 800 })
    // 非自由布局不动 rect
    s.updateImageConfig({ direction: 'vertical' })
    s.rotateItem(id, 90)
    expect(s.doc.items[0].rect).toEqual({ x: 140, y: -60, w: 600, h: 800 })
  })

  it('replaceDoc 重置历史与脏标记', () => {
    const s = useStitchStore()
    s.addAssetsAsItems([entry('a')])
    const doc = { ...s.doc, items: [newStitchItem('x', 'b')] }
    s.replaceDoc(doc)
    expect(s.doc.items[0].id).toBe('x')
    expect(s.undoStack.length).toBe(0)
    expect(s.dirty).toBe(false)
  })

  it('背景色收敛为 #RRGGBB', () => {
    const s = useStitchStore()
    s.updateImageConfig({ background: 'ff8800' })
    expect(s.doc.image.background).toBe('#FF8800')
  })
})
