//! 拼接引擎端到端集成测试：真实编码 fixtures → 静态拼接/多页 PDF → 重读断言。

use std::collections::HashMap;

use image::{Rgb, RgbImage};
use imglayout_backend_lib::model::AssetEntry;
use imglayout_backend_lib::model_stitch::{
    OutputType, PaperKind, PdfStitchMode, StitchDoc, StitchItem,
};
use imglayout_backend_lib::render::stitch::geom::template_pages;
use imglayout_backend_lib::render::stitch::{image as stitch_image, pdf as stitch_pdf, AssetMap};

fn fixture_jpeg(dir: &tempfile::TempDir, name: &str, color: Rgb<u8>, w: u32, h: u32) -> String {
    let path = dir.path().join(name);
    RgbImage::from_pixel(w, h, color).save(&path).unwrap();
    path.to_string_lossy().to_string()
}

fn register(assets: &mut AssetMap, asset_id: &str, path: &str, w: u32, h: u32) {
    assets.insert(
        asset_id.to_string(),
        AssetEntry {
            asset_id: asset_id.to_string(),
            path: path.to_string(),
            thumb_path: String::new(),
            width_px: w,
            height_px: h,
        },
    );
}

fn item(id: &str, asset_id: &str) -> StitchItem {
    StitchItem {
        id: id.to_string(),
        asset_id: asset_id.to_string(),
        rotation: 0,
        flip_h: false,
        flip_v: false,
        crop: None,
        rect: None,
    }
}

fn three_image_doc() -> (tempfile::TempDir, StitchDoc, AssetMap) {
    let dir = tempfile::tempdir().unwrap();
    let mut assets = HashMap::new();
    let mut doc = StitchDoc {
        version: 1,
        items: vec![],
        output: OutputType::Image,
        image: Default::default(),
        pdf: Default::default(),
    };
    for (n, (w, h)) in [(400, 300), (200, 400), (300, 300)].iter().enumerate() {
        let path = fixture_jpeg(
            &dir,
            &format!("f{n}.jpg"),
            Rgb([10 * n as u8, 60, 90]),
            *w,
            *h,
        );
        register(&mut assets, &format!("a{n}"), &path, *w, *h);
        doc.items.push(item(&format!("i{n}"), &format!("a{n}")));
    }
    (dir, doc, assets)
}

#[test]
fn vertical_uniform_static_pixel_size() {
    let (_dir, mut doc, assets) = three_image_doc();
    doc.image.direction = imglayout_backend_lib::model_stitch::StitchDirection::Vertical;
    doc.image.size_mode = imglayout_backend_lib::model_stitch::SizeMode::Uniform;
    // 统一宽 = min(400,200,300)=200；高 = 150+400+200 = 750
    let out = tempfile::tempdir().unwrap().path().join("stitch.png");
    stitch_image::write_static(&doc, &assets, &out, "png", 95, &|_, _| {}).unwrap();
    let dims = image::image_dimensions(&out).unwrap();
    assert_eq!(dims, (200, 750));
}

#[test]
fn paged_pdf_merged_counts_pages() {
    let (dir, mut doc, assets) = three_image_doc();
    doc.output = OutputType::Pdf;
    doc.pdf.mode = PdfStitchMode::Paged;
    doc.pdf.paper = PaperKind::A4;
    let pages = stitch_pdf::render_pdf_pages(&doc, &assets, &|_, _| {}).unwrap();
    assert_eq!(pages.len(), 3);
    let out = dir.path().join("merged.pdf");
    stitch_pdf::write_pages(&pages, &out).unwrap();
    let pdf = std::fs::read(&out).unwrap();
    assert!(pdf.starts_with(b"%PDF-1."));
    let text = String::from_utf8_lossy(&pdf);
    assert!(text.contains("/Count 3"), "缺 /Count 3");
    assert_eq!(text.matches("/Subtype /Image").count(), 3);
    // A4 竖版 MediaBox
    let start = text.find("/MediaBox ").unwrap() + 10;
    let inner = text[start..].trim_start_matches('[');
    let vals: Vec<f64> = inner[..inner.find(']').unwrap()]
        .split_whitespace()
        .map(|s| s.parse().unwrap())
        .collect();
    assert!((vals[2] - 595.28).abs() < 0.01 && (vals[3] - 841.89).abs() < 0.01);
}

#[test]
fn template_pdf_chunks_pages() {
    let dir = tempfile::tempdir().unwrap();
    let mut assets = HashMap::new();
    let mut doc = StitchDoc {
        version: 1,
        items: vec![],
        output: OutputType::Pdf,
        image: Default::default(),
        pdf: Default::default(),
    };
    doc.pdf.mode = PdfStitchMode::Template;
    doc.pdf.rows = 2;
    doc.pdf.cols = 2;
    for n in 0..7 {
        let path = fixture_jpeg(
            &dir,
            &format!("t{n}.jpg"),
            Rgb([n as u8 * 30, 80, 120]),
            200,
            150,
        );
        register(&mut assets, &format!("ta{n}"), &path, 200, 150);
        doc.items.push(item(&format!("ti{n}"), &format!("ta{n}")));
    }
    let pages = stitch_pdf::render_pdf_pages(&doc, &assets, &|_, _| {}).unwrap();
    assert_eq!(pages.len(), 2, "7 图 2×2 模板应分 2 页");
    assert_eq!(pages[0].images.len(), 4);
    assert_eq!(pages[1].images.len(), 3);
    let out = dir.path().join("template.pdf");
    stitch_pdf::write_pages(&pages, &out).unwrap();
    let pdf = std::fs::read(&out).unwrap();
    assert!(String::from_utf8_lossy(&pdf).contains("/Count 2"));
}

#[test]
fn per_page_writes_sequential_files() {
    let (dir, mut doc, assets) = three_image_doc();
    doc.pdf.mode = PdfStitchMode::Paged;
    let pages = stitch_pdf::render_pdf_pages(&doc, &assets, &|_, _| {}).unwrap();
    let out_dir = dir.path().join("pages");
    let mut written = Vec::new();
    for (i, page) in pages.iter().enumerate() {
        let path = out_dir.join(format!("拼接-{:03}.pdf", i + 1));
        stitch_pdf::write_pages(std::slice::from_ref(page), &path).unwrap();
        written.push(path);
    }
    assert_eq!(written.len(), 3);
    for (i, path) in written.iter().enumerate() {
        assert!(path.exists(), "缺 {}", path.display());
        let pdf = std::fs::read(path).unwrap();
        assert!(String::from_utf8_lossy(&pdf).contains("/Count 1"));
        assert!(path
            .to_string_lossy()
            .contains(&format!("-{:03}.pdf", i + 1)));
    }
}

#[test]
fn untouched_jpeg_embedded_verbatim() {
    let (dir, mut doc, assets) = three_image_doc();
    doc.pdf.mode = PdfStitchMode::Paged;
    let pages = stitch_pdf::render_pdf_pages(&doc, &assets, &|_, _| {}).unwrap();
    // 未变换的 JPEG 应 DCTDecode 直通：嵌入字节与原文件逐字节一致
    let source = std::fs::read(&assets["a0"].path).unwrap();
    assert_eq!(pages[0].images[0].jpeg, source, "未变换 JPEG 应原字节直通");
    // 变换后（旋转 90°）应重编码且尺寸换边
    doc.items[0].rotation = 90;
    let pages = stitch_pdf::render_pdf_pages(&doc, &assets, &|_, _| {}).unwrap();
    assert_ne!(pages[0].images[0].jpeg, source);
    assert_eq!(
        (pages[0].images[0].px_w, pages[0].images[0].px_h),
        (300, 400),
        "旋转 90° 后重编码尺寸应换边"
    );
    let _ = dir;
}

#[test]
fn empty_doc_rejected() {
    let doc = StitchDoc {
        version: 1,
        items: vec![],
        output: OutputType::Pdf,
        image: Default::default(),
        pdf: Default::default(),
    };
    let assets = HashMap::new();
    assert!(stitch_pdf::render_pdf_pages(&doc, &assets, &|_, _| {}).is_err());
    assert_eq!(template_pages(0, 2, 2).len(), 0);
}
