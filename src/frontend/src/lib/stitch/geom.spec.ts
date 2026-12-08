// 与后端 render/stitch/geom.rs 内联单测逐条镜像（同数值用例，注释互指）。
import { describe, expect, it } from 'vitest'
import {
  containRect,
  effectiveSize,
  layoutFree,
  layoutStatic,
  templatePages,
} from './geom'
import { defaultImageConfig, newStitchItem } from '../../types/stitch'
import type { ImageConfig } from '../../types/stitch'

function cfg(direction: ImageConfig['direction'], sizeMode: ImageConfig['sizeMode']): ImageConfig {
  const c = defaultImageConfig()
  c.direction = direction
  c.sizeMode = sizeMode
  c.rows = 2
  c.cols = 2
  return c
}

describe('layoutStatic 垂直', () => {
  it('统一尺寸缩到最小宽', () => {
    const r = layoutStatic(cfg('vertical', 'uniform'), [
      [400, 300],
      [200, 400],
    ])
    expect([r.w, r.h]).toEqual([200, 550])
    expect(r.placed[0]).toEqual({ index: 0, x: 0, y: 0, w: 200, h: 150 })
    expect(r.placed[1]).toEqual({ index: 1, x: 0, y: 150, w: 200, h: 400 })
  })

  it('原始尺寸在最大宽容器内居中', () => {
    const c = cfg('vertical', 'original')
    c.gap = { value: 10, unit: 'px' }
    const r = layoutStatic(c, [
      [400, 300],
      [200, 400],
    ])
    expect([r.w, r.h]).toEqual([400, 710])
    expect(r.placed[1].x).toBe(100)
    expect(r.placed[1].y).toBe(310)
  })

  it('间距百分比以前一张图高为基准', () => {
    const c = cfg('vertical', 'original')
    c.gap = { value: 10, unit: 'percent' }
    const r = layoutStatic(c, [
      [400, 300],
      [200, 400],
    ])
    expect(r.placed[1].y).toBe(330)
    expect(r.h).toBe(730)
  })
})

describe('layoutStatic 水平', () => {
  it('统一尺寸缩到最小高', () => {
    const r = layoutStatic(cfg('horizontal', 'uniform'), [
      [400, 300],
      [200, 600],
    ])
    expect([r.w, r.h]).toEqual([500, 300])
    expect(r.placed[1]).toEqual({ index: 1, x: 400, y: 0, w: 100, h: 300 })
  })
})

describe('layoutStatic 网格', () => {
  it('统一尺寸先按最小宽统一各图', () => {
    const r = layoutStatic(cfg('grid', 'uniform'), [
      [400, 300],
      [200, 400],
    ])
    // 统一宽 200 → (200,150)/(200,400)，格 200×400，输出 400×800
    expect([r.w, r.h]).toEqual([400, 800])
    expect(r.placed[0]).toEqual({ index: 0, x: 0, y: 125, w: 200, h: 150 })
    expect(r.placed[1]).toEqual({ index: 1, x: 200, y: 0, w: 200, h: 400 })
  })

  it('格内 contain 且超容量截断', () => {
    const r = layoutStatic(cfg('grid', 'original'), [
      [400, 300],
      [200, 400],
      [100, 100],
      [50, 50],
      [999, 999],
    ])
    expect([r.w, r.h]).toEqual([800, 800])
    expect(r.placed.length).toBe(4)
    expect(r.placed[0]).toEqual({ index: 0, x: 0, y: 50, w: 400, h: 300 })
    expect(r.placed[1]).toEqual({ index: 1, x: 500, y: 0, w: 200, h: 400 })
  })
})

describe('layoutFree', () => {
  it('输出包围盒加外边框', () => {
    const c = cfg('free', 'original')
    c.border = { value: 10, unit: 'px' }
    const a = { ...newStitchItem('a', 'a'), rect: { x: 100, y: 100, w: 200, h: 100 } }
    const b = { ...newStitchItem('b', 'b'), rect: { x: 400, y: 300, w: 100, h: 100 } }
    const r = layoutFree(c, [a, b])
    expect([r.w, r.h]).toEqual([420, 320])
    expect(r.placed[0]).toEqual({ index: 0, x: 10, y: 10, w: 200, h: 100 })
    expect(r.placed[1]).toEqual({ index: 1, x: 310, y: 210, w: 100, h: 100 })
  })
})

describe('effectiveSize', () => {
  it('90° 换边、crop 缩放', () => {
    expect(effectiveSize(4000, 3000, { rotation: 90, crop: null })).toEqual({ w: 3000, h: 4000 })
    expect(effectiveSize(4000, 3000, { rotation: 0, crop: { x: 0, y: 0, w: 0.5, h: 0.25 } })).toEqual(
      { w: 2000, h: 750 },
    )
  })
})

describe('templatePages', () => {
  it('按容量分块', () => {
    expect(templatePages(7, 2, 2)).toEqual([
      [0, 1, 2, 3],
      [4, 5, 6],
    ])
    expect(templatePages(3, 1, 1)).toEqual([[0], [1], [2]])
  })
})

describe('containRect', () => {
  it('居中', () => {
    expect(containRect(400, 300, 200, 200)).toEqual({ w: 200, h: 150, x: 0, y: 25 })
  })
})
