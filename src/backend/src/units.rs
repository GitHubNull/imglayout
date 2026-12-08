//! 单位换算：毫米 ⇄ 像素。唯一换算公式：px = mm / 25.4 × dpi。

use crate::model::CanvasSpec;

/// 毫米转像素（四舍五入）。
pub fn mm_to_px(mm: f64, dpi: u32) -> u32 {
    (mm / 25.4 * dpi as f64).round().max(0.0) as u32
}

/// 导出画布像素尺寸（含出血外扩）。
pub fn canvas_px_size(canvas: &CanvasSpec) -> (u32, u32) {
    (
        mm_to_px(canvas.width_mm + 2.0 * canvas.bleed_mm, canvas.dpi),
        mm_to_px(canvas.height_mm + 2.0 * canvas.bleed_mm, canvas.dpi),
    )
}

/// 毫米转 PDF 点：pt = mm / 25.4 × 72。保留原始精度，写盘前由 PDF 层收敛到两位小数。
pub fn mm_to_pt(mm: f64) -> f64 {
    mm / 25.4 * 72.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mm_to_px_rounds() {
        assert_eq!(mm_to_px(25.4, 300), 300);
        assert_eq!(mm_to_px(89.0, 300), 1051);
        assert_eq!(mm_to_px(127.0, 300), 1500);
    }

    #[test]
    fn canvas_size_includes_bleed() {
        let canvas = CanvasSpec {
            width_mm: 254.0,
            height_mm: 381.0,
            dpi: 300,
            background: "#FFFFFF".to_string(),
            bleed_mm: 3.0,
        };
        assert_eq!(canvas_px_size(&canvas), (3071, 4571));
    }

    #[test]
    fn mm_to_pt_exact() {
        assert!((mm_to_pt(25.4) - 72.0).abs() < 1e-9);
        assert!((mm_to_pt(210.0) - 595.2756).abs() < 1e-3);
    }

    #[test]
    fn mm_to_pt_cross_check_with_px() {
        // 300 DPI 下 1px = 0.24pt（72/300）
        let px = mm_to_px(100.0, 300);
        assert!((px as f64 * 0.24 - mm_to_pt(100.0)).abs() < 0.25);
    }
}
