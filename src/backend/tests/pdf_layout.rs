//! 排版模式单页 PDF 导出集成测试：真实合成 → PDF 字节断言。
//! tests/export_engine.rs 已 479 行逼近上限，PDF 断言一律进本文件。

use std::collections::HashMap;

use image::{Rgb, RgbImage};
use imglayout_backend_lib::model::{
    Adjust, AssetEntry, CanvasSpec, GridConfig, LayoutDoc, LayoutMode, PhotoItem, RectMm, Style,
};
use imglayout_backend_lib::render::exporter::{export_layout, ExportFormat, ExportOptions};

fn pdf_doc(w: f64, h: f64, bleed: f64, items: Vec<PhotoItem>) -> LayoutDoc {
    LayoutDoc {
        version: 1,
        canvas: CanvasSpec {
            width_mm: w,
            height_mm: h,
            dpi: 300,
            background: "#FFFFFF".to_string(),
            bleed_mm: bleed,
        },
        mode: LayoutMode::Grid,
        grid: Some(GridConfig {
            rows: 1,
            cols: 1,
            gap_mm: 0.0,
            outer_mm: 0.0,
            fill: Default::default(),
        }),
        masonry: None,
        groups: vec![],
        guides: vec![],
        items,
    }
}

fn red_item() -> PhotoItem {
    PhotoItem {
        id: "i1".to_string(),
        asset_id: "a1".to_string(),
        rect: RectMm {
            x_mm: 0.0,
            y_mm: 0.0,
            w_mm: 0.0,
            h_mm: 0.0,
        },
        rotation: 0.0,
        flip_h: false,
        flip_v: false,
        adjust: Adjust::default(),
        style: Style::default(),
        crop: None,
        ..PhotoItem::default()
    }
}

fn fixture() -> (tempfile::TempDir, HashMap<String, AssetEntry>) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("red.png");
    RgbImage::from_pixel(64, 64, Rgb([200, 30, 30]))
        .save(&path)
        .unwrap();
    let mut assets = HashMap::new();
    assets.insert(
        "a1".to_string(),
        AssetEntry {
            asset_id: "a1".to_string(),
            path: path.to_string_lossy().to_string(),
            thumb_path: String::new(),
            width_px: 64,
            height_px: 64,
        },
    );
    (dir, assets)
}

fn export_pdf(doc: &LayoutDoc, assets: &HashMap<String, AssetEntry>) -> Vec<u8> {
    let out = tempfile::tempdir().unwrap().path().join("out.pdf");
    export_layout(
        doc,
        assets,
        &out,
        &ExportOptions {
            format: ExportFormat::Pdf,
            quality: 95,
        },
        &|_, _| {},
    )
    .unwrap();
    std::fs::read(&out).unwrap()
}

fn find_box(pdf: &[u8], key: &str) -> [f64; 4] {
    let text = String::from_utf8_lossy(pdf);
    let start = text.find(key).unwrap_or_else(|| panic!("缺少 {key}")) + key.len();
    let inner = text[start..].trim_start_matches('[');
    let end = inner.find(']').unwrap();
    let vals: Vec<f64> = inner[..end]
        .split_whitespace()
        .map(|s| s.parse().unwrap())
        .collect();
    [vals[0], vals[1], vals[2], vals[3]]
}

#[test]
fn a4_portrait_no_bleed_single_page() {
    let (dir, assets) = fixture();
    let _keep = dir;
    let pdf = export_pdf(&pdf_doc(210.0, 297.0, 0.0, vec![red_item()]), &assets);
    assert!(pdf.starts_with(b"%PDF-1."));
    assert!(pdf.trim_ascii_end().ends_with(b"%%EOF"));
    let text = String::from_utf8_lossy(&pdf);
    assert!(text.contains("/Count 1"), "缺 /Count 1");
    assert!(pdf.windows(10).any(|w| w == b"/DCTDecode"));
    assert!(
        !pdf.windows(8).any(|w| w == b"/TrimBox"),
        "无出血不应写 TrimBox"
    );
    let media = find_box(&pdf, "/MediaBox ");
    assert!((media[2] - 595.28).abs() < 0.01, "A4 宽 pt {media:?}");
    assert!((media[3] - 841.89).abs() < 0.01, "A4 高 pt {media:?}");
}

#[test]
fn a4_landscape_with_bleed_writes_trim_box() {
    let (dir, assets) = fixture();
    let _keep = dir;
    let pdf = export_pdf(&pdf_doc(297.0, 210.0, 3.0, vec![red_item()]), &assets);
    let media = find_box(&pdf, "/MediaBox ");
    // 成品 297×210 + 两侧 3mm 出血 = 303×216mm
    assert!((media[2] - 858.9).abs() < 0.01, "MediaBox 宽 {media:?}");
    assert!((media[3] - 612.28).abs() < 0.01, "MediaBox 高 {media:?}");
    let trim = find_box(&pdf, "/TrimBox ");
    assert!((trim[0] - 8.5).abs() < 0.01 && (trim[1] - 8.5).abs() < 0.01);
    assert!((trim[2] - 850.39).abs() < 0.01 && (trim[3] - 603.78).abs() < 0.01);
}

#[test]
fn embedded_jpeg_decodes_to_canvas_pixels() {
    let (dir, assets) = fixture();
    let _keep = dir;
    let pdf = export_pdf(&pdf_doc(210.0, 297.0, 0.0, vec![red_item()]), &assets);
    // 字节级定位 DCTDecode 对象的 stream…endstream 区段（二进制区段禁走 UTF-8 转换），
    // 解码断言像素尺寸 = 300DPI 的 A4
    let find = |key: &[u8], from: usize| {
        pdf[from..]
            .windows(key.len())
            .position(|w| w == key)
            .map(|i| from + i)
    };
    let dct = find(b"/DCTDecode", 0).expect("缺 DCTDecode");
    let mut start = find(b"stream", dct).unwrap() + 6;
    while pdf[start] == b'\r' || pdf[start] == b'\n' {
        start += 1;
    }
    let end = find(b"endstream", start).unwrap();
    let img = image::load_from_memory(&pdf[start..end]).unwrap();
    assert_eq!((img.width(), img.height()), (2480, 3508));
}
