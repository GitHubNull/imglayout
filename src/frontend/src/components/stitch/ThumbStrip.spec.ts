import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssetEntry } from '../../types/layout'
import { useAssetsStore } from '../../stores/assets'
import { useStitchStore } from '../../stores/stitch'
import ThumbStrip from './ThumbStrip.vue'

// jsdom 无 Tauri 运行时
vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (p: string) => `asset://localhost/${p}`,
}))

function entry(assetId: string): AssetEntry {
  return { assetId, path: `/photos/${assetId}.jpg`, thumbPath: '', widthPx: 800, heightPx: 600 }
}

/** 缩略图 72px、间隔 8：left = 12 + 80i，中点 = 48 + 80i（jsdom 布局全 0 会假绿） */
function stubRects(wrapper: VueWrapper) {
  const thumbs = wrapper.findAll('.thumb')
  thumbs.forEach((w, i) => {
    const left = 12 + i * 80
    w.element.getBoundingClientRect = () =>
      ({ left, top: 0, right: left + 72, bottom: 72, width: 72, height: 72, x: left, y: 0 }) as DOMRect
  })
  wrapper.find('.thumb-strip').element.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 10000, bottom: 96, width: 10000, height: 96, x: 0, y: 0 }) as DOMRect
  return thumbs
}

function fire(
  el: Element,
  type: string,
  x: number,
  opts: { button?: number; pointerId?: number; isPrimary?: boolean; clientY?: number } = {},
) {
  const ev = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: opts.clientY ?? 36,
    button: opts.button ?? 0,
  })
  if (opts.pointerId !== undefined) Object.defineProperty(ev, 'pointerId', { value: opts.pointerId })
  if (opts.isPrimary !== undefined) Object.defineProperty(ev, 'isPrimary', { value: opts.isPrimary })
  el.dispatchEvent(ev)
  return ev
}

function thumbStyleOf(w: { element: Element }): CSSStyleDeclaration {
  return (w.element as HTMLElement).style
}

describe('ThumbStrip 拖动排序', () => {
  let pinia: Pinia
  let stitch: ReturnType<typeof useStitchStore>
  let mounted: VueWrapper[]
  let baseDepth: number

  function mountStrip() {
    const wrapper = mount(ThumbStrip, { global: { plugins: [pinia] } })
    mounted.push(wrapper)
    return wrapper
  }

  function ids() {
    return stitch.doc.items.map((i) => i.id)
  }

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    useAssetsStore()
    stitch = useStitchStore()
    mounted = []
    stitch.addAssetsAsItems([entry('a'), entry('b'), entry('c')])
    baseDepth = stitch.undoStack.length
  })

  afterEach(() => {
    for (const w of mounted) w.unmount()
  })

  it('渲染序号与拖动提示', () => {
    const wrapper = mountStrip()
    expect(wrapper.findAll('.thumb').length).toBe(3)
    expect(wrapper.findAll('.badge').map((b) => b.text())).toEqual(['1', '2', '3'])
    expect(wrapper.find('.strip-hint').text()).toContain('拖动缩略图调整顺序')
  })

  it('空条显示空态', () => {
    stitch.doc.items = []
    const empty = mountStrip()
    expect(empty.find('.empty').text()).toContain('尚未添加图片')
    expect(empty.find('.strip-hint').exists()).toBe(false)
  })

  it('pointerdown 即选中', () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    fire(thumbs[1].element, 'pointerdown', 100)
    expect(stitch.selectedId).toBe(ids()[1])
    fire(thumbs[1].element, 'pointerup', 100)
    expect(stitch.doc.items.length).toBe(3)
    expect(stitch.undoStack.length).toBe(baseDepth)
  })

  it('每次 pointerdown 都发 select 事件（点已选中的图也发，供舞台翻页）', () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    fire(thumbs[1].element, 'pointerdown', 100)
    fire(thumbs[1].element, 'pointerup', 100)
    fire(thumbs[1].element, 'pointerdown', 100)
    fire(thumbs[1].element, 'pointerup', 100)
    const emitted = wrapper.emitted('select')
    expect(emitted).toBeTruthy()
    expect(emitted!.length).toBe(2)
    expect(emitted![0]).toEqual([ids()[1]])
    expect(stitch.undoStack.length).toBe(baseDepth)
  })

  it('拖到末尾：幽灵缩略图跟随、其余项让位，松手重排并产生一次快照', async () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    const [a, b, c] = ids()
    fire(thumbs[0].element, 'pointerdown', 20)
    fire(thumbs[0].element, 'pointermove', 300)
    await nextTick()
    expect(thumbs[0].classes()).toContain('dragging')
    expect(thumbStyleOf(thumbs[0]).opacity).toBe('0')
    expect(thumbStyleOf(thumbs[1]).transform).toContain('translateX(-80px)')
    expect(thumbStyleOf(thumbs[2]).transform).toContain('translateX(-80px)')
    const ghost = document.querySelector<HTMLElement>('.drag-ghost')
    expect(ghost).toBeTruthy()
    expect(ghost!.style.left).toBe(`${300 - 8}px`)
    fire(thumbs[0].element, 'pointerup', 300)
    await nextTick()
    expect(ids()).toEqual([b, c, a])
    expect(stitch.undoStack.length).toBe(baseDepth + 1)
    expect(wrapper.find('.thumb.dragging').exists()).toBe(false)
    expect(document.querySelector('.drag-ghost')).toBeNull()
    expect(thumbStyleOf(thumbs[2]).transform).toBe('')
  })

  it('拖到最前：前两项右移让位', async () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    const [a, b, c] = ids()
    fire(thumbs[2].element, 'pointerdown', 180)
    fire(thumbs[2].element, 'pointermove', 10)
    await nextTick()
    expect(thumbStyleOf(thumbs[0]).transform).toContain('translateX(80px)')
    expect(thumbStyleOf(thumbs[1]).transform).toContain('translateX(80px)')
    expect(thumbStyleOf(thumbs[2]).opacity).toBe('0')
    fire(thumbs[2].element, 'pointerup', 10)
    await nextTick()
    expect(ids()).toEqual([c, a, b])
  })

  it('拖回自身位置不产生快照', async () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    const before = ids()
    fire(thumbs[1].element, 'pointerdown', 100)
    fire(thumbs[1].element, 'pointermove', 150)
    fire(thumbs[1].element, 'pointerup', 150)
    await nextTick()
    expect(ids()).toEqual(before)
    expect(stitch.undoStack.length).toBe(baseDepth)
  })

  it('阈值 4px：3px 不拖动、5px 进入拖动', async () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    fire(thumbs[1].element, 'pointerdown', 100)
    fire(thumbs[1].element, 'pointermove', 103)
    await nextTick()
    expect(wrapper.find('.thumb.dragging').exists()).toBe(false)
    expect(document.querySelector('.drag-ghost')).toBeNull()
    fire(thumbs[1].element, 'pointermove', 105)
    await nextTick()
    expect(thumbs[1].classes()).toContain('dragging')
    expect(document.querySelector('.drag-ghost')).toBeTruthy()
    fire(thumbs[1].element, 'pointerup', 105)
  })

  it('纵向抖动不触发拖动', async () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    fire(thumbs[1].element, 'pointerdown', 100)
    fire(thumbs[1].element, 'pointermove', 100, { clientY: 76 })
    await nextTick()
    expect(wrapper.find('.thumb.dragging').exists()).toBe(false)
    fire(thumbs[1].element, 'pointerup', 100, { clientY: 76 })
  })

  it('pointercancel 复位且不提交（幽灵与让位一并清除）', async () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    const before = ids()
    fire(thumbs[0].element, 'pointerdown', 20)
    fire(thumbs[0].element, 'pointermove', 300)
    expect(document.querySelector('.drag-ghost')).toBeTruthy()
    fire(thumbs[0].element, 'pointercancel', 300)
    await nextTick()
    expect(ids()).toEqual(before)
    expect(stitch.undoStack.length).toBe(baseDepth)
    expect(wrapper.find('.thumb.dragging').exists()).toBe(false)
    expect(document.querySelector('.drag-ghost')).toBeNull()
    expect(thumbStyleOf(thumbs[1]).transform).toBe('')
  })

  it('右键与非主指针忽略', async () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    const selected = stitch.selectedId
    fire(thumbs[0].element, 'pointerdown', 20, { button: 2 })
    expect(stitch.selectedId).toBe(selected)
    fire(thumbs[0].element, 'pointermove', 300)
    await nextTick()
    expect(wrapper.find('.thumb.dragging').exists()).toBe(false)
    fire(thumbs[0].element, 'pointerdown', 20, { isPrimary: false })
    fire(thumbs[0].element, 'pointermove', 300)
    await nextTick()
    expect(wrapper.find('.thumb.dragging').exists()).toBe(false)
  })

  it('多指针：拖动中第二个 pointerdown 被忽略', async () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    const [a, b, c] = ids()
    fire(thumbs[0].element, 'pointerdown', 20, { pointerId: 1 })
    fire(thumbs[0].element, 'pointermove', 300, { pointerId: 1 })
    fire(thumbs[2].element, 'pointerdown', 180, { pointerId: 2 })
    expect(stitch.selectedId).toBe(a)
    fire(thumbs[0].element, 'pointermove', 10, { pointerId: 2 })
    await nextTick()
    expect(thumbs[0].classes()).toContain('dragging')
    fire(thumbs[0].element, 'pointerup', 300, { pointerId: 1 })
    await nextTick()
    expect(ids()).toEqual([b, c, a])
  })

  it('松手时按最新坐标重算槽位', async () => {
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    const [a, b, c] = ids()
    fire(thumbs[0].element, 'pointerdown', 20)
    fire(thumbs[0].element, 'pointermove', 150)
    fire(thumbs[0].element, 'pointerup', 300)
    await nextTick()
    expect(ids()).toEqual([b, c, a])
  })

  it('双击预览；拖动后 400ms 内不误开', () => {
    vi.useFakeTimers()
    try {
      const wrapper = mountStrip()
      const thumbs = stubRects(wrapper)
      const [, b] = ids()
      fire(thumbs[1].element, 'dblclick', 100)
      expect(wrapper.emitted('preview')?.at(-1)).toEqual([b])
      fire(thumbs[0].element, 'pointerdown', 20)
      fire(thumbs[0].element, 'pointermove', 300)
      fire(thumbs[0].element, 'pointerup', 300)
      fire(thumbs[1].element, 'dblclick', 100)
      expect(wrapper.emitted('preview')?.length).toBe(1)
      vi.setSystemTime(Date.now() + 500)
      fire(thumbs[1].element, 'dblclick', 100)
      expect(wrapper.emitted('preview')?.length).toBe(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('单图不可拖动、无提示', () => {
    stitch.doc.items = []
    stitch.addAssetsAsItems([entry('solo')])
    const wrapper = mountStrip()
    const thumbs = stubRects(wrapper)
    const depth = stitch.undoStack.length
    fire(thumbs[0].element, 'pointerdown', 20)
    fire(thumbs[0].element, 'pointermove', 300)
    expect(wrapper.find('.thumb.dragging').exists()).toBe(false)
    fire(thumbs[0].element, 'pointerup', 300)
    expect(stitch.doc.items.length).toBe(1)
    expect(stitch.undoStack.length).toBe(depth)
    expect(wrapper.find('.strip-hint').exists()).toBe(false)
  })
})
