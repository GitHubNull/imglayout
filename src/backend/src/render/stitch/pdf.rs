//! 拼接 PDF：分页/模板拼接 → 多页 PDF。不建整页位图——
//! 每页 = 白底（隐式）+ 图像 XObject 按矩阵摆放，内存峰值 = 单张解码图。

use std::path::Path;

use crate::model_stitch::{PdfStitchMode, StitchDoc, StitchItem};
use crate::render::ops;
use crate::render::pdf::{self, PageImage, PdfPage};
use crate::render::stitch::geom::{contain_rect, effective_size, template_pages};
use crate::render::stitch::{prepare_stitch_photo, AssetMap, StitchError};
use crate::units::mm_to_pt;

/// 一张已编码的页内图（自有数据，写盘前组装成 pdf::PdfPage）。
pub struct OwnedPageImage {
    pub jpeg: Vec<u8>,
    pub px_w: u32,
    pub px_h: u32,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

pub struct OwnedPdfPage {
    pub width_pt: f64,
    pub height_pt: f64,
    pub images: Vec<OwnedPageImage>,
}

/// 纸张与内容区几何（pt）。
fn page_geometry(doc: &StitchDoc) -> (f64, f64, f64) {
    let (w_mm, h_mm) = doc.pdf.paper.mm();
    let (w_mm, h_mm) = if doc.pdf.landscape {
        (h_mm, w_mm)
    } else {
        (w_mm, h_mm)
    };
    (
        mm_to_pt(w_mm),
        mm_to_pt(h_mm),
        mm_to_pt(doc.pdf.margin_mm.max(0.0)),
    )
}

/// 单张图的 JPEG 字节：原图是 JPEG 且无任何变换（含 EXIF 方向正常）→ 原字节直通；
/// 否则解码变换后按 quality 重编码。
fn encode_page_image(
    doc: &StitchDoc,
    assets: &AssetMap,
    item: &StitchItem,
) -> Result<(Vec<u8>, u32, u32), StitchError> {
    let asset = assets
        .get(&item.asset_id)
        .ok_or_else(|| StitchError::AssetMissing(item.asset_id.clone()))?;
    let path = Path::new(&asset.path);
    let untouched = item.rotation == 0 && !item.flip_h && !item.flip_v && item.crop.is_none();
    let is_jpeg = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("jpg") || e.eq_ignore_ascii_case("jpeg"))
        .unwrap_or(false);
    let exif_normal = matches!(ops::orientation_from_exif(path), None | Some(1));
    if untouched && is_jpeg && exif_normal {
        let bytes = std::fs::read(path).map_err(|source| StitchError::Io {
            path: asset.path.clone(),
            source,
        })?;
        return Ok((bytes, asset.width_px, asset.height_px));
    }
    let prepared = prepare_stitch_photo(&asset.path, item)?;
    let (px_w, px_h) = (prepared.width(), prepared.height());
    let mut jpeg = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, doc.pdf.quality)
        .encode_image(&image::DynamicImage::ImageRgb8(prepared))?;
    Ok((jpeg, px_w, px_h))
}

/// 渲染全部页。progress 按图回报（总图数 = items.len()）。
pub fn render_pdf_pages(
    doc: &StitchDoc,
    assets: &AssetMap,
    progress: &dyn Fn(usize, usize),
) -> Result<Vec<OwnedPdfPage>, StitchError> {
    if doc.items.is_empty() {
        return Err(StitchError::Empty);
    }
    let (page_w, page_h, margin) = page_geometry(doc);
    let content_w = (page_w - 2.0 * margin).max(1.0);
    let content_h = (page_h - 2.0 * margin).max(1.0);
    let chunks = match doc.pdf.mode {
        PdfStitchMode::Paged => (0..doc.items.len()).map(|i| vec![i]).collect(),
        PdfStitchMode::Template => template_pages(doc.items.len(), doc.pdf.rows, doc.pdf.cols),
    };
    let cols = match doc.pdf.mode {
        PdfStitchMode::Paged => 1,
        PdfStitchMode::Template => doc.pdf.cols.max(1),
    } as usize;
    let rows = match doc.pdf.mode {
        PdfStitchMode::Paged => 1,
        PdfStitchMode::Template => doc.pdf.rows.max(1),
    } as usize;

    let total = doc.items.len();
    let mut done = 0usize;
    let mut pages = Vec::with_capacity(chunks.len());
    for chunk in chunks {
        let mut images = Vec::with_capacity(chunk.len());
        for (slot, &idx) in chunk.iter().enumerate() {
            let item = &doc.items[idx];
            let (jpeg, px_w, px_h) = encode_page_image(doc, assets, item)?;
            // 有效尺寸给 contain 提供纵横比（pt 域等比缩放，不重采样像素）
            let asset = &assets[&item.asset_id];
            let (eff_w, eff_h) = effective_size(asset.width_px, asset.height_px, item);
            let col = slot % cols;
            let row = slot / cols;
            let cell_w = content_w / cols as f64;
            let cell_h = content_h / rows as f64;
            let (w, h, ox, oy) = contain_rect(eff_w, eff_h, cell_w, cell_h);
            images.push(OwnedPageImage {
                jpeg,
                px_w,
                px_h,
                x: margin + col as f64 * cell_w + ox,
                // PDF 原点在左下角：第 0 行在内容区顶部
                y: page_h - margin - (row as f64 + 1.0) * cell_h + oy,
                w,
                h,
            });
            done += 1;
            progress(done, total);
        }
        pages.push(OwnedPdfPage {
            width_pt: page_w,
            height_pt: page_h,
            images,
        });
    }
    Ok(pages)
}

/// 把自有页组装成写入视图并写盘。
pub fn write_pages(pages: &[OwnedPdfPage], out_path: &Path) -> Result<(), StitchError> {
    let views: Vec<PdfPage> = pages
        .iter()
        .map(|p| PdfPage {
            width_pt: p.width_pt,
            height_pt: p.height_pt,
            trim: None,
            images: p
                .images
                .iter()
                .map(|i| PageImage {
                    jpeg: &i.jpeg,
                    px_w: i.px_w,
                    px_h: i.px_h,
                    x: i.x,
                    y: i.y,
                    w: i.w,
                    h: i.h,
                })
                .collect(),
        })
        .collect();
    if let Some(parent) = out_path.parent() {
        std::fs::create_dir_all(parent).map_err(|source| StitchError::Io {
            path: parent.display().to_string(),
            source,
        })?;
    }
    pdf::write_pdf(&views, out_path).map_err(|source| StitchError::Io {
        path: out_path.display().to_string(),
        source,
    })
}
