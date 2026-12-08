//! PDF 封装：JPEG 字节以 DCTDecode 原样嵌入，页面物理尺寸精确到 0.01pt。
//! 排版模式导出走单页单图（整页一张 JPEG）；拼接模式导出走多页多图（矩阵摆放）。

use std::io;
use std::path::Path;

use pdf_writer::{Content, Filter, Finish, Name, Pdf, Rect, Ref};

/// pt 收敛到两位小数（0.01pt ≈ 3.5µm，远超打印精度）。
fn pt2(v: f64) -> f32 {
    ((v * 100.0).round() / 100.0) as f32
}

/// 一页中的一张图：JPEG 字节 + 页面坐标系中的摆放框（pt，原点左下角）。
pub struct PageImage<'a> {
    pub jpeg: &'a [u8],
    pub px_w: u32,
    pub px_h: u32,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// 一页：物理尺寸（pt）+ 可选成品框 + 若干张图。
pub struct PdfPage<'a> {
    pub width_pt: f64,
    pub height_pt: f64,
    /// 成品框 (x0, y0, x1, y1)（pt，MediaBox 坐标系）；None 则不写 TrimBox。
    pub trim: Option<(f64, f64, f64, f64)>,
    pub images: Vec<PageImage<'a>>,
}

pub fn write_pdf(pages: &[PdfPage], out_path: &Path) -> io::Result<()> {
    std::fs::write(out_path, build_pdf(pages))
}

pub fn build_pdf(pages: &[PdfPage]) -> Vec<u8> {
    let mut pdf = Pdf::new();
    let catalog_id = Ref::new(1);
    let pages_id = Ref::new(2);
    pdf.catalog(catalog_id).pages(pages_id);

    // 每页三个引用：Page / Contents / 各图 XObject，先统一分配再写对象。
    let mut next = 3i32;
    let mut alloc = move || {
        let r = Ref::new(next);
        next += 1;
        r
    };
    let ids: Vec<(Ref, Ref, Vec<Ref>)> = pages
        .iter()
        .map(|p| (alloc(), alloc(), p.images.iter().map(|_| alloc()).collect()))
        .collect();

    pdf.pages(pages_id)
        .kids(ids.iter().map(|(page, _, _)| *page))
        .count(pages.len() as i32);

    for (page, (page_id, content_id, img_ids)) in pages.iter().zip(ids.iter()) {
        let mut p = pdf.page(*page_id);
        p.parent(pages_id)
            .media_box(Rect::new(0.0, 0.0, pt2(page.width_pt), pt2(page.height_pt)));
        if let Some((x0, y0, x1, y1)) = page.trim {
            p.trim_box(Rect::new(pt2(x0), pt2(y0), pt2(x1), pt2(y1)));
        }
        let mut resources = p.resources();
        let mut x_objects = resources.x_objects();
        for (i, img_id) in img_ids.iter().enumerate() {
            x_objects.pair(name_of(i), *img_id);
        }
        x_objects.finish();
        resources.finish();
        p.contents(*content_id);
        p.finish();

        let mut content = Content::new();
        for (i, img) in page.images.iter().enumerate() {
            content.save_state();
            content.transform([pt2(img.w), 0.0, 0.0, pt2(img.h), pt2(img.x), pt2(img.y)]);
            content.x_object(name_of(i));
            content.restore_state();
        }
        pdf.stream(*content_id, &content.finish());

        for (img, img_id) in page.images.iter().zip(img_ids.iter()) {
            let mut xobj = pdf.image_xobject(*img_id, img.jpeg);
            xobj.width(img.px_w as i32)
                .height(img.px_h as i32)
                .color_space()
                .device_rgb();
            xobj.bits_per_component(8).filter(Filter::DctDecode);
            xobj.finish();
        }
    }

    pdf.finish()
}

/// 资源名 Im0 / Im1 / …（模板拼接单页最多 12 图、分页拼接 1 图，81 个名字绰绰有余）。
fn name_of(i: usize) -> Name<'static> {
    const NAMES: &[&[u8]] = &[
        b"Im0", b"Im1", b"Im2", b"Im3", b"Im4", b"Im5", b"Im6", b"Im7", b"Im8", b"Im9", b"Im10",
        b"Im11", b"Im12", b"Im13", b"Im14", b"Im15", b"Im16", b"Im17", b"Im18", b"Im19", b"Im20",
        b"Im21", b"Im22", b"Im23", b"Im24", b"Im25", b"Im26", b"Im27", b"Im28", b"Im29", b"Im30",
        b"Im31", b"Im32", b"Im33", b"Im34", b"Im35", b"Im36", b"Im37", b"Im38", b"Im39", b"Im40",
        b"Im41", b"Im42", b"Im43", b"Im44", b"Im45", b"Im46", b"Im47", b"Im48", b"Im49", b"Im50",
        b"Im51", b"Im52", b"Im53", b"Im54", b"Im55", b"Im56", b"Im57", b"Im58", b"Im59", b"Im60",
        b"Im61", b"Im62", b"Im63", b"Im64", b"Im65", b"Im66", b"Im67", b"Im68", b"Im69", b"Im70",
        b"Im71", b"Im72", b"Im73", b"Im74", b"Im75", b"Im76", b"Im77", b"Im78", b"Im79", b"Im80",
    ];
    Name(NAMES[i.min(NAMES.len() - 1)])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tiny_jpeg() -> Vec<u8> {
        let img = image::RgbImage::from_pixel(2, 2, image::Rgb([200, 30, 30]));
        let mut buf = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 90)
            .encode_image(&image::DynamicImage::ImageRgb8(img))
            .unwrap();
        buf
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
    fn single_page_media_and_trim_box() {
        let jpeg = tiny_jpeg();
        let page = PdfPage {
            width_pt: 303.0 / 25.4 * 72.0,
            height_pt: 216.0 / 25.4 * 72.0,
            trim: Some((8.504, 8.504, 595.276 + 8.504, 603.78 - 8.504)),
            images: vec![PageImage {
                jpeg: &jpeg,
                px_w: 2,
                px_h: 2,
                x: 0.0,
                y: 0.0,
                w: 303.0 / 25.4 * 72.0,
                h: 216.0 / 25.4 * 72.0,
            }],
        };
        let pdf = build_pdf(&[page]);
        assert!(pdf.starts_with(b"%PDF-1."));
        assert!(pdf.trim_ascii_end().ends_with(b"%%EOF"));
        assert!(pdf.windows(10).any(|w| w == b"/DCTDecode"));
        let media = find_box(&pdf, "/MediaBox ");
        assert!((media[2] - 858.9).abs() < 0.01, "MediaBox 宽 {media:?}");
        assert!((media[3] - 612.28).abs() < 0.01, "MediaBox 高 {media:?}");
        let trim = find_box(&pdf, "/TrimBox ");
        assert!((trim[0] - 8.5).abs() < 0.01 && (trim[1] - 8.5).abs() < 0.01);
    }

    #[test]
    fn no_trim_box_when_none() {
        let jpeg = tiny_jpeg();
        let page = PdfPage {
            width_pt: 595.28,
            height_pt: 841.89,
            trim: None,
            images: vec![PageImage {
                jpeg: &jpeg,
                px_w: 2,
                px_h: 2,
                x: 0.0,
                y: 0.0,
                w: 595.28,
                h: 841.89,
            }],
        };
        let pdf = build_pdf(&[page]);
        assert!(!pdf.windows(8).any(|w| w == b"/TrimBox"));
        assert!(pdf.windows(7).any(|w| w == b"/Count "));
    }

    #[test]
    fn two_pages_counted() {
        let jpeg = tiny_jpeg();
        let mk = || PdfPage {
            width_pt: 595.28,
            height_pt: 841.89,
            trim: None,
            images: vec![PageImage {
                jpeg: &jpeg,
                px_w: 2,
                px_h: 2,
                x: 28.35,
                y: 28.35,
                w: 538.58,
                h: 785.19,
            }],
        };
        let pdf = build_pdf(&[mk(), mk()]);
        let text = String::from_utf8_lossy(&pdf);
        assert!(text.contains("/Count 2"), "缺 /Count 2");
        assert_eq!(text.matches("/Subtype /Image").count(), 2);
    }
}
