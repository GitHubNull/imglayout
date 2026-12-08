//! 拼接渲染：静态图合成与多页 PDF（几何纯函数在 geom）。

pub mod geom;
pub mod image;
pub mod pdf;

use std::collections::HashMap;

use crate::model::AssetEntry;
use crate::model_stitch::StitchItem;
use crate::render::ops;

#[derive(Debug, thiserror::Error)]
pub enum StitchError {
    #[error("没有可拼接的图片")]
    Empty,
    #[error("输出像素超出上限（{0}），请减少图片数量或降低尺寸")]
    Limit(String),
    #[error("找不到照片资源: {0}")]
    AssetMissing(String),
    #[error("图片读取失败 {path}: {source}")]
    Decode {
        path: String,
        #[source]
        source: ::image::ImageError,
    },
    #[error("文件写入失败 {path}: {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
    #[error("图像编码失败: {0}")]
    Encode(#[from] ::image::ImageError),
}

/// 静态图拼接的输出像素上限（u32 索引安全线内的硬拒绝）。
pub const MAX_OUTPUT_PIXELS: u64 = 400_000_000;

/// 解码 → EXIF 方向 → 翻转 → 90° 步进旋转 → 归一化裁剪（与排版模式同链路，无色彩调整）。
pub fn prepare_stitch_photo(
    path: &str,
    item: &StitchItem,
) -> Result<::image::RgbImage, StitchError> {
    use std::path::Path;
    let dyn_img = ::image::open(path).map_err(|source| StitchError::Decode {
        path: path.to_string(),
        source,
    })?;
    let oriented = ops::apply_orientation(dyn_img, ops::orientation_from_exif(Path::new(path)));
    let flipped = ops::apply_flips(&oriented.to_rgb8(), item.flip_h, item.flip_v);
    let rotated = ops::rotate_expand(&flipped, item.rotation as f64);
    Ok(match &item.crop {
        Some(c) => ops::crop_normalized(&rotated, c),
        None => rotated,
    })
}

pub type AssetMap = HashMap<String, AssetEntry>;
