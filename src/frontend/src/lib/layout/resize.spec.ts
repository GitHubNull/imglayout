import { describe, expect, it } from 'vitest'
import { MIN_SIZE_MM, resizeRect } from './resize'

const base = { xMm: 10, yMm: 20, wMm: 40, hMm: 30 }

describe('resizeRect', () => {
  it('e 手柄右扩只改宽', () => {
    expect(resizeRect(base, 'e', 15, 99)).toEqual({ xMm: 10, yMm: 20, wMm: 55, hMm: 30 })
  })

  it('w 手柄左扩宽增加、x 前移', () => {
    expect(resizeRect(base, 'w', -15, 99)).toEqual({ xMm: -5, yMm: 20, wMm: 55, hMm: 30 })
  })

  it('n 手柄上扩高增加、y 前移且宽不变', () => {
    expect(resizeRect(base, 'n', 99, -10)).toEqual({ xMm: 10, yMm: 10, wMm: 40, hMm: 40 })
  })

  it('s 手柄下扩只改高', () => {
    expect(resizeRect(base, 's', 99, 10)).toEqual({ xMm: 10, yMm: 20, wMm: 40, hMm: 40 })
  })

  it('se 角手柄双轴同时生效', () => {
    expect(resizeRect(base, 'se', 15, 10)).toEqual({ xMm: 10, yMm: 20, wMm: 55, hMm: 40 })
  })

  it('nw 角手柄双轴前移', () => {
    expect(resizeRect(base, 'nw', -15, -10)).toEqual({ xMm: -5, yMm: 10, wMm: 55, hMm: 40 })
  })

  it('缩小低于最小边长时钳到 MIN_SIZE_MM（e 手柄）', () => {
    const r = resizeRect(base, 'e', -(base.wMm - 1), 0)
    expect(r.wMm).toBe(MIN_SIZE_MM)
    expect(r.xMm).toBe(base.xMm)
  })

  it('w 手柄缩小钳到最小边长时 x 贴右缘', () => {
    const r = resizeRect(base, 'w', base.wMm - 1, 0)
    expect(r.wMm).toBe(MIN_SIZE_MM)
    expect(r.xMm).toBe(base.xMm + base.wMm - MIN_SIZE_MM)
  })

  it('n 手柄缩小钳到最小边长时 y 贴底缘', () => {
    const r = resizeRect(base, 'n', 0, base.hMm - 1)
    expect(r.hMm).toBe(MIN_SIZE_MM)
    expect(r.yMm).toBe(base.yMm + base.hMm - MIN_SIZE_MM)
  })
})
