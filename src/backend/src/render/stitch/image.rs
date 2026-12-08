//! 静态图拼接合成：几何摆放（geom）→ 逐图缩放/粘贴 → 整幅 RgbaImage。

use image::{imageops, Rgb, RgbImage};

use crate::model_stitch::{StitchDirection, StitchDoc};
use crate::render::compose::parse_hex_color;
use crate::render::stitch::geom::{self, PlacedItem};
use crate::render::stitch::{prepare_stitch_photo, StitchError};

/// 计算输出尺寸与摆放（导出前估算/前端镜像同源）。
pub fn plan_static(
    doc: &StitchDoc,
    assets: &crate::render::stitch::AssetMap,
) -> Result<(u32, u32, Vec<PlacedItem>), StitchError> {
    if doc.items.is_empty() {
        return Err(StitchError::Empty);
    }
    let mut sizes = Vec::with_capacity(doc.items.len());
    for item in &doc.items {
        let asset = assets
            .get(&item.asset_id)
            .ok_or_else(|| StitchError::AssetMissing(item.asset_id.clone()))?;
        sizes.push(geom::effective_size(asset.width_px, asset.height_px, item));
    }
    let (w, h, placed) = if doc.image.direction == StitchDirection::Free {
        geom::layout_free(&doc.image, &doc.items)
    } else {
        geom::layout_static(&doc.image, &sizes)
    };
    if placed.is_empty() {
        return Err(StitchError::Empty);
    }
    if w as u64 * h as u64 > super::MAX_OUTPUT_PIXELS {
        return Err(StitchError::Limit(format!("{w}×{h}")));
    }
    Ok((w, h, placed))
}

/// 合成静态拼接图。progress 按张数回报。
pub fn render_static(
    doc: &StitchDoc,
    assets: &crate::render::stitch::AssetMap,
    progress: &dyn Fn(usize, usize),
) -> Result<RgbImage, StitchError> {
    let (out_w, out_h, placed) = plan_static(doc, assets)?;
    let bg = parse_hex_color(&doc.image.background).unwrap_or(image::Rgb([255, 255, 255]));
    let mut canvas = RgbImage::from_pixel(out_w, out_h, Rgb([bg[0], bg[1], bg[2]]));
    let total = placed.len();
    for (done, p) in placed.iter().enumerate() {
        let item = &doc.items[p.index];
        let asset = assets
            .get(&item.asset_id)
            .ok_or_else(|| StitchError::AssetMissing(item.asset_id.clone()))?;
        let prepared = prepare_stitch_photo(&asset.path, item)?;
        // 自由布局 rect 与图片纵横比可能不一致（裁剪后未调框）：contain 进框防拉伸；
        // 堆叠/网格的摆放尺寸已按有效尺寸等比推出，精确缩放即可。
        let tile = if doc.image.direction == StitchDirection::Free {
            let (cw, ch, ox, oy) =
                geom::contain_rect(prepared.width(), prepared.height(), p.w as f64, p.h as f64);
            let resized = imageops::resize(
                &prepared,
                cw.round().max(1.0) as u32,
                ch.round().max(1.0) as u32,
                imageops::FilterType::Lanczos3,
            );
            (resized, p.x + ox.round() as i32, p.y + oy.round() as i32)
        } else {
            (
                imageops::resize(&prepared, p.w, p.h, imageops::FilterType::Lanczos3),
                p.x,
                p.y,
            )
        };
        imageops::overlay(&mut canvas, &tile.0, tile.1 as i64, tile.2 as i64);
        progress(done + 1, total);
    }
    Ok(canvas)
}

/// 编码写出静态拼接图（jpg/png）。
pub fn write_static(
    doc: &StitchDoc,
    assets: &crate::render::stitch::AssetMap,
    out_path: &std::path::Path,
    format: &str,
    quality: u8,
    progress: &dyn Fn(usize, usize),
) -> Result<(), StitchError> {
    if let Some(parent) = out_path.parent() {
        std::fs::create_dir_all(parent).map_err(|source| StitchError::Io {
            path: parent.display().to_string(),
            source,
        })?;
    }
    let canvas = render_static(doc, assets, progress)?;
    match format {
        "png" => image::save_buffer(
            out_path,
            &canvas,
            canvas.width(),
            canvas.height(),
            image::ColorType::Rgb8,
        )?,
        _ => {
            let file = std::fs::File::create(out_path).map_err(|source| StitchError::Io {
                path: out_path.display().to_string(),
                source,
            })?;
            let mut buf = std::io::BufWriter::new(file);
            let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, quality);
            encoder.encode_image(&image::DynamicImage::ImageRgb8(canvas))?;
        }
    }
    Ok(())
}
