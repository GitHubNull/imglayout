//! 拼接模式工程模型（StitchDoc），与前端 types/stitch.ts 严格一致（doc/spec/stitch-schema.md）。
//! 与排版模式 LayoutDoc 完全独立：几何量静态图为输出像素，PDF 配置为毫米。

use serde::{Deserialize, Serialize};

use crate::model::CropNorm;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StitchDoc {
    #[serde(default = "default_version")]
    pub version: u32,
    /// 数组顺序 = 拼接顺序 / 页序。
    #[serde(default)]
    pub items: Vec<StitchItem>,
    #[serde(default)]
    pub output: OutputType,
    #[serde(default)]
    pub image: ImageConfig,
    #[serde(default)]
    pub pdf: PdfConfig,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StitchItem {
    pub id: String,
    pub asset_id: String,
    /// 顺时针 90° 步进：0 / 90 / 180 / 270（类型之外的角度前端不产出、后端不识别）。
    #[serde(default)]
    pub rotation: u16,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
    /// 归一化裁剪窗（0..1，作用于 EXIF 方向 → 翻转 → 旋转之后），与排版模式同口径。
    #[serde(default)]
    pub crop: Option<CropNorm>,
    /// 仅 direction=free：输出像素坐标系中的摆放框。
    #[serde(default)]
    pub rect: Option<RectPx>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RectPx {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum OutputType {
    #[default]
    Image,
    Pdf,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum StitchDirection {
    #[default]
    Vertical,
    Horizontal,
    Grid,
    Free,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SizeMode {
    /// 统一尺寸：所有图缩放到最小边（不放大损画质）。
    #[default]
    Uniform,
    /// 原始尺寸：各按原像素，容器取最大。
    Original,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SpacingUnit {
    #[default]
    Px,
    Percent,
}

/// 外边框/图像间距：百分比基准见 doc/spec/stitch-schema.md §间距语义。
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Spacing {
    #[serde(default)]
    pub value: f64,
    #[serde(default)]
    pub unit: SpacingUnit,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImageConfig {
    #[serde(default)]
    pub direction: StitchDirection,
    #[serde(default)]
    pub size_mode: SizeMode,
    /// direction=grid：行×列网格。
    #[serde(default = "one")]
    pub rows: u32,
    #[serde(default = "one")]
    pub cols: u32,
    #[serde(default)]
    pub border: Spacing,
    #[serde(default)]
    pub gap: Spacing,
    #[serde(default = "white")]
    pub background: String,
}

impl Default for ImageConfig {
    fn default() -> Self {
        Self {
            direction: StitchDirection::default(),
            size_mode: SizeMode::default(),
            rows: 1,
            cols: 1,
            border: Spacing::default(),
            gap: Spacing::default(),
            background: white(),
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PaperKind {
    A3,
    #[default]
    A4,
    A5,
}

impl PaperKind {
    /// 竖版纸张毫米尺寸（宽×高）。与 presets.rs 的 A 系表项同源。
    pub fn mm(self) -> (f64, f64) {
        match self {
            PaperKind::A3 => (297.0, 420.0),
            PaperKind::A4 => (210.0, 297.0),
            PaperKind::A5 => (148.0, 210.0),
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PdfStitchMode {
    /// 分页拼接：每页一张图。
    #[default]
    Paged,
    /// 模板拼接：按 rows×cols 格数多图一页，填满自动开新页。
    Template,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PdfExportMode {
    /// 合并导出：单个多页 PDF。
    #[default]
    Merged,
    /// 逐页导出：每页一个 PDF 文件。
    PerPage,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PdfConfig {
    #[serde(default)]
    pub mode: PdfStitchMode,
    #[serde(default)]
    pub paper: PaperKind,
    #[serde(default)]
    pub landscape: bool,
    #[serde(default = "default_margin")]
    pub margin_mm: f64,
    /// mode=template：每页行×列格数。
    #[serde(default = "two")]
    pub rows: u32,
    #[serde(default = "two")]
    pub cols: u32,
    /// 重编码 JPEG 质量（未变换的 JPEG 原图 DCTDecode 直通不受影响）。
    #[serde(default = "default_quality")]
    pub quality: u8,
    #[serde(default)]
    pub export_mode: PdfExportMode,
}

impl Default for PdfConfig {
    fn default() -> Self {
        Self {
            mode: PdfStitchMode::default(),
            paper: PaperKind::default(),
            landscape: false,
            margin_mm: default_margin(),
            rows: 2,
            cols: 2,
            quality: default_quality(),
            export_mode: PdfExportMode::default(),
        }
    }
}

fn default_version() -> u32 {
    1
}
fn one() -> u32 {
    1
}
fn two() -> u32 {
    2
}
fn default_margin() -> f64 {
    10.0
}
fn default_quality() -> u8 {
    95
}
fn white() -> String {
    "#FFFFFF".to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serde_roundtrip_camel_case() {
        let doc = StitchDoc {
            version: 1,
            items: vec![StitchItem {
                id: "i1".to_string(),
                asset_id: "a1".to_string(),
                rotation: 90,
                flip_h: true,
                flip_v: false,
                crop: Some(CropNorm {
                    x: 0.1,
                    y: 0.2,
                    w: 0.5,
                    h: 0.6,
                }),
                rect: Some(RectPx {
                    x: 10,
                    y: 20,
                    w: 300,
                    h: 400,
                }),
            }],
            output: OutputType::Pdf,
            image: ImageConfig {
                direction: StitchDirection::Grid,
                size_mode: SizeMode::Original,
                rows: 2,
                cols: 3,
                border: Spacing {
                    value: 5.0,
                    unit: SpacingUnit::Percent,
                },
                gap: Spacing {
                    value: 8.0,
                    unit: SpacingUnit::Px,
                },
                background: "#112233".to_string(),
            },
            pdf: PdfConfig {
                mode: PdfStitchMode::Template,
                paper: PaperKind::A3,
                landscape: true,
                margin_mm: 12.5,
                rows: 3,
                cols: 2,
                quality: 88,
                export_mode: PdfExportMode::PerPage,
            },
        };
        let json = serde_json::to_string(&doc).unwrap();
        assert!(json.contains("\"assetId\":\"a1\""));
        assert!(json.contains("\"flipH\":true"));
        assert!(json.contains("\"output\":\"pdf\""));
        assert!(json.contains("\"direction\":\"grid\""));
        assert!(json.contains("\"sizeMode\":\"original\""));
        assert!(json.contains("\"unit\":\"percent\""));
        assert!(json.contains("\"paper\":\"a3\""));
        assert!(json.contains("\"mode\":\"template\""));
        assert!(json.contains("\"exportMode\":\"perPage\""));
        let back: StitchDoc = serde_json::from_str(&json).unwrap();
        assert_eq!(back, doc);
    }

    #[test]
    fn defaults_fill_missing_fields() {
        let doc: StitchDoc = serde_json::from_str(r#"{"items":[]}"#).unwrap();
        assert_eq!(doc.version, 1);
        assert_eq!(doc.output, OutputType::Image);
        assert_eq!(doc.image.direction, StitchDirection::Vertical);
        assert_eq!(doc.image.rows, 1);
        assert_eq!(doc.image.background, "#FFFFFF");
        assert_eq!(doc.pdf.paper, PaperKind::A4);
        assert_eq!(doc.pdf.margin_mm, 10.0);
        assert_eq!(doc.pdf.quality, 95);
        assert_eq!(doc.pdf.export_mode, PdfExportMode::Merged);
    }

    #[test]
    fn paper_mm_matches_presets_table() {
        assert_eq!(PaperKind::A4.mm(), (210.0, 297.0));
        assert_eq!(PaperKind::A3.mm(), (297.0, 420.0));
        assert_eq!(PaperKind::A5.mm(), (148.0, 210.0));
    }
}
