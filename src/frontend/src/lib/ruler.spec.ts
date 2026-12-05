import { describe, expect, it } from 'vitest'
import { rulerTickPlan } from './ruler'

const LADDER = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
const ZOOMS = [0.2, 0.5, 1, 3, 8, 20]

describe('rulerTickPlan', () => {
  it('标签步长屏幕间距不小于 pitch（任意缩放下标签不重叠）', () => {
    for (const px of ZOOMS) {
      for (const pitch of [15, 21, 30, 60]) {
        const { labelStepMm } = rulerTickPlan(px, pitch)
        expect(labelStepMm * px).toBeGreaterThanOrEqual(pitch)
      }
    }
  })

  it('缩放越大标签步长越小（非增）', () => {
    const steps = ZOOMS.map((px) => rulerTickPlan(px, 24).labelStepMm)
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]).toBeLessThanOrEqual(steps[i - 1])
    }
  })

  it('步长只落在固定档位', () => {
    for (const px of [0.2, 0.7, 2.3, 5.7, 20]) {
      for (const pitch of [12, 24, 48]) {
        expect(LADDER).toContain(rulerTickPlan(px, pitch).labelStepMm)
      }
    }
  })

  it('次刻度屏幕间距不小于 4px，过密时为 0', () => {
    for (const px of ZOOMS) {
      const { minorStepMm } = rulerTickPlan(px, 24)
      if (minorStepMm > 0) expect(minorStepMm * px).toBeGreaterThanOrEqual(4)
    }
    expect(rulerTickPlan(0.35, 1).minorStepMm).toBe(0)
  })

  it('超低缩放 + 长标签仍取到足够大档位', () => {
    const { labelStepMm } = rulerTickPlan(0.2, 100)
    expect(labelStepMm * 0.2).toBeGreaterThanOrEqual(100)
  })

  it('最大缩放 + 短标签可细到 1mm 档位', () => {
    expect(rulerTickPlan(20, 20).labelStepMm).toBe(1)
  })
})
