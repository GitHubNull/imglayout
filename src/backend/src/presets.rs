//! 打印尺寸预设表。毫米对照依据 doc/spec/print-sizes.md；
//! 店铺要求不符时只改本表，不用动算法代码。

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PrintPreset {
    pub id: &'static str,
    pub name: &'static str,
    pub width_mm: f64,
    pub height_mm: f64,
    /// 是否标准纸张（画布尺寸匹配时可导出 PDF）。
    pub pdf: bool,
}

pub const PRESETS: &[PrintPreset] = &[
    PrintPreset {
        id: "5in",
        name: "5 寸",
        width_mm: 89.0,
        height_mm: 127.0,
        pdf: false,
    },
    PrintPreset {
        id: "7in",
        name: "7 寸",
        width_mm: 127.0,
        height_mm: 178.0,
        pdf: false,
    },
    PrintPreset {
        id: "10in",
        name: "10 寸",
        width_mm: 203.0,
        height_mm: 254.0,
        pdf: false,
    },
    PrintPreset {
        id: "15in",
        name: "15 寸",
        width_mm: 254.0,
        height_mm: 381.0,
        pdf: false,
    },
    PrintPreset {
        id: "20in",
        name: "20 寸",
        width_mm: 406.0,
        height_mm: 508.0,
        pdf: false,
    },
    PrintPreset {
        id: "21in",
        name: "21 寸",
        width_mm: 400.0,
        height_mm: 533.0,
        pdf: false,
    },
    PrintPreset {
        id: "27in",
        name: "27 寸",
        width_mm: 514.0,
        height_mm: 686.0,
        pdf: false,
    },
    PrintPreset {
        id: "32in",
        name: "32 寸",
        width_mm: 610.0,
        height_mm: 813.0,
        pdf: false,
    },
    PrintPreset {
        id: "a5",
        name: "A5",
        width_mm: 148.0,
        height_mm: 210.0,
        pdf: true,
    },
    PrintPreset {
        id: "a4",
        name: "A4",
        width_mm: 210.0,
        height_mm: 297.0,
        pdf: true,
    },
    PrintPreset {
        id: "a3",
        name: "A3",
        width_mm: 297.0,
        height_mm: 420.0,
        pdf: true,
    },
];

/// PDF 纸张匹配容差（mm）。与前端 lib/paper.ts 的 PDF_MATCH_TOLERANCE_MM 保持一致。
pub const PDF_MATCH_TOLERANCE_MM: f64 = 0.5;

pub fn find_preset(id: &str) -> Option<&'static PrintPreset> {
    PRESETS.iter().find(|p| p.id == id)
}

/// 横竖互换。
pub fn swapped(preset: &PrintPreset) -> PrintPreset {
    PrintPreset {
        id: preset.id,
        name: preset.name,
        width_mm: preset.height_mm,
        height_mm: preset.width_mm,
        pdf: preset.pdf,
    }
}

/// 画布成品尺寸（不含出血）匹配可导 PDF 的标准纸张；横竖版均可。
pub fn match_pdf_paper(width_mm: f64, height_mm: f64) -> Option<&'static PrintPreset> {
    let tol = PDF_MATCH_TOLERANCE_MM;
    PRESETS.iter().find(|p| {
        p.pdf
            && ((width_mm - p.width_mm).abs() <= tol && (height_mm - p.height_mm).abs() <= tol
                || (width_mm - p.height_mm).abs() <= tol && (height_mm - p.width_mm).abs() <= tol)
    })
}

/// 可导 PDF 的纸张名列表（错误提示/前端提示文案用，从表生成防漂移）。
pub fn pdf_paper_names() -> Vec<&'static str> {
    PRESETS.iter().filter(|p| p.pdf).map(|p| p.name).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::units::mm_to_px;

    #[test]
    fn preset_ids_unique() {
        for (i, a) in PRESETS.iter().enumerate() {
            for b in &PRESETS[i + 1..] {
                assert_ne!(a.id, b.id);
            }
        }
    }

    #[test]
    fn five_inch_at_300dpi() {
        let p = find_preset("5in").unwrap();
        assert_eq!(
            (mm_to_px(p.width_mm, 300), mm_to_px(p.height_mm, 300)),
            (1051, 1500)
        );
    }

    #[test]
    fn swap_exchanges_dimensions() {
        let p = find_preset("a4").unwrap();
        let s = swapped(p);
        assert_eq!((s.width_mm, s.height_mm), (297.0, 210.0));
    }

    #[test]
    fn match_pdf_paper_portrait_and_landscape() {
        assert_eq!(match_pdf_paper(210.0, 297.0).map(|p| p.id), Some("a4"));
        assert_eq!(match_pdf_paper(297.0, 210.0).map(|p| p.id), Some("a4"));
        assert_eq!(match_pdf_paper(297.0, 420.0).map(|p| p.id), Some("a3"));
        assert_eq!(match_pdf_paper(148.0, 210.0).map(|p| p.id), Some("a5"));
    }

    #[test]
    fn match_pdf_paper_tolerance() {
        assert_eq!(match_pdf_paper(210.4, 297.0).map(|p| p.id), Some("a4"));
        assert!(match_pdf_paper(210.6, 297.0).is_none());
    }

    #[test]
    fn match_pdf_paper_rejects_photo_presets_and_custom() {
        assert!(match_pdf_paper(89.0, 127.0).is_none());
        assert!(match_pdf_paper(300.0, 400.0).is_none());
    }

    #[test]
    fn pdf_paper_names_from_table() {
        let names = pdf_paper_names();
        assert!(names.contains(&"A4") && names.contains(&"A3") && names.contains(&"A5"));
    }
}
