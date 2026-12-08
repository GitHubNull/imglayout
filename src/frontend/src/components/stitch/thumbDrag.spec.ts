import { describe, expect, it } from 'vitest'
import { edgeScrollDir, shiftForIndex, slotFromPointerX, targetIndexForSlot } from './thumbDrag'

// 三张缩略图：宽 72、间隔 8，left = 12 + 80i，中点 = 48 + 80i
const MIDS = [48, 128, 208]

describe('slotFromPointerX', () => {
  it('空条恒为 0', () => {
    expect(slotFromPointerX(100, [])).toBe(0)
  })
  it('最左与最右', () => {
    expect(slotFromPointerX(0, MIDS)).toBe(0)
    expect(slotFromPointerX(999, MIDS)).toBe(3)
  })
  it('落在两中点之间取右槽', () => {
    expect(slotFromPointerX(100, MIDS)).toBe(1)
    expect(slotFromPointerX(180, MIDS)).toBe(2)
  })
  it('恰等于中点算右侧槽', () => {
    expect(slotFromPointerX(48, MIDS)).toBe(1)
    expect(slotFromPointerX(128, MIDS)).toBe(2)
  })
})

describe('targetIndexForSlot', () => {
  it('槽在被拖项右侧时减一（移除后再插）', () => {
    expect(targetIndexForSlot(2, 0, 3)).toBe(1)
    expect(targetIndexForSlot(3, 0, 3)).toBe(2)
  })
  it('槽在左侧或自身位置不变', () => {
    expect(targetIndexForSlot(0, 2, 3)).toBe(0)
    expect(targetIndexForSlot(1, 1, 3)).toBe(1)
    expect(targetIndexForSlot(2, 1, 3)).toBe(1)
  })
  it('越界钳制', () => {
    expect(targetIndexForSlot(-1, 1, 3)).toBe(0)
    expect(targetIndexForSlot(99, 1, 3)).toBe(2)
  })
  it('空条与单图返回 0', () => {
    expect(targetIndexForSlot(0, 0, 0)).toBe(0)
    expect(targetIndexForSlot(1, 0, 1)).toBe(0)
  })
})

describe('shiftForIndex（让位位移）', () => {
  it('向右拖：区间 (from, to] 左移一格', () => {
    // 0 → 2：[A B C D]：B、C 左移，A 落缺口
    expect([0, 1, 2, 3].map((i) => shiftForIndex(i, 0, 2))).toEqual([0, -1, -1, 0])
  })
  it('向左拖：区间 [to, from) 右移一格', () => {
    // 3 → 1
    expect([0, 1, 2, 3].map((i) => shiftForIndex(i, 3, 1))).toEqual([0, 1, 1, 0])
  })
  it('拖回原位全部不动', () => {
    expect([0, 1, 2].map((i) => shiftForIndex(i, 1, 1))).toEqual([0, 0, 0])
  })
  it('拖到末尾：自身不动，其后全部左移', () => {
    expect([0, 1, 2].map((i) => shiftForIndex(i, 0, 2))).toEqual([0, -1, -1])
  })
  it('拖到最前：自身不动，其前全部右移', () => {
    expect([0, 1, 2].map((i) => shiftForIndex(i, 2, 0))).toEqual([1, 1, 0])
  })
})

describe('edgeScrollDir', () => {
  it('左右边缘区与中区', () => {
    expect(edgeScrollDir(10, 0, 1000)).toBe(-1)
    expect(edgeScrollDir(500, 0, 1000)).toBe(0)
    expect(edgeScrollDir(980, 0, 1000)).toBe(1)
  })
  it('恰好等于边界不算', () => {
    expect(edgeScrollDir(32, 0, 1000)).toBe(0)
    expect(edgeScrollDir(968, 0, 1000)).toBe(0)
  })
})
